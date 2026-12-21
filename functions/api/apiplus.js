import { json, rest, snippet, round2, parseList } from './walletcore.js';
import { listMelePlans, listGsubzPlans, GSUBZ_SERVICES } from './providers.js';
import { requireAdmin } from './vendops.js';

const MAX_HIDE_RATIO = 0.6;

const GROUPS = [
    { key: 'mtn_plan', label: 'MTN', net: 'MTN' },
    { key: 'itel_data', label: 'AIRTEL', net: 'AIRTEL' },
    { key: 'glo_data', label: 'GLO', net: 'GLO' },
    { key: '9mobile_data', label: '9MOBILE', net: '9MOBILE' }
];

const CONFIG = {
    mele: {
        table: 'plan2',
        raw: 'aipplan2',
        fetchGroup: async (g, get) => (await get('mele'))
            .filter((p) => String(p.network || '').toUpperCase() === g.net)
            .map((p) => ({
                uid: String(p.plan_id),
                name: p.plan_name || String(p.data_size || p.plan_id),
                sub: [p.plan_type, p.validity].filter(Boolean).join(' • '),
                cost: Number(p.price),
                entry: { plan_id: String(p.plan_id), plan_name: p.plan_name || '', plan_type: p.plan_type || '', plan_day: p.validity || '' }
            }))
    },
    gsubz: {
        table: 'plan3',
        raw: 'aipplan3',
        fetchGroup: async (g, get) => {
            const service = GSUBZ_SERVICES[g.key];
            return (await get('gsubz:' + service)).map((p) => ({
                uid: String(p.value),
                name: p.displayName,
                sub: service,
                cost: Number(p.api_price !== undefined && p.api_price !== '' ? p.api_price : p.price),
                entry: { plan_id: String(p.value), plan_name: p.displayName, plan_type: service, plan_day: '', service_id: service }
            }));
        }
    }
};

class AppError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status || 500;
    }
}

async function sb(env, path, options) {
    const res = await rest(env, path, options);
    if (!res.ok) throw new AppError('Database ' + res.status + ' on ' + path.split('?')[0] + ': ' + snippet(res.data && res.data.message ? res.data.message : res.data), 500);
    return res.data;
}

async function saveRow(env, table, patch) {
    const rows = await sb(env, table + '?select=id&limit=1');
    if (rows && rows[0]) {
        await sb(env, table + '?id=eq.' + encodeURIComponent(rows[0].id), { method: 'PATCH', body: JSON.stringify(patch) });
    } else {
        await sb(env, table, { method: 'POST', body: JSON.stringify(Object.assign({ id: 'main' }, patch)) });
    }
}

export async function onRequestPost(context) {
    const { request, env } = context;
    try {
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

        const cfg = CONFIG[String(body.provider || '')];
        if (!cfg) return json({ success: false, message: 'Invalid request.' }, 400);

        const memo = {};
        const get = (key) => {
            if (!memo[key]) {
                memo[key] = key === 'mele' ? listMelePlans(env) : listGsubzPlans(env, key.slice(6));
            }
            return memo[key];
        };
        const fetchGroup = async (g) => (await cfg.fetchGroup(g, get)).filter((it) => isFinite(it.cost) && it.cost > 0);
        const rawOf = (it) => Object.assign({}, it.entry, { amount: it.cost });

        if (body.action === 'diagnose') {
            const tables = {};
            for (const name of [cfg.table, cfg.raw, 'vend_log']) {
                try {
                    const res = await rest(env, name + '?select=*&limit=1');
                    tables[name] = res.ok ? 'ok' : res.status + ': ' + snippet(res.data && res.data.message);
                } catch (err) {
                    tables[name] = 'unreachable: ' + snippet(err && err.message);
                }
            }
            let probe = null;
            try {
                const list = body.provider === 'mele' ? await get('mele') : await get('gsubz:' + GSUBZ_SERVICES.mtn_plan);
                probe = { ok: true, count: list.length, sample: list[0] || null };
            } catch (err) {
                probe = { ok: false, error: snippet(err && err.message) };
            }
            return json({
                success: true,
                env: {
                    MELE_API_SCRETE_KEY: Boolean(env.MELE_API_SCRETE_KEY),
                    MELE_SECRET_HASH: Boolean(env.MELE_SECRET_HASH),
                    GSUBZ_API_KEYS: Boolean(env.GSUBZ_API_KEYS),
                    GSUBZ_WEBHOOK_SECRET: Boolean(env.GSUBZ_WEBHOOK_SECRET),
                    LOCK_KV: Boolean(env.LOCK_KV)
                },
                tables: tables,
                provider: probe
            });
        }

        if (body.action === 'load') {
            const errors = [];
            const results = await Promise.all(GROUPS.map((g) => fetchGroup(g).catch((err) => {
                errors.push(g.label + ': ' + err.message);
                return null;
            })));
            if (results.every((r) => r === null)) {
                return json({ success: false, message: 'Could not load plans from the provider. ' + errors.slice(0, 2).join(' | ') }, 502);
            }

            let warning = errors.length ? 'Some groups failed. ' + errors.join(' | ') : '';
            const rawPatch = {};
            GROUPS.forEach((g, i) => {
                if (results[i]) rawPatch[g.key] = results[i].map(rawOf);
            });
            if (Object.keys(rawPatch).length) {
                try {
                    await saveRow(env, cfg.raw, rawPatch);
                } catch (err) {
                    warning += ' Could not update the ' + cfg.raw + ' table: ' + err.message;
                }
            }

            const rows = await sb(env, cfg.table + '?select=*&limit=1');
            const row = rows && rows[0] ? rows[0] : {};

            const columns = {};
            const dirty = {};
            let hiddenNow = 0;
            let shownAgain = 0;
            GROUPS.forEach((g, i) => {
                const result = results[i];
                if (!result || !result.length) return;
                columns[g.key] = parseList(row[g.key]);
                const ids = {};
                result.forEach((it) => { ids[it.uid] = true; });
                const mine = columns[g.key].filter((e) => e);
                const missing = mine.filter((e) => !ids[String(e.plan_id)]);
                if (mine.length >= 4 && missing.length / mine.length > MAX_HIDE_RATIO) {
                    warning += ' ' + g.label + ': too many plans are missing at the provider, so nothing was hidden. Check the provider.';
                    return;
                }
                mine.forEach((e) => {
                    const gone = !ids[String(e.plan_id)];
                    if (gone && e.hidden !== true) {
                        e.hidden = true;
                        dirty[g.key] = true;
                        hiddenNow += 1;
                    } else if (!gone && e.hidden === true) {
                        delete e.hidden;
                        dirty[g.key] = true;
                        shownAgain += 1;
                    }
                });
            });
            if (Object.keys(dirty).length) {
                const hidePatch = {};
                Object.keys(dirty).forEach((key) => { hidePatch[key] = columns[key]; });
                try {
                    await saveRow(env, cfg.table, hidePatch);
                    Object.keys(hidePatch).forEach((key) => { row[key] = hidePatch[key]; });
                } catch (err) {
                    warning += ' Could not hide removed plans: ' + err.message;
                }
            }

            const live = {};
            const saved = {};
            GROUPS.forEach((g, i) => {
                live[g.key] = (results[i] || []).map((it) => ({ uid: it.uid, name: it.name, sub: it.sub, cost: it.cost }));
                saved[g.key] = {};
                parseList(row[g.key]).forEach((e) => { saved[g.key][String(e.plan_id)] = Number(e.price); });
            });
            return json({
                success: true,
                groups: GROUPS.map((g) => ({ key: g.key, label: g.label })),
                live: live,
                saved: saved,
                hidden_now: hiddenNow,
                shown_again: shownAgain,
                warning: warning.trim() || undefined
            });
        }

        if (body.action === 'save') {
            const group = GROUPS.find((g) => g.key === String(body.group || ''));
            const items = Array.isArray(body.items) ? body.items : [];
            if (!group || !items.length || items.length > 500) return json({ success: false, message: 'Invalid request.' }, 400);

            const fresh = await fetchGroup(group);
            const rows = await sb(env, cfg.table + '?select=*&limit=1');
            const list = parseList(rows && rows[0] ? rows[0][group.key] : []);
            const prices = {};

            for (const item of items) {
                const it = fresh.find((p) => p.uid === String(item.uid));
                const markup = Number(item.markup);
                if (!it || !isFinite(markup) || markup < 0 || markup > 100000) continue;
                const price = round2(it.cost + markup);
                const entry = Object.assign({}, it.entry, { price: price });
                const at = list.findIndex((e) => String(e.plan_id) === it.uid);
                if (at >= 0) list[at] = entry;
                else list.push(entry);
                prices[it.uid] = price;
            }

            if (!Object.keys(prices).length) return json({ success: false, message: 'No valid items to save.' }, 400);
            const patch = {};
            patch[group.key] = list;
            await saveRow(env, cfg.table, patch);
            return json({ success: true, message: Object.keys(prices).length + ' price(s) saved successfully.', prices: prices });
        }

        if (body.action === 'remove') {
            const group = GROUPS.find((g) => g.key === String(body.group || ''));
            const uids = Array.isArray(body.uids) ? body.uids.map((u) => String(u)) : [];
            if (!group || !uids.length || uids.length > 500) return json({ success: false, message: 'Invalid request.' }, 400);

            const rows = await sb(env, cfg.table + '?select=*&limit=1');
            const list = parseList(rows && rows[0] ? rows[0][group.key] : []);
            const kept = list.filter((e) => !(e && uids.indexOf(String(e.plan_id)) !== -1));
            const removed = list.length - kept.length;
            if (!removed) return json({ success: true, message: 'Nothing to remove.', removed: 0 });

            const patch = {};
            patch[group.key] = kept;
            await saveRow(env, cfg.table, patch);
            return json({ success: true, message: removed + ' plan(s) removed from sale.', removed: removed });
        }

        return json({ success: false, message: 'Invalid request.' }, 400);
    } catch (err) {
        const status = err && err.status ? err.status : 500;
        const message = err instanceof AppError ? err.message : 'Something went wrong: ' + snippet(err && err.message);
        return json({ success: false, message: message }, status);
    }
}
