import { rest } from './walletcore.js';
import { listPlans } from './orders.js';

const HEADERS = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS'
};
const CACHE_SECONDS = 300;

function reply(body, status, maxAge) {
    return new Response(JSON.stringify(body), {
        status: status,
        headers: Object.assign({ 'Cache-Control': maxAge ? 'public, max-age=' + maxAge : 'no-store' }, HEADERS)
    });
}

export const preflight = () => new Response(null, { status: 204, headers: HEADERS });

export async function rules(env, service) {
    const res = await rest(env, 'bill_pricing?service=eq.' + service + '&select=item_id,mode,value,enabled');
    if (!res.ok || !Array.isArray(res.data)) throw new Error('bill_pricing ' + res.status);
    return new Map(res.data.map((r) => [String(r.item_id), r]));
}

export async function planList(env, of) {
    const out = await (await listPlans(env, of, 'api')).json();
    return out.plans;
}

export async function publicPrices(context, service, load) {
    const { env, request } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PIN_SECRET) return reply({ success: false, message: 'Server is not configured.' }, 500);
    try {
        const cache = typeof caches !== 'undefined' ? caches.default : null;
        const address = new URL(request.url);
        const key = new Request(address.origin + address.pathname);
        const saved = cache ? await cache.match(key) : null;
        if (saved) return saved;
        const items = await load(env);
        const found = Object.values(items).some((v) => (Array.isArray(v) ? v.length > 0 : true));
        const response = reply({ success: true, service: service, currency: 'NGN', items: items, updated_at: new Date().toISOString() }, 200, found ? CACHE_SECONDS : 0);
        if (cache && found) context.waitUntil(cache.put(key, response.clone()));
        return response;
    } catch (err) {
        console.error('public ' + service, err && err.message);
        return reply({ success: false, message: 'Prices are not available right now. Please try again.' }, 503);
    }
}
