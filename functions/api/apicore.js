import { json, readBody } from './walletcore.js';

export const ROOT = 'https://pzyxknmysydjbszumptt.supabase.co';
export const NETWORKS = {
    mtn: { id: 1, name: 'MTN', column: 'mtn_plan', live: 'MTN' },
    airtel: { id: 2, name: 'AIRTEL', column: 'itel_data', live: 'AIRTEL' },
    glo: { id: 3, name: 'GLO', column: 'glo_data', live: 'GLO' },
    '9mobile': { id: 4, name: '9MOBILE', column: '9mobile_data', live: 'T2' }
};
export const CABLES = {
    DSTV: { id: 2, live: 'DSTV', match: 'DSTV' },
    GOTV: { id: 1, live: 'GOTV', match: 'GOTV' },
    STARTIMES: { id: 3, live: 'STARTIME', match: 'STARTIME' }
};
export const EXAMS = { waec: 'wec_data', neco: 'neco_data', nabteb: 'nabteb_data', jamb: 'jamb_data' };
export const SERVICES = ['data', 'airtime', 'tv', 'exam', 'electricity'];

export const answer = (code, status, message, extra) =>
    json(Object.assign({ success: status === 'success', code: code, status: status, message: message }, extra), code);

export const failed = (code, message) => answer(code, 'failed', message);

export function sameText(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

export async function hmac(env, text) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(env.PIN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sign = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
    return Array.from(new Uint8Array(sign), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildKey(env, userId, mode, version) {
    const secret = await hmac(env, 'key:' + mode + ':' + userId + ':' + version);
    return 'amd_' + mode + '_' + userId.replace(/-/g, '') + '_' + secret.slice(0, 48);
}

export async function authFetch(env, path, token) {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const res = await fetch(ROOT + '/auth/v1/' + path, {
        headers: { apikey: key, Authorization: 'Bearer ' + (token || key) },
        signal: AbortSignal.timeout(10000)
    });
    if (res.status >= 500) throw new Error('auth ' + res.status);
    return res.ok ? res.json() : null;
}

export async function keyOwner(env, request, mode) {
    const given = (request.headers.get('Authorization') || '').replace(/^(Bearer|Token)\s+/i, '').trim();
    const match = given.match(new RegExp('^amd_' + mode + '_([0-9a-f]{32})_[0-9a-f]{48}$'));
    if (!match) return null;
    const id = match[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    const user = await authFetch(env, 'admin/users/' + id);
    const portal = user && user.app_metadata && user.app_metadata.portal;
    if (!portal || portal.key_mode !== mode) return null;
    if (!sameText(given, await buildKey(env, id, mode, portal.key_ver))) return null;
    return { id: id, portal: portal };
}

export async function readRequest(request) {
    const body = await readBody(request);
    if (!body) return { error: 'Send a JSON body.' };
    const action = String(body.service || '');
    if (action === 'balance') return { action: action };
    if (action === 'plans') {
        const of = String(body.of || '');
        return SERVICES.includes(of) && of !== 'airtime' ? { action: action, of: of } : { error: 'Set "of" to data, tv, exam or electricity.' };
    }
    const reference = String(body.reference || '');
    if (action !== 'status' && !SERVICES.includes(action)) return { error: 'Unknown service.' };
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(reference)) return { error: 'Send a unique reference of 8 to 40 letters or numbers.' };
    const out = { action: action, reference: reference };
    if (action === 'status') return out;

    const text = (name) => String(body[name] === undefined || body[name] === null ? '' : body[name]).trim();
    out.phone = text('phone');
    const phoneOk = /^(0\d{10}|234\d{10})$/.test(out.phone);
    if (out.phone && !phoneOk) return { error: 'The phone number is not correct.' };

    if (action === 'data' || action === 'airtime') {
        out.network = text('network').toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(NETWORKS, out.network)) return { error: 'network must be mtn, airtel, glo or 9mobile.' };
        if (!phoneOk) return { error: 'Send a phone number.' };
    }
    if (action === 'data' || action === 'tv') {
        out.planId = text('plan_id');
        if (!/^\d{1,9}$/.test(out.planId)) return { error: 'plan_id is not correct.' };
    }
    if (action === 'airtime' || action === 'electricity') {
        out.amount = Number(body.amount);
        const min = action === 'airtime' ? 50 : 500;
        const max = action === 'airtime' ? 50000 : 500000;
        if (!Number.isInteger(out.amount) || out.amount < min || out.amount > max) return { error: 'amount must be a whole number from ' + min + ' to ' + max + '.' };
    }
    if (action === 'tv') {
        out.provider = text('provider').toUpperCase();
        out.iuc = text('iuc');
        if (!Object.prototype.hasOwnProperty.call(CABLES, out.provider)) return { error: 'provider must be DSTV, GOTV or STARTIMES.' };
        if (!/^\d{10}$/.test(out.iuc)) return { error: 'iuc must be 10 digits.' };
    }
    if (action === 'exam') {
        out.exam = text('exam').toLowerCase();
        out.examId = text('exam_id');
        out.profileCode = text('profile_code');
        out.quantity = body.quantity === undefined ? 1 : Number(body.quantity);
        if (!Object.prototype.hasOwnProperty.call(EXAMS, out.exam)) return { error: 'exam must be waec, neco, nabteb or jamb.' };
        if (!/^\d{1,3}$/.test(out.examId)) return { error: 'exam_id is not correct.' };
        if (!Number.isInteger(out.quantity) || out.quantity < 1 || out.quantity > 10) return { error: 'quantity must be 1 to 10.' };
    }
    if (action === 'electricity') {
        out.disco = text('disco');
        out.meter = text('meter');
        out.meterType = text('meter_type').toLowerCase();
        if (!/^\d{1,3}$/.test(out.disco)) return { error: 'disco is not correct.' };
        if (!/^\d{6,20}$/.test(out.meter)) return { error: 'meter is not correct.' };
        if (out.meterType !== 'prepaid' && out.meterType !== 'postpaid') return { error: 'meter_type must be prepaid or postpaid.' };
    }
    return out;
}
