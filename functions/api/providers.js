export const PROVIDER = 'https://bilalsadasub.com';

const MELE_BASE = 'https://api.meledata.ng/api/v1/developer';
const GSUBZ_BASE = 'https://api.gsubz.com';
const PROVIDER_TIMEOUT = 28000;
const LOOKUP_TIMEOUT = 12000;
const PLANS_TIMEOUT = 15000;
const MELE_PER_MINUTE = 28;

const MELE_OK = ['success', 'successful', 'delivered', 'completed'];
const MELE_BAD = ['failed', 'error', 'refunded', 'reversed', 'cancelled', 'canceled', 'rejected'];
const GSUBZ_UNSURE = ['GATEWAY_ERROR', 'REQUEST_IN_PROGRESS'];

export const BILAL_NETWORKS = { mtn_plan: 1, itel_data: 2, glo_data: 3, '9mobile_data': 4 };
export const BILAL_NAMES = { mtn_plan: 'MTN', itel_data: 'AIRTEL', glo_data: 'GLO', '9mobile_data': 'T2' };
export const MELE_NETWORKS = { mtn_plan: 'MTN', itel_data: 'AIRTEL', glo_data: 'GLO', '9mobile_data': '9MOBILE' };
export const GSUBZ_SERVICES = { mtn_plan: 'mtn_gifting', itel_data: 'airtel_cg', glo_data: 'glo_data', '9mobile_data': 'etisalat_data' };

const snippet = (text) => String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').slice(0, 200);
const round2 = (n) => Math.round(n * 100) / 100;
const parseJson = (text) => {
    try {
        return JSON.parse(text);
    } catch (err) {
        return null;
    }
};
const positiveOrNull = (v) => {
    const n = Number(v);
    return v !== undefined && v !== null && v !== '' && isFinite(n) && n > 0 ? n : null;
};

export async function callProvider(env, path, payload) {
    try {
        const res = await fetch(PROVIDER + path, {
            method: 'POST',
            redirect: 'manual',
            headers: { Authorization: 'Token ' + env.BILAL_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT)
        });
        const text = await res.text();
        const data = parseJson(text);
        const status = data && typeof data.status === 'string' ? data.status.toLowerCase() : '';
        const message = data && data.message ? String(data.message) : snippet(text) || 'HTTP ' + res.status;
        if (status === 'success') return { state: 'success', data: data, message: message };
        if (status === 'fail' || status === 'failed' || status === 'error') return { state: 'failed', data: data, message: message };
        if (res.status >= 300 && res.status < 500) return { state: 'failed', data: data, message: message };
        return { state: 'unknown', data: data, message: message };
    } catch (err) {
        return { state: 'unknown', data: null, message: 'no answer from provider' };
    }
}

async function bilalBuy(env, request, ref) {
    const path = request.path || '/api/data';
    const base = request.payload || {
        network: BILAL_NETWORKS[request.netKey],
        phone: request.phone,
        data_plan: Number(request.plan_id),
        bypass: false
    };
    return callProvider(env, path, Object.assign({}, base, { 'request-id': ref }));
}

async function bilalStatus() {
    return { state: 'unknown', message: 'Status check is not available for this provider.', cost: null };
}

const meleHeaders = (env) => ({
    Authorization: 'Token ' + env.MELE_API_SCRETE_KEY,
    'Content-Type': 'application/json',
    Accept: 'application/json'
});

function meleRead(res, text, lookup) {
    const data = parseJson(text);
    const inner = data && data.data && typeof data.data === 'object' && !Array.isArray(data.data) ? data.data : {};
    const raw = String(inner.status || (data && typeof data.status === 'string' ? data.status : '')).toLowerCase();
    const message = String((data && data.message) || inner.message || snippet(text) || 'HTTP ' + res.status);
    const cost = positiveOrNull(inner.amount_charged) || positiveOrNull(inner.amount);
    let state = 'unknown';
    if (MELE_OK.indexOf(raw) !== -1) state = 'success';
    else if (MELE_BAD.indexOf(raw) !== -1) state = 'failed';
    else if (lookup && res.status === 404) state = 'missing';
    else if (!lookup && data && data.status === false) state = 'failed';
    else if (!lookup && res.status >= 400 && res.status < 500 && res.status !== 408) state = 'failed';
    return { state: state, message: message, cost: cost, data: data };
}

async function meleBuy(env, request, ref) {
    try {
        const res = await fetch(MELE_BASE + '/data', {
            method: 'POST',
            redirect: 'manual',
            headers: meleHeaders(env),
            body: JSON.stringify({
                network: MELE_NETWORKS[request.netKey],
                phone: request.phone,
                plan: Number(request.plan_id),
                'request-id': ref,
                bypass: false
            }),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT)
        });
        return meleRead(res, await res.text(), false);
    } catch (err) {
        return { state: 'unknown', data: null, message: 'no answer from provider', cost: null };
    }
}

async function meleStatus(env, ref) {
    try {
        const res = await fetch(MELE_BASE + '/data/status?ref=' + encodeURIComponent(ref), {
            headers: meleHeaders(env),
            signal: AbortSignal.timeout(LOOKUP_TIMEOUT)
        });
        return meleRead(res, await res.text(), true);
    } catch (err) {
        return { state: 'unknown', data: null, message: 'no answer from provider', cost: null };
    }
}

function gsubzForm(env, fields) {
    const form = new FormData();
    form.append('api', env.GSUBZ_API_KEYS);
    Object.keys(fields).forEach((k) => form.append(k, fields[k]));
    return form;
}

const gsubzHeaders = (env) => ({ Authorization: 'Bearer ' + env.GSUBZ_API_KEYS, Accept: 'application/json' });

function gsubzRead(res, text, lookup) {
    const data = parseJson(text);
    const status = String((data && data.status) || '').toLowerCase();
    const description = String((data && data.description) || '');
    const code = Number(data && data.code) || res.status;
    const message = [description, data && data.api_response].filter(Boolean).join(' ') || snippet(text) || 'HTTP ' + res.status;
    const cost = positiveOrNull(data && data.amountPaid);
    let state = 'unknown';
    if (status === 'successful' || status === 'success') state = 'success';
    else if (status === 'failed') state = GSUBZ_UNSURE.indexOf(description) !== -1 ? 'unknown' : 'failed';
    if (lookup && state !== 'success' && (code === 404 || description === 'CONTENT_NOT_FOUND')) state = 'missing';
    if (lookup && state === 'failed' && GSUBZ_UNSURE.indexOf(description) !== -1) state = 'unknown';
    return { state: state, message: message, cost: cost, data: data };
}

async function gsubzBuy(env, request, ref) {
    try {
        const res = await fetch(GSUBZ_BASE + '/api/pay/', {
            method: 'POST',
            redirect: 'manual',
            headers: gsubzHeaders(env),
            body: gsubzForm(env, {
                serviceID: request.service_id || GSUBZ_SERVICES[request.netKey],
                plan: String(request.plan_id),
                amount: '',
                phone: request.phone,
                requestID: ref
            }),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT)
        });
        return gsubzRead(res, await res.text(), false);
    } catch (err) {
        return { state: 'unknown', data: null, message: 'no answer from provider', cost: null };
    }
}

async function gsubzStatus(env, ref) {
    try {
        const res = await fetch(GSUBZ_BASE + '/api/verify/', {
            method: 'POST',
            headers: gsubzHeaders(env),
            body: gsubzForm(env, { requestID: ref }),
            signal: AbortSignal.timeout(LOOKUP_TIMEOUT)
        });
        return gsubzRead(res, await res.text(), true);
    } catch (err) {
        return { state: 'unknown', data: null, message: 'no answer from provider', cost: null };
    }
}

async function rateGate(env, name, limit) {
    if (!env.LOCK_KV) return true;
    try {
        const key = 'rate:' + name + ':' + Math.floor(Date.now() / 60000);
        const used = parseInt((await env.LOCK_KV.get(key)) || '0', 10) || 0;
        if (used >= limit) return false;
        await env.LOCK_KV.put(key, String(used + 1), { expirationTtl: 120 });
        return true;
    } catch (err) {
        return true;
    }
}

export async function listMelePlans(env) {
    const res = await fetch(MELE_BASE + '/data/plans', { headers: meleHeaders(env), signal: AbortSignal.timeout(PLANS_TIMEOUT) });
    const text = await res.text();
    const data = parseJson(text);
    const list = data && data.data && Array.isArray(data.data.plans) ? data.data.plans : null;
    if (!res.ok || !list) throw new Error('Mele plans ' + res.status + ': ' + snippet(text));
    return list;
}

export async function listGsubzPlans(env, service) {
    const res = await fetch(GSUBZ_BASE + '/api/plans/?service=' + encodeURIComponent(service), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(PLANS_TIMEOUT)
    });
    const text = await res.text();
    const data = parseJson(text);
    const list = data && Array.isArray(data.plans) ? data.plans : null;
    if (!res.ok || !list) throw new Error('Gsubz plans ' + res.status + ': ' + snippet(text));
    return list;
}

async function bilalCost(env, netKey, planId) {
    const headers = { Accept: 'application/json' };
    if (env.BILAL_API_KEY) {
        headers.Authorization = 'Bearer ' + env.BILAL_API_KEY;
        headers['X-API-Key'] = env.BILAL_API_KEY;
    }
    const res = await fetch(PROVIDER + '/api/v1/plans/data?network=' + BILAL_NAMES[netKey], { headers: headers, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = await res.json();
    const list = data && Array.isArray(data.data) ? data.data : [];
    const found = list.find((p) => String(p.plan_id) === planId);
    return found ? positiveOrNull(found.amount) : null;
}

async function meleCost(env, netKey, planId) {
    const list = await listMelePlans(env);
    const found = list.find((p) => String(p.plan_id) === planId && String(p.network || '').toUpperCase() === MELE_NETWORKS[netKey]);
    return found ? positiveOrNull(found.price) : null;
}

async function gsubzCost(env, netKey, planId, serviceId) {
    const list = await listGsubzPlans(env, serviceId || GSUBZ_SERVICES[netKey]);
    const found = list.find((p) => String(p.value) === planId);
    return found ? positiveOrNull(found.api_price !== undefined ? found.api_price : found.price) : null;
}

export async function liveCost(env, providerName, netKey, planId, serviceId) {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            let cost = null;
            if (providerName === 'mele') cost = await meleCost(env, netKey, planId);
            else if (providerName === 'gsubz') cost = await gsubzCost(env, netKey, planId, serviceId);
            else cost = await bilalCost(env, netKey, planId);
            if (cost !== null) return round2(cost);
        } catch (err) {}
    }
    return null;
}

export const PROVIDERS = {
    bilal: {
        label: 'Plan 1 · Bilal',
        ownerPercent: 40,
        canLookup: false,
        ready: (env) => Boolean(env.BILAL_API_KEY),
        buy: bilalBuy,
        status: bilalStatus,
        gate: async () => true
    },
    mele: {
        label: 'Plan 2 · Mele',
        ownerPercent: 50,
        canLookup: true,
        ready: (env) => Boolean(env.MELE_API_SCRETE_KEY),
        buy: meleBuy,
        status: meleStatus,
        gate: (env) => rateGate(env, 'mele', MELE_PER_MINUTE)
    },
    gsubz: {
        label: 'Plan 3 · Gsubz',
        ownerPercent: 50,
        canLookup: true,
        ready: (env) => Boolean(env.GSUBZ_API_KEYS),
        buy: gsubzBuy,
        status: gsubzStatus,
        gate: async () => true
    }
};

export const SOURCES = { simple: 'bilal', plan2: 'mele', plan3: 'gsubz' };
export const TABLES = {
    bilal: { plans: 'buydata', raw: 'aipbuydata' },
    mele: { plans: 'plan2', raw: 'aipplan2' },
    gsubz: { plans: 'plan3', raw: 'aipplan3' }
};
