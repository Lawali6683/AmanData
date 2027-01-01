import { dataCatalog } from './dataplans.js';
import { tierPrices } from './pricing.js';

const NETWORKS = [
    { key: 'mtn_plan', name: 'MTN' },
    { key: 'itel_data', name: 'Airtel' },
    { key: 'glo_data', name: 'Glo' },
    { key: '9mobile_data', name: '9mobile' }
];

const HEADERS = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
};

const reply = (body, status, cache) =>
    new Response(JSON.stringify(body), { status: status, headers: Object.assign({ 'Cache-Control': cache }, HEADERS) });

function describe(plan, id) {
    const name = String(plan.plan_name || '').trim();
    const size = name.match(/\d+(\.\d+)?\s?(MB|GB|TB)/i);
    const days = name.match(/\d+\s?(day|week|month)s?/i);
    const kind = name.match(/\b(SME2|SME|CORPORATE|GIFTING|CG|AWOOF|DATA SHARE)\b/i);
    return {
        plan_id: id,
        name: name,
        size: size ? size[0].replace(/\s/g, '').toUpperCase() : name,
        validity: String(plan.validity || plan.duration || (days ? days[0] : '')),
        type: String(plan.plan_type || plan.type || (kind ? kind[0] : '')).toUpperCase()
    };
}

export async function onRequestGet(context) {
    try {
        const catalog = await dataCatalog(context.env);
        const networks = await Promise.all(NETWORKS.map(async (net) => {
            const plans = [];
            (await catalog(net.key)).forEach((item) => {
                const prices = tierPrices(item.price, item.cost);
                if (prices) plans.push(Object.assign(describe(item.plan, item.id), prices));
            });
            plans.sort((a, b) => a.customer - b.customer);
            return { key: net.key, name: net.name, plans: plans };
        }));
        return reply({ success: true, code: 200, currency: 'NGN', updated_at: new Date().toISOString(), networks: networks }, 200, 'public, max-age=60');
    } catch (err) {
        console.error('plans', err && err.message);
        return reply({ success: false, code: 503, message: 'Prices are not available right now. Please try again.' }, 503, 'no-store');
    }
}

export function onRequestOptions() {
    return new Response(null, { status: 204, headers: HEADERS });
}
