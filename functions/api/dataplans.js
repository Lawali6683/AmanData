import { firstRow, parseList, positiveOrNull, round2 } from './walletcore.js';
import { PROVIDERS, TABLES, GSUBZ_SERVICES } from './providers.js';
import { hmac } from './apicore.js';

export async function publicPlanId(env, provider, netKey, planId) {
    const hash = await hmac(env, 'plan:' + provider + ':' + netKey + ':' + planId);
    return String(100000000 + (parseInt(hash.slice(0, 8), 16) % 900000000));
}

export function planDays(plan) {
    const name = String(plan.plan_name || '');
    const saved = [plan.plan_day, plan.validity, plan.duration].map((v) => String(v === undefined || v === null ? '' : v).trim()).find((v) => v && v !== '0') || '';
    const inName = name.match(/\d+\s?-?\s?(hour|hr|day|week|month)s?\b/i) || name.match(/\b(daily|weekly|monthly)\b/i);
    const text = saved || (inName ? inName[0] : '');
    if (/^\d+$/.test(text)) return text + (Number(text) === 1 ? ' Day' : ' Days');
    const found = /^(\d+)\s?-?\s?(hour|hr|day|week|month)s?\b/i.exec(text);
    if (!found) return text;
    const unit = found[2].toLowerCase() === 'hr' ? 'Hour' : found[2].charAt(0).toUpperCase() + found[2].slice(1).toLowerCase();
    return found[1] + ' ' + unit + (Number(found[1]) === 1 ? '' : 's');
}

export async function dataCatalog(env) {
    const names = Object.keys(TABLES).filter((name) => PROVIDERS[name] && PROVIDERS[name].ready(env));
    const tables = await Promise.all(names.map(async (name) => {
        const [selling, buying] = await Promise.all([firstRow(env, TABLES[name].plans), firstRow(env, TABLES[name].raw)]);
        return { provider: name, selling: selling, buying: buying };
    }));
    return async (netKey) => {
        const out = [];
        for (const table of tables) {
            const costs = new Map(parseList(table.buying ? table.buying[netKey] : null).map((p) => [String(p.plan_id), positiveOrNull(p.amount)]));
            const seen = new Set();
            for (const plan of parseList(table.selling ? table.selling[netKey] : null)) {
                const price = round2(Number(plan.price));
                const planId = String(plan.plan_id === undefined || plan.plan_id === null ? '' : plan.plan_id).trim();
                if (plan.hidden === true || !(price > 0) || !planId || !plan.plan_name || seen.has(planId)) continue;
                seen.add(planId);
                out.push({
                    id: await publicPlanId(env, table.provider, netKey, planId),
                    provider: table.provider,
                    netKey: netKey,
                    planId: planId,
                    serviceId: table.provider === 'gsubz' ? String(plan.service_id || GSUBZ_SERVICES[netKey]) : '',
                    price: price,
                    cost: costs.get(planId) || null,
                    plan: plan
                });
            }
        }
        return out;
    };
}
