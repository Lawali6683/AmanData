import { json, rest, snippet, round2, parseList } from './walletcore.js';
import { listMelePlans, listGsubzPlans, normalizeMeleNetwork, GSUBZ_SERVICES } from './providers.js';
import { requireAdmin } from './vendops.js';

const MAX_HIDE_RATIO = 0.6;

const DATA_GROUPS = [
    { key: 'mtn_plan', label: 'MTN', net: 'MTN' },
    { key: 'itel_data', label: 'AIRTEL', net: 'AIRTEL' },
    { key: 'glo_data', label: 'GLO', net: 'GLO' },
    { key: '9mobile_data', label: '9MOBILE', net: '9MOBILE' }
];

const CABLE_GROUPS = [
    { key: 'DSTV', label: 'DSTV', service: 'dstv' },
    { key: 'GOTV', label: 'GOTV', service: 'gotv' },
    { key: 'STARTIME', label: 'STARTIMES', service: 'startimes' }
];

const EXAM_GROUPS = [
    { key: 'wec_data', label: 'WAEC', service: 'waec' },
    { key: 'neco_data', label: 'NECO', service: 'neco' },
    { key: 'nabteb_data', label: 'NABTEB', service: 'nabteb' }
];

const GSUBZ_TYPES = { mtn_plan: 'Gifting', itel_data: 'Cooperate', glo_data: 'Cooperate', '9mobile_data': 'Gifting' };

const meleType = (name) => {
    const n = String(name || '').toUpperCase();
    if (n.indexOf('CORPORATE') !== -1 || n.indexOf('COOP') !== -1) return 'Cooperate';
    if (n.indexOf('SME') !== -1) return 'SME';
    if (n.indexOf('GIFT') !== -1) return 'Gifting';
    return '';
};

const splitName = (display) => {
    const parts = String(display || '').split(' - ');
    return { name: parts[0].trim(), day: parts.length > 1 ? parts.slice(1).join(' - ').trim() : '' };
};

const CONFIG = {
    mele: {
        groups: DATA_GROUPS,
        table: 'plan2',
        raw: 'aipplan2',
        fetchGroup: async (g, get) => (await get('mele'))
            .filter((p) => normalizeMeleNetwork(p.network) === g.net)
            .map((p) => ({
                uid: String(p.plan_id),
                name: p.plan_name || String(p.data_size || p.plan_id),
                sub: [p.plan_type || meleType(p.plan_name), p.validity].filter(Boolean).join(' • '),
                cost: Number(p.price),
                entry: { plan_id: String(p.plan_id), plan_name: p.plan_name || '', plan_type: p.plan_type || meleType(p.plan_name), plan_day: p.validity || '' }
            }))
    },
    gsubz_exam: {
        groups: EXAM_GROUPS,
        table: 'exam3',
        raw: 'aipexam3',
        fetchGroup: async (g, get) => (await get('gsubz:' + g.service)).map((p) => ({
            uid: String(p.value),
            name: p.displayName,
            sub: g.label,
            cost: Number(p.api_price !== undefined && p.api_price !== '' ? p.api_price : p.price),
            entry: { plan_id: String(p.value), exam_id: String(p.value), exam_name: p.displayName, mode: '', service_id: g.service }
        }))
    },
    gsubz_cable: {
        groups: CABLE_GROUPS,
        table: 'cable3',
        raw: 'aipcable3',
        fetchGroup: async (g, get) => (await get('gsubz:' + g.service)).map((p) => ({
            uid: String(p.value),
            name: p.displayName,
            sub: g.label,
            cost: Number(p.api_price !== undefined && p.api_price !== '' ? p.api_price : p.price),
            entry: { plan_id: String(p.value), plan_name: p.displayName, cable_name: g.key, service_id: g.service }
        }))
    },
    gsubz: {
        groups: DATA_GROUPS,
        table: 'plan3',
        raw: 'aipplan3',
        fetchGroup: async (g, get) => {
            const service = GSUBZ_SERVICES[g.key];
            return (await get('gsubz:' + service)).map((p) => {
                const parts = splitName(p.displayName);
                return {
                    uid: String(p.value),
                    name: p.displayName,
                    sub: service,
                    cost: Number(p.api_price !== undefined && p.api_price !== '' ? p.api_price : p.price),
                    entry: { plan_id: String(p.value), plan_name: parts.name, plan_type: GSUBZ_TYPES[g.key], plan_day: parts.day, service_id: service }
                };
            });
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
        try {
            await sb(env, table, { method: 'POST', body: JSON.stringify(Object.assign({ id: 'main' }, patch)) });
        } catch (err) {
            await sb(env, table, { method: 'POST', body: JSON.stringify(patch) });
        }
    }
}

export async function onRequestPost(context) {
    const { request, env } = context;
    try {
        if (!env.SUPABASE_SERVICE_ROLE_KEY) return json({ success: false, message: 'Server setup is incomplete.' }, 200);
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
        const GROUPS = cfg.groups;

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
            const saved = {};
            try {
                const res = await rest(env, cfg.table + '?select=*&limit=1');
                const row = res.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : {};
                GROUPS.forEach((g) => {
                    const list = parseList(row[g.key]);
                    saved[g.key] = { total: list.length, on_sale: list.filter((e) => e && e.hidden !== true && Number(e.price) > 0).length };
                });
            } catch (err) {
                saved.error = snippet(err && err.message);
            }
            let probe = null;
            try {
                const list = body.provider === 'mele' ? await get('mele') : await get('gsubz:' + (body.provider === 'gsubz_cable' ? 'dstv' : body.provider === 'gsubz_exam' ? 'waec' : GSUBZ_SERVICES.mtn_plan));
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
                saved: saved,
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
                return json({ success: false, message: 'Could not load plans from the provider. ' + errors.slice(0, 2).join(' | ') }, 200);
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
                const fresh = {};
                result.forEach((it) => { fresh[it.uid] = it.entry; });
                mine.forEach((e) => {
                    const gone = !ids[String(e.plan_id)];
                    if (!gone && fresh[String(e.plan_id)]) {
                        const info = fresh[String(e.plan_id)];
                        ['plan_name', 'plan_type', 'plan_day', 'service_id'].forEach((k) => {
                            if (info[k] !== undefined && e[k] !== info[k]) {
                                e[k] = info[k];
                                dirty[g.key] = true;
                            }
                        });
                    }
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
        const message = err instanceof AppError ? err.message : 'Something went wrong: ' + snippet(err && err.message);
        return json({ success: false, message: message }, 200);
    }
}
