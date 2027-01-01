import { MSG, fail, firstRow, parseList, positiveOrNull, round2, pricingRule, serviceCharge, providerCost, processPurchase, PROVIDER } from './walletcore.js';
import { tierPrices, API_SHARE, RESELLER_SHARE } from './pricing.js';
import { liveCost } from './providers.js';
import { dataCatalog, planDays } from './dataplans.js';
import { answer, failed, NETWORKS, CABLES, EXAMS } from './apicore.js';

const UNAVAILABLE = 'This item is temporarily unavailable.';

async function provider(env, path) {
    try {
        const res = await fetch(PROVIDER + path, {
            headers: { Accept: 'application/json', Authorization: 'Bearer ' + env.BILAL_API_KEY, 'X-API-Key': env.BILAL_API_KEY },
            signal: AbortSignal.timeout(10000)
        });
        const data = await res.json();
        return data && Array.isArray(data.data) ? data.data : [];
    } catch (err) {
        return [];
    }
}

async function dataPlans(env, tier) {
    const catalog = await dataCatalog(env);
    return async (net) => (await catalog(net.column)).map((item) => {
        const prices = tierPrices(item.price, item.cost);
        return Object.assign({}, item, {
            plan_id: item.id,
            name: String(item.plan.plan_name || ''),
            days: planDays(item.plan),
            price: item.cost && prices ? prices[tier] : null,
            customer: item.price
        });
    }).filter((p) => p.price !== null);
}

async function tvPlans(env, cable, tier) {
    const [row, live] = await Promise.all([firstRow(env, 'cabletv'), provider(env, '/api/v1/plans/cable?cable=' + cable.live)]);
    return parseList(row ? row.alltv_plan : null)
        .filter((p) => String(p.cable_name || '').toUpperCase().indexOf(cable.match) === 0)
        .map((p) => {
            const found = live.find((x) => String(x.plan_id) === String(p.plan_id));
            const cost = found ? positiveOrNull(found.plan_price) : null;
            const prices = tierPrices(p.price, cost);
            return { plan_id: String(p.plan_id), name: String(p.plan_name || ''), price: prices ? prices[tier] : null, customer: prices ? prices.customer : null, cost: cost };
        }).filter((p) => p.price !== null);
}

async function examItems(env, column, tier) {
    const [row, live] = await Promise.all([firstRow(env, 'exampins'), provider(env, '/api/v1/plans/exams')]);
    return parseList(row ? row[column] : null).map((p) => {
        const found = live.find((x) => String(x.exam_id) === String(p.exam_id));
        const cost = found ? positiveOrNull(found.amount) : null;
        const prices = tierPrices(p.price, cost);
        return {
            exam_id: String(p.exam_id),
            name: String((found && found.exam_name) || p.exam_name || ''),
            price: prices ? prices[tier] : null,
            customer: prices ? prices.customer : null,
            cost: cost,
            profile: p.mode === 'profile_code'
        };
    }).filter((p) => p.price !== null);
}

const PUBLIC_FIELDS = ['plan_id', 'exam_id', 'name', 'price', 'profile', 'days'];

const publicList = (list) => list.map((p) => {
    const copy = {};
    PUBLIC_FIELDS.forEach((field) => {
        if (p[field] !== undefined) copy[field] = p[field];
    });
    return copy;
});

export async function listPlans(env, of, tier) {
    let plans;
    if (of === 'electricity') {
        plans = (await provider(env, '/api/v1/plans/discos')).map((d) => ({ disco: String(d.plan_id), name: String(d.disco_name || '') }));
    } else {
        const groups = of === 'data' ? NETWORKS : of === 'tv' ? CABLES : EXAMS;
        plans = {};
        const data = of === 'data' ? await dataPlans(env, tier) : null;
        for (const name of Object.keys(groups)) {
            const load = of === 'data' ? (e, group) => data(group) : of === 'tv' ? tvPlans : examItems;
            plans[name] = publicList(await load(env, groups[name], tier));
        }
    }
    return answer(200, 'success', 'Plans loaded.', { plans: plans });
}

async function verifyJamb(env, profile) {
    const res = await fetch(PROVIDER + '/api/app/verify_jamb', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ profile_id: profile, token: env.BILAL_API_KEY }),
        signal: AbortSignal.timeout(15000)
    });
    const data = await res.json();
    return Boolean(data && data.status === 'success' && data.name);
}

const orders = {
    data: async (env, q, tier, plan) => {
        if (!plan) return fail('This plan is not available.', 404);
        const net = NETWORKS[q.network];
        let cost = await liveCost(env, plan.provider, plan.netKey, plan.planId, plan.serviceId);
        if (cost === null) cost = plan.cost;
        if (plan.price < cost) return fail(UNAVAILABLE, 503);
        return {
            total: plan.price,
            cost: cost,
            phone: q.phone,
            tx: { type: 'data purchase', title: net.name + ' ' + plan.name + ' to ' + q.phone, profit: round2(plan.customer - plan.price) },
            request: { netKey: plan.netKey, phone: q.phone, plan_id: plan.planId, service_id: plan.serviceId },
            success: () => ({ body: { message: plan.name + ' has been sent to ' + q.phone + '.' } })
        };
    },
    airtime: async (env, q) => {
        const net = NETWORKS[q.network];
        const rule = await pricingRule(env, 'airtime', q.network);
        if (!rule.enabled) return fail(UNAVAILABLE, 503);
        return {
            total: q.amount,
            cost: (outcome) => providerCost(outcome, q.amount),
            tx: { type: 'airtime purchase', title: net.name + ' airtime to ' + q.phone, face_amount: q.amount, fee: 0 },
            path: '/api/topup',
            payload: { network: net.id, phone: q.phone, amount: q.amount, plan_type: 'VTU' },
            success: () => ({ body: { message: 'Airtime of ' + q.amount + ' NGN sent to ' + q.phone + '.' } })
        };
    },
    tv: async (env, q, tier) => {
        const cable = CABLES[q.provider];
        const plan = (await tvPlans(env, cable, tier)).find((p) => p.plan_id === q.planId);
        if (!plan) return fail('This package is not available.', 404);
        const payload = { cable: cable.id, iuc: q.iuc, plan_id: Number(q.planId) };
        if (q.phone) payload.phone = q.phone;
        return {
            total: plan.price,
            cost: plan.cost,
            tx: { type: 'tv subscription', title: q.provider + ' ' + plan.name + ' for ' + q.iuc, profit: round2(plan.customer - plan.price) },
            path: '/api/cable',
            payload: payload,
            success: () => ({ body: { message: plan.name + ' has been renewed for ' + q.iuc + '.' } })
        };
    },
    exam: async (env, q, tier) => {
        const item = (await examItems(env, EXAMS[q.exam], tier)).find((p) => p.exam_id === q.examId);
        if (!item) return fail('This exam pin is not available.', 404);
        const quantity = item.profile ? 1 : q.quantity;
        const payload = { exam_id: Number(q.examId) };
        if (q.phone) payload.phone = q.phone;
        if (item.profile) {
            if (!/^\d{10}$/.test(q.profileCode)) return fail('Send a 10 digit profile_code.', 400);
            if (!(await verifyJamb(env, q.profileCode))) return fail('This profile code could not be verified.', 400);
            payload.profile_code = q.profileCode;
            payload.jamb_type = /MOCK/i.test(item.name) ? 'MOCK' : /DIRECT|\bDE\b/i.test(item.name) ? 'DE' : 'UTME';
        } else {
            payload.quantity = quantity;
        }
        return {
            total: round2(item.price * quantity),
            cost: round2(item.cost * quantity),
            tx: { type: 'exam pin', title: item.name + (quantity > 1 ? ' x' + quantity : ''), profit: round2((item.customer - item.price) * quantity) },
            path: '/api/exam',
            payload: payload,
            success: (outcome) => {
                const result = outcome.data || {};
                let pins = [];
                if (Array.isArray(result.pins)) pins = result.pins.map((p) => ({ pin: String((p && p.pin) || ''), serial: String((p && p.serial) || '') }));
                else if (result.pin) pins = [{ pin: String(result.pin), serial: '' }];
                return { extra: { pins: pins }, body: { message: item.name + ' purchased successfully.', pins: pins } };
            }
        };
    },
    electricity: async (env, q, tier) => {
        const disco = (await provider(env, '/api/v1/plans/discos')).find((d) => String(d.plan_id) === q.disco);
        if (!disco) return fail('This electricity company is not available.', 404);
        const rule = await pricingRule(env, 'electricity', q.disco);
        if (!rule.enabled) return fail(UNAVAILABLE, 503);
        const charge = round2(serviceCharge(rule, q.amount) * (tier === 'api' ? API_SHARE : RESELLER_SHARE));
        const payload = { disco: Number(q.disco), meter_type: q.meterType, meter: q.meter, amount: q.amount };
        if (q.phone) payload.phone = q.phone;
        return {
            total: round2(q.amount + charge),
            cost: (outcome) => providerCost(outcome, q.amount),
            tx: { type: 'electricity bill', title: String(disco.disco_name) + ' ' + q.meterType + ' ' + q.meter, face_amount: q.amount, fee: charge, profit: round2(serviceCharge(rule, q.amount) - charge) },
            path: '/api/bill',
            payload: payload,
            success: (outcome) => {
                const result = outcome.data || {};
                const token = result.token ? String(result.token) : '';
                const units = result.units ? String(result.units) : '';
                return { extra: token ? { token: token, units: units } : {}, body: { message: 'Electricity payment successful.', token: token, units: units } };
            }
        };
    }
};

async function normalise(response, reference) {
    const body = await response.json();
    const extra = Object.assign({}, body, { reference: reference });
    delete extra.success;
    delete extra.message;
    delete extra.pending;
    if (body.success) return answer(200, 'success', body.message, extra);
    if (body.pending) return answer(202, 'pending', body.message, extra);
    let code = response.status === 200 ? 422 : response.status;
    if (body.message === MSG.funds) code = 402;
    return answer(code, 'failed', body.message, extra);
}

export async function purchase(context, userId, q, tier, reference) {
    const env = context.env;
    let plan = null;
    if (q.action === 'data') {
        try {
            const load = await dataPlans(env, tier);
            plan = (await load(NETWORKS[q.network])).find((p) => p.plan_id === q.planId) || null;
        } catch (err) {
            console.error('orders plans', err && err.message);
            return failed(503, 'Plans are not available right now. Please try again.');
        }
    }

    const response = await processPurchase(context, {
        uuid: userId,
        reference: reference,
        service: q.action === 'tv' ? 'cable' : q.action,
        trusted: true,
        clientReference: tier === 'api' ? q.reference : '',
        provider: plan ? plan.provider : 'bilal',
        prepare: () => orders[q.action](env, q, tier, plan)
    });
    return await normalise(response, q.reference);
}
