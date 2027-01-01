import { publicPrices, planList, rules, preflight } from './publicapi.js';
import { API_SHARE } from './pricing.js';

async function load(env) {
    const [discos, map] = await Promise.all([planList(env, 'electricity'), rules(env, 'electricity')]);
    return discos
        .filter((d) => !map.has(d.disco) || map.get(d.disco).enabled !== false)
        .map((d) => {
            const rule = map.get(d.disco);
            const value = rule && Number(rule.value) > 0 ? Math.round(Number(rule.value) * API_SHARE * 10000) / 10000 : 0;
            return {
                disco: d.disco,
                name: d.name,
                meter_types: ['prepaid', 'postpaid'],
                min_amount: 500,
                max_amount: 500000,
                service_charge: { type: rule && rule.mode === 'fixed' ? 'fixed' : 'percent', value: value }
            };
        });
}

export const onRequestGet = (context) => publicPrices(context, 'electricity', load);
export const onRequestOptions = preflight;
