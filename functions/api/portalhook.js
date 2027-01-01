import { rpc, readBody } from './walletcore.js';
import { answer, failed, authFetch, hmac } from './apicore.js';
import { hookSecret, validHookUrl, deliver } from './devhook.js';

const TEST_LIMIT = 5;

async function checkPin(env, userId, pin) {
    if (!/^\d{6}$/.test(pin)) return failed(400, 'Enter your 6 digit PIN.');
    const res = await rpc(env, 'portal_check_pin', { p_user: userId, p_hash: await hmac(env, userId + ':' + pin) });
    if (!res.ok) return failed(503, 'Service is busy. Please try again.');
    if (res.data === 'locked') return failed(429, 'Too many wrong PIN attempts. Try again in 10 minutes.');
    return res.data === 'ok' ? null : failed(403, 'Incorrect PIN.');
}

async function test(env, user) {
    const url = user.app_metadata.portal.webhook_url;
    if (!url) return failed(404, 'Save your webhook URL first.');
    if (env.LOCK_KV) {
        const key = 'hook-test:' + user.id;
        const used = parseInt((await env.LOCK_KV.get(key)) || '0', 10) || 0;
        if (used >= TEST_LIMIT) return failed(429, 'Too many tests. Try again in 10 minutes.');
        await env.LOCK_KV.put(key, String(used + 1), { expirationTtl: 600 });
    }
    const sent = await deliver(env, user.id, url, { event: 'test', reference: 'test-webhook', status: 'success', sent_at: new Date().toISOString() });
    return sent ? answer(200, 'success', 'Your server received the test.') : failed(502, 'Your server did not reply with status 200.');
}

export async function onRequestPost({ request, env }) {
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PIN_SECRET) return failed(500, 'Server is not configured.');
    try {
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const user = token ? await authFetch(env, 'user', token) : null;
        if (!user) return failed(401, 'Please login again.');
        const portal = user.app_metadata && user.app_metadata.portal;
        if (!portal) return failed(403, 'Please register on the API portal first.');
        const body = await readBody(request);
        if (!body) return failed(400, 'Invalid request.');
        if (body.action === 'info') return answer(200, 'success', 'Loaded.', { active: portal.account_type === 'api', url: portal.webhook_url || '' });
        if (portal.account_type !== 'api') return failed(403, 'Activate your API account first.');
        if (body.action === 'test') return await test(env, user);
        if (body.action !== 'secret' && body.action !== 'save') return failed(400, 'Unknown action.');

        const url = String(body.url || '').trim();
        if (body.action === 'save' && url && !validHookUrl(url)) return failed(400, 'Use a full https address of your own website.');
        const refused = await checkPin(env, user.id, String(body.pin || ''));
        if (refused) return refused;
        if (body.action === 'secret') return answer(200, 'success', 'Secret shown.', { secret: await hookSecret(env, user.id) });
        const saved = await rpc(env, 'portal_set_webhook', { p_user: user.id, p_url: url ? validHookUrl(url) : '' });
        if (!saved.ok || saved.data !== true) return failed(503, 'Could not save. Run the new SQL or try again.');
        return answer(200, 'success', url ? 'Webhook saved.' : 'Webhook removed.');
    } catch (err) {
        console.error('portalhook', err && err.message);
        return failed(500, 'Something went wrong. Please try again.');
    }
}
