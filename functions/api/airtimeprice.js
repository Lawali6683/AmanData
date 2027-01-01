import { publicPrices, rules, preflight } from './publicapi.js';
import { NETWORKS } from './apicore.js';

async function load(env) {
    const map = await rules(env, 'airtime');
    return Object.keys(NETWORKS)
        .filter((id) => !map.has(id) || map.get(id).enabled !== false)
        .map((id) => ({ network: id, name: NETWORKS[id].name, min_amount: 50, max_amount: 50000, price_per_100: 100 }));
}

export const onRequestGet = (context) => publicPrices(context, 'airtime', load);
export const onRequestOptions = preflight;
