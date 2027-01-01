import { rest, rpc, json, readBody, toNumber } from './walletcore.js';

const ROOT = 'https://pzyxknmysydjbszumptt.supabase.co';
const OWNER_EMAIL = 'harunalawali5522@gmail.com';
const RESELLER_PRICE = 5000;
const RESELLER_FEE = 4950;

const fail = (code, message) => json({ success: false, code: code, message: message }, code);

async function currentUser(env, request) {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const res = await fetch(ROOT + '/auth/v1/user', {
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user && user.id ? user : null;
}

async function hashPin(env, userId, pin) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(env.PIN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sign = await crypto.subtle.sign('HMAC', key, encoder.encode(userId + ':' + pin));
    return Array.from(new Uint8Array(sign), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function checkPin(env, userId, pin) {
    if (!/^\d{6}$/.test(pin)) return fail(400, 'Enter your 6 digit PIN.');
    const res = await rpc(env, 'portal_check_pin', { p_user: userId, p_hash: await hashPin(env, userId, pin) });
    if (!res.ok) return fail(503, 'Service is busy. Please try again.');
    if (res.data === 'locked') return fail(429, 'Too many wrong PIN attempts. Try again in 10 minutes.');
    if (res.data !== 'ok') return fail(403, 'Incorrect PIN.');
    return null;
}

async function overview(env, user) {
    const res = await rest(env, 'user_profiles?id=eq.' + user.id + '&select=balance:user_data->>user_balance,accounts:user_data->virtual_accounts');
    if (!res.ok || !Array.isArray(res.data) || !res.data[0]) return fail(404, 'Account not found.');
    const portal = user.app_metadata.portal;
    return json({
        success: true,
        code: 200,
        business_name: portal.business_name,
        full_name: portal.full_name,
        account_type: portal.account_type,
        referral_code: portal.referral_code,
        balance: toNumber(res.data[0].balance),
        accounts: Array.isArray(res.data[0].accounts) ? res.data[0].accounts : [],
        reseller_price: RESELLER_PRICE,
        reseller_fee: RESELLER_FEE
    });
}

async function becomeReseller(env, user) {
    const res = await rpc(env, 'portal_upgrade', {
        p_user: user.id,
        p_fee: RESELLER_FEE,
        p_reference: 'RSL_' + crypto.randomUUID().replace(/-/g, ''),
        p_owner_email: OWNER_EMAIL
    });
    if (res.ok) return json({ success: true, code: 200, message: 'Your reseller dashboard is now active.' });
    const reason = String((res.data && res.data.message) || '');
    if (reason.includes('INSUFFICIENT_FUNDS')) return fail(402, 'Your balance is not enough. Fund your wallet with ₦5,000.');
    if (reason.includes('ALREADY_RESELLER')) return fail(409, 'You are already a reseller.');
    console.error('portal_upgrade', res.status, reason);
    return fail(503, 'Could not activate. You have not been charged.');
}

async function useApi(env, user) {
    const res = await rpc(env, 'portal_use_api', { p_user: user.id });
    if (!res.ok || res.data !== true) return fail(503, 'Could not activate API. Please try again.');
    return json({ success: true, code: 200, message: 'API account is now active.' });
}

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PIN_SECRET) return fail(500, 'Server is not configured.');
    try {
        const user = await currentUser(env, request);
        if (!user) return fail(401, 'Please login again.');
        if (!user.app_metadata || !user.app_metadata.portal) return fail(403, 'Please register on the API portal first.');
        const body = await readBody(request);
        if (!body) return fail(400, 'Invalid request.');
        if (body.action === 'overview') return await overview(env, user);
        if (body.action !== 'reseller' && body.action !== 'api') return fail(400, 'Unknown action.');
        const refused = await checkPin(env, user.id, String(body.pin || ''));
        if (refused) return refused;
        return body.action === 'reseller' ? await becomeReseller(env, user) : await useApi(env, user);
    } catch (err) {
        console.error('portal', err && err.message);
        return fail(500, 'Something went wrong. Check your balance before trying again.');
    }
}
