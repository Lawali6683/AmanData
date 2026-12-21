import { MSG, fail, isUuid, readBody, pickRequestId, pick, firstRow, parseList, positiveOrNull, round2, processPurchase } from './walletcore.js';
import { SOURCES, TABLES, GSUBZ_SERVICES, liveCost } from './providers.js';

const NETWORKS = {
    mtn_plan: { id: 1, name: 'MTN' },
    itel_data: { id: 2, name: 'AIRTEL' },
    glo_data: { id: 3, name: 'GLO' },
    '9mobile_data': { id: 4, name: 'T2' }
};

async function storedCost(env, table, netKey, planId) {
    try {
        const row = await firstRow(env, table);
        const plan = parseList(row ? row[netKey] : null).find((p) => String(p.plan_id) === planId);
        return plan ? positiveOrNull(plan.amount) : null;
    } catch (err) {
        return null;
    }
}

export async function onRequestPost(context) {
    const { request, env } = context;

    const body = await readBody(request);
    if (!body) return fail(MSG.invalid, 400);

    const uuid = String(body.uuid || '');
    const pin = String(body.pin || '');
    const phone = String(body.phone || '').trim();
    const planId = String(body.plan_id || '');
    const netKey = String(body.network_key || '');
    const net = pick(NETWORKS, netKey);

    if (!isUuid(uuid) || !/^\d{4}$/.test(pin) || !/^(0\d{10}|234\d{10})$/.test(phone) || !/^[A-Za-z0-9_-]{1,40}$/.test(planId) || !net) {
        return fail(MSG.details, 400);
    }

    const providerName = pick(SOURCES, String(body.source || ''));
    if (!providerName) return fail('This plan is not available yet.', 400);
    const tables = TABLES[providerName];

    const reference = 'Data_' + pickRequestId(body.request_id);

    return processPurchase(context, {
        uuid: uuid,
        pin: pin,
        reference: reference,
        service: 'data',
        provider: providerName,
        prepare: async () => {
            const row = await firstRow(env, tables.plans);
            const plan = parseList(row ? row[netKey] : null).find((p) => String(p.plan_id) === planId && p.hidden !== true);
            const price = plan ? round2(Number(plan.price)) : 0;
            if (!plan || !(price > 0)) return fail('This plan is no longer available.', 400);

            const serviceId = providerName === 'gsubz' ? String(plan.service_id || GSUBZ_SERVICES[netKey]) : '';

            let cost = await liveCost(env, providerName, netKey, planId, serviceId);
            if (cost === null) cost = await storedCost(env, tables.raw, netKey, planId);
            if (cost !== null && price < cost) return fail('This plan is temporarily unavailable. Please try again later.', 400);

            return {
                total: price,
                cost: cost,
                phone: phone,
                tx: { type: 'data purchase', title: net.name + ' ' + plan.plan_name + ' to ' + phone },
                request: { netKey: netKey, phone: phone, plan_id: planId, service_id: serviceId },
                success: () => ({ body: { message: plan.plan_name + ' has been sent to ' + phone + '.' } })
            };
        }
    });
}
