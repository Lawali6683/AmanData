import { rpc, readBody } from './walletcore.js';
import { failed, hmac, authFetch, readRequest, SERVICES } from './apicore.js';
import { listPlans, purchase } from './orders.js';

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.BILAL_API_KEY || !env.PIN_SECRET) return failed(500, 'Server is not configured.');
    try {
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const user = token ? await authFetch(env, 'user', token) : null;
        if (!user) return failed(401, 'Please login again.');
        const portal = user.app_metadata && user.app_metadata.portal;
        if (!portal || portal.account_type !== 'reseller') return failed(403, 'This page is for resellers only.');

        const body = await readBody(request.clone());
        const q = await readRequest(request);
        if (q.error) return failed(400, q.error);
        if (q.action === 'plans') return await listPlans(env, q.of, 'reseller');
        if (!SERVICES.includes(q.action)) return failed(400, 'Unknown service.');

        const pin = String((body && body.pin) || '');
        if (!/^\d{6}$/.test(pin)) return failed(400, 'Enter your 6 digit PIN.');
        const check = await rpc(env, 'portal_check_pin', { p_user: user.id, p_hash: await hmac(env, user.id + ':' + pin) });
        if (!check.ok) return failed(503, 'Service is busy. Please try again.');
        if (check.data === 'locked') return failed(429, 'Too many wrong PIN attempts. Try again in 10 minutes.');
        if (check.data !== 'ok') return failed(403, 'Incorrect PIN.');

        const reference = 'RS_' + (await hmac(env, 'ref:' + user.id + ':' + q.reference)).slice(0, 32);
        return await purchase(context, user.id, q, 'reseller', reference);
    } catch (err) {
        console.error('resell', err && err.message);
        return failed(500, 'Unknown result. Check your balance before trying again.');
    }
}
