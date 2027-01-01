import { rest, toNumber, completeSuccess, completeFailure } from './walletcore.js';
import { PROVIDERS } from './providers.js';
import { answer, failed, hmac, keyOwner, readRequest } from './apicore.js';
import { listPlans, purchase } from './orders.js';

const SETTLE_AFTER = 90000;

async function account(env, userId) {
    const res = await rest(env, 'user_profiles?id=eq.' + userId + '&select=balance:user_data->>user_balance,transactions:user_data->transactions');
    return res.ok && res.data[0] ? res.data[0] : null;
}

const find = (data, reference) => (data.transactions || []).find((t) => t && t.reference === reference);

async function recheck(context, reference) {
    const env = context.env;
    const res = await rest(env, 'vend_log?reference=eq.' + reference + '&status=eq.pending&select=provider,provider_ref');
    const row = res.ok && Array.isArray(res.data) ? res.data[0] : null;
    const provider = row ? PROVIDERS[row.provider] : null;
    if (!provider || !provider.canLookup || !provider.ready(env)) return false;
    const found = await provider.status(env, row.provider_ref || reference);
    if (found.state === 'success') return (await completeSuccess(context, reference, { cost: found.cost, message: found.message }, 'pending')).done;
    if (found.state === 'failed') return (await completeFailure(env, reference, found.message, 'pending')).done;
    return false;
}

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.BILAL_API_KEY || !env.PIN_SECRET) return failed(500, 'Server is not configured.');
    try {
        const owner = await keyOwner(env, request, 'live');
        if (!owner) return failed(401, 'Invalid API key.');
        if (owner.portal.account_type !== 'api') return failed(403, 'API access is not active on this account.');

        const q = await readRequest(request);
        if (q.error) return failed(400, q.error);
        if (q.action === 'plans') return await listPlans(env, q.of, 'api');

        const reference = q.reference ? 'API_' + (await hmac(env, 'ref:' + owner.id + ':' + q.reference)).slice(0, 32) : '';
        if (q.action === 'balance' || q.action === 'status') {
            let data = await account(env, owner.id);
            if (!data) return failed(503, 'Please try again.');
            if (q.action === 'balance') return answer(200, 'success', 'Balance loaded.', { balance: toNumber(data.balance) });
            let tx = find(data, reference);
            if (!tx) return failed(404, 'No transaction with this reference.');
            if (tx.status === 'pending' && Date.now() - Date.parse(tx.created_at) > SETTLE_AFTER && (await recheck(context, reference))) {
                data = (await account(env, owner.id)) || data;
                tx = find(data, reference) || tx;
            }
            const status = tx.status === 'success' ? 'success' : tx.status === 'pending' ? 'pending' : 'failed';
            const extra = { reference: q.reference, amount: tx.amount };
            if (status === 'success') {
                ['pins', 'token', 'units'].forEach((field) => {
                    if (tx[field]) extra[field] = tx[field];
                });
            }
            return answer(200, status, 'Transaction is ' + status + '.', extra);
        }

        return await purchase(context, owner.id, q, 'api', reference);
    } catch (err) {
        console.error('v3', err && err.message);
        return answer(500, 'pending', 'Unknown result. Check status with your reference before trying again.');
    }
}
