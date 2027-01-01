import { rest } from './walletcore.js';
import { answer, failed, authFetch } from './apicore.js';

export async function onRequestPost({ request, env }) {
    if (!env.SUPABASE_SERVICE_ROLE_KEY) return failed(500, 'Server is not configured.');
    try {
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const user = token ? await authFetch(env, 'user', token) : null;
        if (!user) return failed(401, 'Please login again.');
        const portal = user.app_metadata && user.app_metadata.portal;
        const code = portal ? String(portal.referral_code || '') : '';
        if (!/^[A-Za-z0-9]{4,20}$/.test(code)) return failed(403, 'No referral code on this account.');
        const res = await rest(env, 'user_profiles?select=id&user_data->>referred_by=eq.' + code + '&limit=1000');
        if (!res.ok || !Array.isArray(res.data)) return failed(503, 'Please try again.');
        return answer(200, 'success', 'Loaded.', { code: code, referred: res.data.length, percent: 1 });
    } catch (err) {
        console.error('portalrefer', err && err.message);
        return failed(500, 'Something went wrong. Please try again.');
    }
}
