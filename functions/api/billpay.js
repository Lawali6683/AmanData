import { MSG, fail, isUuid, readBody, pickRequestId, round2, serviceCharge, firstRow, parseList, positiveOrNull, processPurchase } from './walletcore.js';
import { PROVIDERS, extraFrom, parsePins, listGsubzPlans } from './providers.js';

const NETWORK_NAMES = { mtn: 'MTN', airtel: 'AIRTEL', glo: 'GLO', '9mobile': '9MOBILE' };

const CABLES = {
    DSTV: { column: 'DSTV', service: 'dstv', name: 'DSTV' },
    GOTV: { column: 'GOTV', service: 'gotv', name: 'GOTV' },
    STARTIMES: { column: 'STARTIME', service: 'startimes', name: 'STARTIMES' }
};

const EXAMS = {
    wec_data: { service: 'waec', name: 'WAEC' },
    neco_data: { service: 'neco', name: 'NECO' },
    nabteb_data: { service: 'nabteb', name: 'NABTEB' }
};

const DISCO_KEYWORDS = [
    ['ikeja', 'ikeja-electric'],
    ['eko', 'eko-electric'],
    ['abuja', 'abuja-electric'],
    ['kano', 'kano-electric'],
    ['enugu', 'enugu-electric'],
    ['port', 'portharcourt-electric'],
    ['harcourt', 'portharcourt-electric'],
    ['ibadan', 'ibadan-electric'],
    ['jos', 'jos-electric'],
    ['kaduna', 'kaduna-electric'],
    ['benin', 'benin-electric'],
    ['aba', 'aba-electric'],
    ['yola', 'yola-electric']
];

function discoService(name) {
    const text = String(name || '').toLowerCase();
    const hit = DISCO_KEYWORDS.find((k) => new RegExp('\\b' + k[0] + '\\b').test(text));
    return hit ? hit[1] : '';
}

async function catalogOf(request, type) {
    try {
        const url = new URL('/api/catalog?type=' + type, request.url);
        const res = await fetch(url.toString(), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
        const data = await res.json();
        return data && data.success ? data : null;
    } catch (err) {
        return null;
    }
}

function ruleOf(row) {
    return { mode: row && row.mode === 'fixed' ? 'fixed' : 'percent', value: row ? Number(row.value) || 0 : 0 };
}

function airtimeOrder(request, env, providerName, input) {
    return async () => {
        if (providerName === 'gsubz' && input.amount < 100) return fail('The minimum airtime on this plan is ₦100.', 400);
        const catalog = await catalogOf(request, 'airtime');
        if (!catalog) return fail(MSG.server, 500);
        const row = (Array.isArray(catalog.networks) ? catalog.networks : []).find((n) => String(n.item_id) === input.network);
        if (!row || row.enabled === false) return fail('Airtime is not available for this network now.', 400);
        const fee = serviceCharge(ruleOf(row), input.amount);
        const name = NETWORK_NAMES[input.network];
        return {
            total: round2(input.amount + fee),
            cost: null,
            phone: input.phone,
            tx: { type: 'airtime purchase', title: name + ' airtime to ' + input.phone },
            request: { kind: 'airtime', network: input.network, phone: input.phone, amount: input.amount },
            success: () => ({ body: { message: '₦' + input.amount + ' ' + name + ' airtime has been sent to ' + input.phone + '.' } })
        };
    };
}

function electricityOrder(request, env, input) {
    return async () => {
        const catalog = await catalogOf(request, 'electricity');
        if (!catalog) return fail(MSG.server, 500);
        const row = (Array.isArray(catalog.discos) ? catalog.discos : []).find((d) => String(d.plan_id) === input.disco);
        if (!row || row.enabled === false) return fail('This electricity company is not available now.', 400);
        const serviceId = discoService(row.disco_name);
        if (!serviceId) return fail('This electricity company is not available on this plan.', 400);
        const fee = serviceCharge(ruleOf(row), input.amount);
        return {
            total: round2(input.amount + fee),
            cost: null,
            phone: input.phone,
            tx: { type: 'electricity purchase', title: row.disco_name + ' ' + input.meterType + ' ' + input.meter },
            request: { kind: 'electricity', service_id: serviceId, meter: input.meter, meter_type: input.meterType, phone: input.phone || '08000000000', amount: input.amount },
            success: (outcome) => {
                const text = (outcome.data && outcome.data.api_response) || outcome.message;
                const extra = extraFrom('electricity', text, input.amount);
                return {
                    extra: extra,
                    body: { message: 'Electricity payment successful.', token: extra.token || '', units: '', amount: input.amount }
                };
            }
        };
    };
}

function cableOrder(env, input) {
    return async () => {
        const cable = CABLES[input.cable];
        const row = await firstRow(env, 'cable3');
        const plan = parseList(row ? row[cable.column] : null).find((p) => String(p.plan_id) === input.planId && p.hidden !== true);
        const price = plan ? round2(Number(plan.price)) : 0;
        if (!plan || !(price > 0)) return fail('This package is no longer available.', 400);

        let cost = null;
        try {
            const list = await listGsubzPlans(env, cable.service);
            const found = list.find((p) => String(p.value) === input.planId);
            cost = found ? positiveOrNull(found.api_price !== undefined ? found.api_price : found.price) : null;
        } catch (err) {
            cost = null;
        }
        if (cost === null) {
            try {
                const raw = await firstRow(env, 'aipcable3');
                const saved = parseList(raw ? raw[cable.column] : null).find((p) => String(p.plan_id) === input.planId);
                cost = saved ? positiveOrNull(saved.amount) : null;
            } catch (err) {
                cost = null;
            }
        }
        if (cost !== null && price < cost) return fail('This package is temporarily unavailable. Please try again later.', 400);

        return {
            total: price,
            cost: cost,
            phone: input.phone,
            tx: { type: 'tv subscription', title: cable.name + ' ' + plan.plan_name + ' for ' + input.iuc },
            request: { kind: 'cable', service_id: cable.service, variation_code: input.planId, iuc: input.iuc, phone: input.phone || '08000000000' },
            failed: 'The renewal could not be completed. You have not been charged.',
            success: () => ({ body: { message: plan.plan_name + ' has been renewed for ' + input.iuc + '.' } })
        };
    };
}

function examOrder(env, input) {
    return async () => {
        const exam = EXAMS[input.examKey];
        const row = await firstRow(env, 'exam3');
        const item = parseList(row ? row[input.examKey] : null).find((x) => String(x.exam_id) === input.examId && x.hidden !== true);
        const price = item ? round2(Number(item.price)) : 0;
        if (!item || !(price > 0)) return fail('This exam pin is no longer available.', 400);

        let cost = null;
        try {
            const list = await listGsubzPlans(env, exam.service);
            const found = list.find((p) => String(p.value) === input.examId);
            cost = found ? positiveOrNull(found.api_price !== undefined ? found.api_price : found.price) : null;
        } catch (err) {
            cost = null;
        }
        if (cost === null) {
            try {
                const raw = await firstRow(env, 'aipexam3');
                const saved = parseList(raw ? raw[input.examKey] : null).find((x) => String(x.exam_id) === input.examId);
                cost = saved ? positiveOrNull(saved.amount) : null;
            } catch (err) {
                cost = null;
            }
        }
        if (cost !== null && price < cost) return fail('This exam pin is temporarily unavailable. Please try again later.', 400);

        const name = String(item.exam_name || exam.name);
        return {
            total: price,
            cost: cost,
            phone: input.phone,
            tx: { type: 'exam pin', title: name },
            request: { kind: 'exam', service_id: exam.service, plan: input.examId, phone: input.phone || '08000000000' },
            success: (outcome) => {
                const text = (outcome.data && outcome.data.api_response) || outcome.message;
                let pins = parsePins(text);
                if (!pins.length) pins = [{ pin: String(text || ''), serial: '' }];
                return { extra: { pins: pins }, body: { message: name + ' pin was purchased successfully.', pins: pins } };
            }
        };
    };
}

export async function onRequestPost(context) {
    const { request, env } = context;

    const body = await readBody(request);
    if (!body) return fail(MSG.invalid, 400);

    const providerName = String(body.provider || '');
    const service = String(body.service || '');
    const provider = PROVIDERS[providerName];
    if (!provider || providerName === 'bilal' || provider.supports.indexOf(service) === -1) {
        return fail('This service is not available on this plan.', 400);
    }

    const uuid = String(body.uuid || '');
    const pin = String(body.pin || '');
    if (!isUuid(uuid) || !/^\d{4}$/.test(pin)) return fail(MSG.details, 400);

    const phone = String(body.phone || '').trim();
    const amount = Number(body.amount);
    const requestId = pickRequestId(body.request_id);

    if (service === 'airtime') {
        const network = String(body.network || '');
        if (!NETWORK_NAMES[network] || !/^(0\d{10}|234\d{10})$/.test(phone) || !Number.isInteger(amount) || amount < 50 || amount > 50000) {
            return fail(MSG.details, 400);
        }
        const input = { network: network, phone: phone, amount: amount };
        return processPurchase(context, {
            uuid: uuid,
            pin: pin,
            reference: 'Airtime_' + requestId,
            service: 'airtime',
            provider: providerName,
            prepare: airtimeOrder(request, env, providerName, input)
        });
    }

    if (service === 'electricity') {
        const meter = String(body.meter || '');
        const meterType = String(body.meter_type || '');
        const disco = String(body.disco || '');
        if (!disco || !/^\d{6,20}$/.test(meter) || (meterType !== 'prepaid' && meterType !== 'postpaid')) return fail(MSG.details, 400);
        if (phone !== '' && !/^(0\d{10}|234\d{10})$/.test(phone)) return fail(MSG.details, 400);
        if (!Number.isInteger(amount) || amount < 500 || amount > 500000) return fail(MSG.details, 400);
        const input = { disco: disco, meter: meter, meterType: meterType, phone: phone, amount: amount };
        return processPurchase(context, {
            uuid: uuid,
            pin: pin,
            reference: 'Elec_' + requestId,
            service: 'electricity',
            provider: providerName,
            prepare: electricityOrder(request, env, input)
        });
    }

    if (service === 'exam') {
        const examKey = String(body.exam_key || '');
        const examId = String(body.exam_id || '');
        if (!EXAMS[examKey] || !/^[A-Za-z0-9_-]{1,40}$/.test(examId) || (phone && !/^(0\d{10}|234\d{10})$/.test(phone))) {
            return fail(MSG.details, 400);
        }
        const input = { examKey: examKey, examId: examId, phone: phone };
        return processPurchase(context, {
            uuid: uuid,
            pin: pin,
            reference: 'Exam_' + requestId,
            service: 'exam',
            provider: providerName,
            prepare: examOrder(env, input)
        });
    }

    if (service === 'cable') {
        const cable = String(body.cable || '');
        const iuc = String(body.iuc || '').trim();
        const planId = String(body.plan_id || '');
        if (!CABLES[cable] || !/^\d{10,11}$/.test(iuc) || !/^[A-Za-z0-9_.-]{1,60}$/.test(planId) || (phone && !/^(0\d{10}|234\d{10})$/.test(phone))) {
            return fail(MSG.details, 400);
        }
        const input = { cable: cable, iuc: iuc, planId: planId, phone: phone };
        return processPurchase(context, {
            uuid: uuid,
            pin: pin,
            reference: 'Cable_' + requestId,
            service: 'cable',
            provider: providerName,
            prepare: cableOrder(env, input)
        });
    }

    return fail(MSG.invalid, 400);
}

