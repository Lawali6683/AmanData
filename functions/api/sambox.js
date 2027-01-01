import { answer, failed, keyOwner, readRequest } from './apicore.js';

const SIMULATE = {
    '08000000001': [402, 'failed', 'Your wallet balance is not enough. Please fund your wallet.'],
    '08000000002': [422, 'failed', 'The purchase could not be completed. You have not been charged.'],
    '08000000003': [202, 'pending', 'Your request is being processed. Please check your history before trying again.']
};

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PIN_SECRET) return failed(500, 'Server is not configured.');
    try {
        if (!(await keyOwner(env, request, 'test'))) return failed(401, 'Invalid API key.');
        const q = await readRequest(request);
        if (q.error) return failed(400, q.error);
        const extra = { sandbox: true };
        if (q.action === 'balance') return answer(200, 'success', 'Balance loaded.', Object.assign(extra, { balance: 100000 }));
        if (q.action === 'plans') {
            const plans = {
                data: { mtn: [{ plan_id: '1', name: 'TEST 1GB', price: 215 }] },
                tv: { DSTV: [{ plan_id: '1', name: 'TEST Package', price: 3000 }] },
                exam: { waec: [{ exam_id: '1', name: 'TEST PIN', price: 3000, profile: false }] },
                electricity: [{ disco: '1', name: 'TEST DISCO' }]
            };
            return answer(200, 'success', 'Plans loaded.', Object.assign(extra, { plans: plans[q.of] }));
        }
        extra.reference = q.reference;
        const forced = SIMULATE[q.phone];
        if (forced) return answer(forced[0], forced[1], forced[2], extra);
        if (q.action === 'exam') extra.pins = [{ pin: '0000-TEST-0000', serial: 'TEST0001' }];
        if (q.action === 'electricity') Object.assign(extra, { token: '0000-0000-0000-0000-0000', units: '0' });
        return answer(200, 'success', 'Test transaction successful. No money was used.', extra);
    } catch (err) {
        console.error('sambox', err && err.message);
        return failed(500, 'Something went wrong. Please try again.');
    }
}
