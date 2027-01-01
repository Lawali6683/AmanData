import { rpc, readBody } from './walletcore.js';
import { ROOT, answer, failed, authFetch, buildKey, hmac } from './apicore.js';

const MAX_TRIES = 5;

async function masked(env, userId, portal) {
    if (!portal.key_mode) return null;
    const key = await buildKey(env, userId, portal.key_mode, portal.key_ver);
    return 'amd_' + portal.key_mode + '_••••••••' + key.slice(-4);
}

async function reveal(env, user, password) {
    const portal = user.app_metadata.portal;
    if (!portal.key_mode) return failed(404, 'Create a key first.');
    const lock = 'key-reveal:' + user.id;
    const tries = env.LOCK_KV ? parseInt((await env.LOCK_KV.get(lock)) || '0', 10) || 0 : 0;
    if (tries >= MAX_TRIES) return failed(429, 'Too many attempts. Try again in 10 minutes.');
    const res = await fetch(ROOT + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, password: password }),
        signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) {
        if (env.LOCK_KV) await env.LOCK_KV.put(lock, String(tries + 1), { expirationTtl: 600 });
        return failed(403, 'Incorrect password.');
    }
    return answer(200, 'success', 'Key shown.', { key: await buildKey(env, user.id, portal.key_mode, portal.key_ver) });
}

async function create(env, user, mode, pin) {
    if (mode !== 'test' && mode !== 'live') return failed(400, 'Invalid request.');
    if (!/^\d{6}$/.test(pin)) return failed(400, 'Enter your 6 digit PIN.');
    const check = await rpc(env, 'portal_check_pin', { p_user: user.id, p_hash: await hmac(env, user.id + ':' + pin) });
    if (!check.ok) return failed(503, 'Service is busy. Please try again.');
    if (check.data === 'locked') return failed(429, 'Too many wrong PIN attempts. Try again in 10 minutes.');
    if (check.data !== 'ok') return failed(403, 'Incorrect PIN.');
    const made = await rpc(env, 'portal_new_key', { p_user: user.id, p_mode: mode });
    if (!made.ok) return failed(503, 'Could not create the key. Please try again.');
    if (!made.data) return failed(403, 'Activate your API account first.');
    return answer(200, 'success', mode === 'live' ? 'Live key created.' : 'Test key created.', { key: await buildKey(env, user.id, mode, made.data) });
}

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PIN_SECRET) return failed(500, 'Server is not configured.');
    try {
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const user = token ? await authFetch(env, 'user', token) : null;
        if (!user) return failed(401, 'Please login again.');
        const portal = user.app_metadata && user.app_metadata.portal;
        if (!portal) return failed(403, 'Please register on the API portal first.');
        const body = await readBody(request);
        if (!body) return failed(400, 'Invalid request.');
        if (body.action === 'info') {
            return answer(200, 'success', 'Loaded.', { account_type: portal.account_type, mode: portal.key_mode || null, masked: await masked(env, user.id, portal) });
        }
        if (body.action === 'reveal') return await reveal(env, user, String(body.password || ''));
        if (body.action === 'create') return await create(env, user, String(body.mode || ''), String(body.pin || ''));
        return failed(400, 'Unknown action.');
    } catch (err) {
        console.error('portalkeys', err && err.message);
        return failed(500, 'Something went wrong. Please try again.');
    }
}
