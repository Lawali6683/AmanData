import { json, rest, rpc, snippet, txState, completeFailure } from './walletcore.js';
import { PROVIDERS } from './providers.js';
import { requireAdmin, findRow, syncRow, retryRow } from './vendops.js';

const enc = encodeURIComponent;
const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_STATES = ['pending', 'settling', 'refunding', 'review'];
const SAFE_REF = /^[A-Za-z0-9_-]{1,120}$/;

const todayWat = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

function dayRange(value) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : todayWat();
    const since = new Date(day + 'T00:00:00+01:00');
    if (isNaN(since.getTime())) return dayRange(todayWat());
    return { day: day, since: since.toISOString(), until: new Date(since.getTime() + DAY_MS).toISOString() };
}

function emptySummary() {
    const out = {};
    Object.keys(PROVIDERS).forEach((key) => {
        out[key] = {
            key: key,
            label: PROVIDERS[key].label,
            success: { count: 0, amount: 0, profit: 0 },
            failed: { count: 0, amount: 0 },
            pending: { count: 0, amount: 0 },
            errorRate: 0
        };
    });
    return out;
}

async function purge(env) {
    const now = Date.now();
    try {
        await rest(env, 'vend_log?status=eq.success&created_at=lt.' + enc(new Date(now - 7 * DAY_MS).toISOString()), { method: 'DELETE' });
        await rest(env, 'vend_log?status=in.(failed,loss)&created_at=lt.' + enc(new Date(now - 30 * DAY_MS).toISOString()), { method: 'DELETE' });
    } catch (err) {
        console.error('purge error', err && err.message);
    }
}

async function summary(env, body) {
    const range = dayRange(body.day);
    await purge(env);
    const res = await rpc(env, 'vend_summary', { p_since: range.since, p_until: range.until });
    if (!res.ok) return json({ success: false, message: 'Could not read the summary: ' + snippet(res.data && res.data.message) }, 500);

    const by = emptySummary();
    (Array.isArray(res.data) ? res.data : []).forEach((r) => {
        const slot = by[r.provider];
        if (!slot) return;
        const count = Number(r.total) || 0;
        const amount = Number(r.amount) || 0;
        if (r.status === 'success') {
            slot.success.count += count;
            slot.success.amount += amount;
            slot.success.profit += Number(r.profit) || 0;
        } else if (r.status === 'failed' || r.status === 'loss') {
            slot.failed.count += count;
            slot.failed.amount += amount;
        } else if (OPEN_STATES.indexOf(r.status) !== -1) {
            slot.pending.count += count;
            slot.pending.amount += amount;
        }
    });

    const providers = Object.keys(by).map((key) => {
        const p = by[key];
        const tried = p.success.count + p.failed.count;
        p.errorRate = tried ? Math.round((p.failed.count / tried) * 1000) / 10 : 0;
        return p;
    });

    const totals = { count: 0, amount: 0, profit: 0, failed: 0, pending: 0 };
    providers.forEach((p) => {
        totals.count += p.success.count;
        totals.amount += p.success.amount;
        totals.profit += p.success.profit;
        totals.failed += p.failed.count;
        totals.pending += p.pending.count;
    });

    let worst = null;
    providers.forEach((p) => {
        if (p.failed.count > 0 && (!worst || p.failed.count > worst.failed.count)) worst = p;
    });

    return json({ success: true, day: range.day, providers: providers, totals: totals, worst: worst ? worst.key : null });
}

async function list(env, body) {
    const provider = String(body.provider || '');
    if (!PROVIDERS[provider]) return json({ success: false, message: 'Invalid request.' }, 400);
    const view = String(body.view || 'success');
    const range = dayRange(body.day);
    const limit = Math.min(Math.max(parseInt(body.limit, 10) || 50, 1), 1000);
    const offset = Math.max(parseInt(body.offset, 10) || 0, 0);

    let q = 'vend_log?select=reference,provider,service,title,phone,price,cost,cost_known,status,message,attempts,created_at&provider=eq.' + provider;
    if (view === 'success') q += '&status=eq.success&created_at=gte.' + enc(range.since) + '&created_at=lt.' + enc(range.until);
    else if (view === 'failed') q += '&status=in.(failed,loss)&created_at=gte.' + enc(range.since) + '&created_at=lt.' + enc(range.until);
    else if (view === 'pending') q += '&status=in.(' + OPEN_STATES.join(',') + ')';
    else return json({ success: false, message: 'Invalid request.' }, 400);
    q += '&order=created_at.desc&limit=' + limit + '&offset=' + offset;

    const res = await rest(env, q);
    if (!res.ok) return json({ success: false, message: 'Could not read the list: ' + snippet(res.data && res.data.message) }, 500);
    return json({ success: true, rows: Array.isArray(res.data) ? res.data : [] });
}

async function refund(context, body) {
    const env = context.env;
    const reference = String(body.reference || '');
    if (!SAFE_REF.test(reference)) return json({ success: false, message: 'Invalid request.' }, 400);
    const row = await findRow(env, reference);
    if (!row) return json({ success: false, message: 'Order not found.' }, 404);

    if (row.status === 'pending') {
        const st = await syncRow(context, row);
        if (st.state === 'success') return json({ success: true, message: 'The provider had delivered this order. It was completed, not refunded.' });
        if (st.state === 'failed') {
            const after = await findRow(env, reference);
            if (after && after.status === 'failed') return json({ success: true, message: 'The provider confirmed failure. The user was refunded.' });
        }
        if (st.state === 'unknown' && st.supported !== false) {
            return json({ success: false, message: 'The provider could not be reached. Try again in a minute.' });
        }
    }

    if (row.status !== 'pending' && row.status !== 'refunding') {
        return json({ success: false, message: 'This order cannot be refunded in its current state.' });
    }
    const result = await completeFailure(env, reference, 'Refunded by admin', row.status);
    if (!result.done) return json({ success: false, message: result.error ? 'The refund could not be completed. Try again.' : 'The order changed. Refresh and try again.' });
    return json({ success: true, message: 'The user has been refunded.' });
}

async function remove(env, body) {
    const refs = (Array.isArray(body.references) ? body.references : []).map((r) => String(r)).filter((r) => SAFE_REF.test(r)).slice(0, 500);
    if (!refs.length) return json({ success: false, message: 'Invalid request.' }, 400);

    const found = await rest(env, 'vend_log?reference=in.(' + refs.map(enc).join(',') + ')&select=reference,status,user_id');
    if (!found.ok) return json({ success: false, message: 'Could not read the orders.' }, 500);
    const rows = Array.isArray(found.data) ? found.data : [];

    const allowed = [];
    let blocked = 0;
    for (const row of rows) {
        if (row.status === 'success' || row.status === 'failed' || row.status === 'loss' || row.status === 'review') {
            allowed.push(row.reference);
            continue;
        }
        const state = await txState(env, row.user_id, row.reference);
        if (state !== null && state !== 'pending') allowed.push(row.reference);
        else blocked += 1;
    }

    if (allowed.length) {
        const res = await rest(env, 'vend_log?reference=in.(' + allowed.map(enc).join(',') + ')', { method: 'DELETE' });
        if (!res.ok) return json({ success: false, message: 'Could not delete. Try again.' }, 500);
    }
    if (!allowed.length && blocked) return json({ success: false, message: 'Refund or retry a pending order before deleting it.' });
    const message = allowed.length + ' deleted.' + (blocked ? ' ' + blocked + ' pending kept. Refund or retry them first.' : '');
    return json({ success: true, message: message, deleted: allowed.length });
}

async function syncAll(context) {
    const env = context.env;
    const older = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const res = await rest(env, 'vend_log?select=*&status=eq.pending&provider=in.(mele,gsubz)&created_at=lt.' + enc(older) + '&order=created_at.asc&limit=15');
    if (!res.ok) return json({ success: false, message: 'Could not read pending orders.' }, 500);
    const rows = Array.isArray(res.data) ? res.data : [];
    let resolved = 0;
    for (const row of rows) {
        try {
            const st = await syncRow(context, row);
            if (st.state === 'success' || st.state === 'failed') resolved += 1;
        } catch (err) {
            console.error('sync error', row.reference, err && err.message);
        }
    }
    return json({ success: true, checked: rows.length, resolved: resolved, message: resolved + ' of ' + rows.length + ' pending orders were settled.' });
}

async function retry(context, body) {
    const reference = String(body.reference || '');
    if (!SAFE_REF.test(reference)) return json({ success: false, message: 'Invalid request.' }, 400);
    const row = await findRow(context.env, reference);
    if (!row) return json({ success: false, message: 'Order not found.' }, 404);
    const result = await retryRow(context, row);
    return json({ success: result.ok, message: result.message });
}

export async function onRequestPost(context) {
    try {
        const { request, env } = context;
        if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ success: false, message: 'Server setup is incomplete.' }, 500);
        const denied = await requireAdmin(request, env);
        if (denied) return denied;

        let body = null;
        try {
            body = await request.json();
        } catch (err) {
            return json({ success: false, message: 'Invalid request.' }, 400);
        }
        if (!body || typeof body !== 'object') return json({ success: false, message: 'Invalid request.' }, 400);

        switch (body.action) {
            case 'summary': return await summary(env, body);
            case 'list': return await list(env, body);
            case 'refund': return await refund(context, body);
            case 'delete': return await remove(env, body);
            case 'retry': return await retry(context, body);
            case 'sync_all': return await syncAll(context);
            default: return json({ success: false, message: 'Invalid request.' }, 400);
        }
    } catch (err) {
        return json({ success: false, message: 'Server error: ' + snippet(err && err.message) }, 500);
    }
}
