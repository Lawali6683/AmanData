import { rest, rpc, readBody, round2, toNumber } from './walletcore.js';
import { answer, failed, hmac, authFetch } from './apicore.js';

const PAYSTACK = 'https://api.paystack.co';
const FEE_RATE = 0.01;
const OPEN = ['pending', 'processing'];
const VERIFY_LIMIT = 10;
let banksCache = null;
let banksExpire = 0;

async function paystack(env, path) {
    const res = await fetch(PAYSTACK + path, {
        headers: { Authorization: 'Bearer ' + env.PAYSTACK_API_KEY },
        signal: AbortSignal.timeout(10000)
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data: data };
}

async function banks(env) {
    if (banksCache && Date.now() < banksExpire) return banksCache;
    const found = new Map();
    let cursor = '';
    for (let page = 0; page < 10; page++) {
        const res = await paystack(env, '/bank?country=nigeria&use_cursor=true&perPage=100' + (cursor ? '&next=' + encodeURIComponent(cursor) : ''));
        if (res.status !== 200 || !res.data || !Array.isArray(res.data.data)) throw new Error('banks ' + res.status);
        res.data.data.forEach((b) => {
            if (b && b.code && b.name && b.active !== false && b.is_deleted !== true && (!b.currency || b.currency === 'NGN')) found.set(String(b.code), String(b.name));
        });
        cursor = res.data.meta && res.data.meta.next ? String(res.data.meta.next) : '';
        if (!cursor) break;
    }
    banksCache = Array.from(found, (b) => ({ code: b[0], name: b[1] })).sort((a, b) => a.name.localeCompare(b.name));
    banksExpire = Date.now() + 6 * 60 * 60 * 1000;
    return banksCache;
}

async function resolve(env, userId, bankCode, number) {
    if (!/^\d{10}$/.test(number)) return { error: failed(400, 'Enter a 10 digit account number.') };
    const bank = (await banks(env)).find((b) => b.code === bankCode);
    if (!bank) return { error: failed(400, 'Choose your bank.') };
    if (env.LOCK_KV) {
        const key = 'verify-account:' + userId;
        const used = parseInt((await env.LOCK_KV.get(key)) || '0', 10) || 0;
        if (used >= VERIFY_LIMIT) return { error: failed(429, 'Too many account checks. Try again in 10 minutes.') };
        await env.LOCK_KV.put(key, String(used + 1), { expirationTtl: 600 });
    }
    const res = await paystack(env, '/bank/resolve?account_number=' + number + '&bank_code=' + encodeURIComponent(bankCode));
    const name = res.data && res.data.status === true && res.data.data ? String(res.data.data.account_name || '') : '';
    if (!name) return { error: failed(res.status >= 500 || res.status === 429 ? 503 : 400, 'This account could not be verified.') };
    return { bank: bank.name, name: name };
}

async function rows(env, userId) {
    const res = await rest(env, 'withdrawals?user_id=eq.' + userId + '&order=created_at.desc&limit=30&select=reference,amount,fee,net_amount,bank_name,account_number,status,created_at');
    if (!res.ok || !Array.isArray(res.data)) throw new Error('withdrawals ' + res.status);
    return res.data;
}

async function profile(env, userId) {
    const res = await rest(env, 'user_profiles?id=eq.' + userId + '&select=balance:user_data->>user_balance,full_name:user_data->>full_name');
    if (!res.ok || !Array.isArray(res.data) || !res.data[0]) throw new Error('profile ' + res.status);
    return res.data[0];
}

async function request(env, user, body) {
    const amount = round2(Number(body.amount));
    if (!(amount > 0)) return failed(400, 'Enter a valid amount.');
    const pin = String(body.pin || '');
    if (!/^\d{6}$/.test(pin)) return failed(400, 'Enter your 6 digit PIN.');
    const check = await rpc(env, 'portal_check_pin', { p_user: user.id, p_hash: await hmac(env, user.id + ':' + pin) });
    if (!check.ok) return failed(503, 'Service is busy. Please try again.');
    if (check.data === 'locked') return failed(429, 'Too many wrong PIN attempts. Try again in 10 minutes.');
    if (check.data !== 'ok') return failed(403, 'Incorrect PIN.');

    const owner = await profile(env, user.id);
    if (toNumber(owner.balance) < amount) return failed(402, 'Your wallet balance is not enough.');
    if ((await rows(env, user.id)).some((w) => OPEN.includes(w.status))) return failed(409, 'You already have a pending withdrawal.');

    const bankCode = String(body.bank_code || '');
    const number = String(body.account_number || '');
    const account = await resolve(env, user.id, bankCode, number);
    if (account.error) return account.error;
    const fee = round2(amount * FEE_RATE);
    const net = round2(amount - fee);
    if (!(net > 0)) return failed(400, 'Enter a valid amount.');

    const saved = await rest(env, 'withdrawals', {
        method: 'POST',
        prefer: 'return=minimal',
        body: JSON.stringify({
            reference: 'WD-' + Date.now() + '-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
            user_id: user.id,
            full_name: String(owner.full_name || user.app_metadata.portal.full_name || '').slice(0, 120),
            email: String(user.email || '').slice(0, 160),
            amount: amount,
            fee: fee,
            net_amount: net,
            bank_name: account.bank.slice(0, 80),
            bank_code: bankCode.slice(0, 12),
            account_number: number,
            account_name: account.name.slice(0, 160),
            status: 'pending'
        })
    });
    if (saved.status === 409) return failed(409, 'You already have a pending withdrawal.');
    if (!saved.ok) return failed(503, 'Your request could not be saved. Please try again.');
    return answer(200, 'success', 'Withdrawal request submitted.');
}

export async function onRequestPost(context) {
    const { env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PIN_SECRET || !env.PAYSTACK_API_KEY) return failed(500, 'Server is not configured.');
    try {
        const token = (context.request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const user = token ? await authFetch(env, 'user', token) : null;
        if (!user) return failed(401, 'Please login again.');
        if (!user.app_metadata || !user.app_metadata.portal) return failed(403, 'Please register on the API portal first.');
        const body = await readBody(context.request);
        if (!body) return failed(400, 'Invalid request.');

        if (body.action === 'overview') {
            const [owner, history] = await Promise.all([profile(env, user.id), rows(env, user.id)]);
            return answer(200, 'success', 'Loaded.', { balance: toNumber(owner.balance), pending: history.some((w) => OPEN.includes(w.status)), history: history });
        }
        if (body.action === 'banks') return answer(200, 'success', 'Loaded.', { banks: await banks(env) });
        if (body.action === 'verify') {
            const account = await resolve(env, user.id, String(body.bank_code || ''), String(body.account_number || ''));
            return account.error || answer(200, 'success', 'Account verified.', { account_name: account.name });
        }
        if (body.action === 'request') return await request(env, user, body);
        return failed(400, 'Unknown action.');
    } catch (err) {
        console.error('portalwithdraw', err && err.message);
        return failed(500, 'Something went wrong. Check your history before trying again.');
    }
}
