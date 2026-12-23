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
export const MELE_AIRTIME = { mtn: 'MTN', airtel: 'AIRTEL', glo: 'GLO', '9mobile': '9MOBILE' };
export const GSUBZ_AIRTIME = { mtn: 'mtn', airtel: 'airtel', glo: 'glo', '9mobile': 'etisalat' };

export function normalizeMeleNetwork(value) {
    const n = String(value || '').toUpperCase();
    if (n.indexOf('9MOBILE') !== -1 || n.indexOf('ETISALAT') !== -1 || n === 'T2') return '9MOBILE';
    return n;
}

export function parsePins(message) {
    const text = String(message || '');
    const out = [];
    const re = /([A-Za-z0-9]+)\s*<=>\s*([A-Za-z0-9]+)/g;
    let m = re.exec(text);
    while (m) {
        const a = m[1];
        const b = m[2];
        const aLetters = /[A-Za-z]/.test(a);
        const bLetters = /[A-Za-z]/.test(b);
        if (aLetters && !bLetters) out.push({ pin: b, serial: a });
        else out.push({ pin: a, serial: b });
        m = re.exec(text);
    }
    return out;
}

export function extraFrom(kind, message, amount) {
    if (kind === 'exam') {
        const pins = parsePins(message);
        return pins.length ? { pins: pins } : {};
    }
    if (kind === 'electricity') {
        const m = String(message || '').match(/token\s*:?\s*([0-9][0-9\s-]{7,})/i);
        const token = m ? m[1].trim() : '';
        return token ? { token: token, units: '', face_amount: amount } : {};
    }
    return {};
}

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
    'X-API-Key': env.MELE_API_SCRETE_KEY,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'AmanData/1.0'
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
    const kind = request.kind || 'data';
    const url = kind === 'airtime' ? '/topup' : '/data';
    const payload = kind === 'airtime'
        ? { network: MELE_AIRTIME[request.network], phone: request.phone, amount: Number(request.amount), reference: ref, 'request-id': ref }
        : { network: MELE_NETWORKS[request.netKey], phone: request.phone, plan: Number(request.plan_id), 'request-id': ref, bypass: false };
    try {
        const res = await fetch(MELE_BASE + url, {
            method: 'POST',
            redirect: 'manual',
            headers: meleHeaders(env),
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT)
        });
        return meleRead(res, await res.text(), false);
    } catch (err) {
        return { state: 'unknown', data: null, message: 'no answer from provider', cost: null };
    }
}

async function meleStatus(env, ref) {
    try {
        const res = await fetch(MELE_BASE + '/transaction/status?ref=' + encodeURIComponent(ref), {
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

function gsubzFields(request, ref) {
    const kind = request.kind || 'data';
    if (kind === 'airtime') {
        return { serviceID: GSUBZ_AIRTIME[request.network], amount: String(request.amount), phone: request.phone, requestID: ref };
    }
    if (kind === 'exam') {
        return { serviceID: request.service_id, plan: String(request.plan), amount: '', phone: request.phone, requestID: ref };
    }
    if (kind === 'cable') {
        return {
            serviceID: request.service_id,
            variation_code: request.variation_code,
            phone: request.phone,
            amount: '',
            customerID: request.iuc,
            requestID: ref
        };
    }
    if (kind === 'electricity') {
        return {
            serviceID: request.service_id,
            phone: request.phone,
            customerID: request.meter,
            amount: String(request.amount),
            variation_code: request.meter_type,
            requestID: ref
        };
    }
    return {
        serviceID: request.service_id || GSUBZ_SERVICES[request.netKey],
        plan: String(request.plan_id),
        amount: '',
        phone: request.phone,
        requestID: ref
    };
}

async function gsubzBuy(env, request, ref) {
    try {
        const res = await fetch(GSUBZ_BASE + '/api/pay/', {
            method: 'POST',
            redirect: 'manual',
            headers: gsubzHeaders(env),
            body: gsubzForm(env, gsubzFields(request, ref)),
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

function melePlanList(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== 'object') return null;
    const d = data.data;
    if (Array.isArray(d)) return d;
    if (d && Array.isArray(d.plans)) return d.plans;
    if (d && d.plans && typeof d.plans === 'object') {
        const out = [];
        Object.keys(d.plans).forEach((k) => {
            if (Array.isArray(d.plans[k])) d.plans[k].forEach((p) => out.push(Object.assign({ network: k }, p)));
        });
        if (out.length) return out;
    }
    if (Array.isArray(data.plans)) return data.plans;
    return null;
}

export async function listMelePlans(env) {
    const key = env.MELE_API_SCRETE_KEY;
    if (!key) throw new Error('MELE_API_SCRETE_KEY is missing in Cloudflare.');
    const variants = [{ Authorization: 'Token ' + key }, { Authorization: 'Bearer ' + key }, { 'X-API-Key': key }];
    let last = 'no answer';
    for (const extra of variants) {
        try {
            const res = await fetch(MELE_BASE + '/data/plans', {
                headers: Object.assign({ Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; AmanData/1.0)' }, extra),
                signal: AbortSignal.timeout(PLANS_TIMEOUT)
            });
            const text = await res.text();
            const data = parseJson(text);
            const list = melePlanList(data);
            if (res.ok && list && list.length) return list;
            last = 'HTTP ' + res.status + ' ' + (data && data.message ? String(data.message) : snippet(text));
        } catch (err) {
            last = snippet(err && err.message) || 'no answer';
        }
    }
    throw new Error('Mele plans: ' + last);
}

export async function listGsubzPlans(env, service) {
    const res = await fetch(GSUBZ_BASE + '/api/plans/?service=' + encodeURIComponent(service), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(PLANS_TIMEOUT)
    });
    const text = await res.text();
    const data = parseJson(text);
    const raw = data && Array.isArray(data.plans) ? data.plans : data && Array.isArray(data.list) ? data.list : null;
    if (!res.ok || !raw) throw new Error('Gsubz plans ' + res.status + ': ' + snippet(text));
    return raw
        .filter((p) => p && p.value !== undefined && p.value !== null)
        .map((p) => ({
            displayName: String(p.displayName || p.display_name || p.name || p.value),
            value: String(p.value),
            price: p.price,
            api_price: p.api_price
        }));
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
    const found = list.find((p) => String(p.plan_id) === planId && normalizeMeleNetwork(p.network) === MELE_NETWORKS[netKey]);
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
        supports: ['data'],
        ready: (env) => Boolean(env.BILAL_API_KEY),
        buy: bilalBuy,
        status: bilalStatus,
        gate: async () => true
    },
    mele: {
        label: 'Plan 2 · Mele',
        ownerPercent: 50,
        canLookup: true,
        supports: ['data', 'airtime'],
        ready: (env) => Boolean(env.MELE_API_SCRETE_KEY),
        buy: meleBuy,
        status: meleStatus,
        gate: (env) => rateGate(env, 'mele', MELE_PER_MINUTE)
    },
    gsubz: {
        label: 'Plan 3 · Gsubz',
        ownerPercent: 50,
        canLookup: true,
        supports: ['data', 'airtime', 'electricity', 'cable', 'exam'],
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
