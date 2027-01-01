import { rest, round2, toNumber } from './walletcore.js';
import { answer, failed, authFetch } from './apicore.js';

const PAGE = 1000;

async function all(env, query) {
    const out = [];
    for (let offset = 0; offset < PAGE * 50; offset += PAGE) {
        const res = await rest(env, query + '&limit=' + PAGE + '&offset=' + offset);
        if (!res.ok || !Array.isArray(res.data)) throw new Error(query.split('?')[0] + ' ' + res.status);
        out.push(...res.data);
        if (res.data.length < PAGE) break;
    }
    return out;
}

const sum = (list, field) => round2(list.reduce((total, row) => total + toNumber(row[field]), 0));
const lagosDay = (time) => new Date(time + 60 * 60 * 1000).toISOString().slice(0, 10);
const isSale = (t) => t && /^(RS|API)_/.test(String(t.reference || '')) && t.status === 'success';
const shape = (t) => ({ title: String(t.title || t.type || ''), type: String(t.type || ''), amount: toNumber(t.amount), profit: toNumber(t.profit), created_at: t.created_at });

async function load(env, userId) {
    const [profile, sales, deposits, withdrawals, referrals] = await Promise.all([
        rest(env, 'user_profiles?id=eq.' + userId + '&select=transactions:user_data->transactions'),
        all(env, 'vend_log?user_id=eq.' + userId + '&status=eq.success&or=(reference.like.RS_*,reference.like.API_*)&select=reference&order=reference.asc'),
        all(env, 'paystack_credits?user_id=eq.' + userId + '&select=gross_amount&order=reference.asc'),
        all(env, 'withdrawals?user_id=eq.' + userId + '&status=eq.completed&select=amount&order=reference.asc'),
        all(env, 'profit_share_ledger?referrer_id=eq.' + userId + '&select=referral_amount&order=reference.asc')
    ]);
    if (!profile.ok || !profile.data[0]) throw new Error('profile ' + profile.status);
    const list = Array.isArray(profile.data[0].transactions) ? profile.data[0].transactions : [];
    const mine = list.filter(isSale);
    const now = Date.now();
    const days = ['Today', 'Yesterday', 'Day before yesterday'].map((name, i) => {
        const date = lagosDay(now - i * 24 * 60 * 60 * 1000);
        const items = mine.filter((t) => Date.parse(t.created_at) && lagosDay(Date.parse(t.created_at)) === date);
        return { name: name, date: date, count: items.length, profit: sum(items, 'profit'), items: items.slice(0, 100).map(shape) };
    });
    return {
        sales: sales.length,
        profit: sum(mine, 'profit'),
        deposits: sum(deposits, 'gross_amount'),
        withdrawals: sum(withdrawals, 'amount'),
        referral: sum(referrals, 'referral_amount'),
        days: days,
        data: mine.filter((t) => t.type === 'data purchase').slice(0, 500).map(shape)
    };
}

export async function onRequestPost({ request, env }) {
    if (!env.SUPABASE_SERVICE_ROLE_KEY) return failed(500, 'Server is not configured.');
    try {
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
        const user = token ? await authFetch(env, 'user', token) : null;
        if (!user) return failed(401, 'Please login again.');
        if (!user.app_metadata || !user.app_metadata.portal) return failed(403, 'Please register on the API portal first.');
        return answer(200, 'success', 'Loaded.', await load(env, user.id));
    } catch (err) {
        console.error('portalhistory', err && err.message);
        return failed(500, 'Could not load your history.');
    }
}
