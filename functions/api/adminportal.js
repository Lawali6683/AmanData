import { rest, rpc, readBody, round2, toNumber, isUuid } from './walletcore.js';
import { answer, failed, authFetch } from './apicore.js';

const ROOT = 'https://pzyxknmysydjbszumptt.supabase.co';
const SALT = 'amandata.admin.v1:';
const ALLOWED = [
    '05de40b3f479234c3634b8816708ec0fcf9415cc78912e3982134879ec663df6',
    '2c7155195ede75f2540ed2068c0292329f178918a406d3d67eebba64052480e5',
    '30eb92690d4adc566024cc4907708d84747696efffde3ac12f3a45cc5a748624',
    'bdac7f63e2697a92ff989ccd0a21707431a2510d924dae88da7e3cbcaf80cc10'
];
const PAGE = 1000;
const TYPES = ['new', 'reseller', 'api'];
const OPEN = 'status=in.(pending,processing)';
const WITHDRAWAL_FIELDS = 'id,reference,user_id,full_name,email,amount,fee,net_amount,bank_name,account_number,account_name,status,created_at,completed_at';

async function fingerprint(email) {
    const bytes = new TextEncoder().encode(SALT + String(email || '').trim().toLowerCase());
    const buffer = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

const isAdminEmail = async (email) => ALLOWED.includes(await fingerprint(email));

async function admin(env, request) {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const root = String(env.AUTH_SUPABASE_URL || ROOT).replace(/\/+$/, '');
    const res = await fetch(root + '/auth/v1/user', {
        headers: { apikey: env.AUTH_SUPABASE_KEY || env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return null;
    const user = await res.json();
    if (!user || !user.id || !user.email) return null;
    return (await isAdminEmail(user.email)) ? user : null;
}

async function authAdmin(env, path, method, body) {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const res = await fetch(ROOT + '/auth/v1/admin/' + path, {
        method: method,
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000)
    });
    return { ok: res.ok, status: res.status };
}

async function all(env, query) {
    const out = [];
    for (let offset = 0; offset < PAGE * 100; offset += PAGE) {
        const res = await rest(env, query + '&limit=' + PAGE + '&offset=' + offset);
        if (!res.ok || !Array.isArray(res.data)) throw new Error(query.split('?')[0] + ' ' + res.status);
        out.push(...res.data);
        if (res.data.length < PAGE) break;
    }
    return out;
}

async function members(env) {
    const out = [];
    for (let page = 1; page <= 100; page++) {
        const data = await authFetch(env, 'admin/users?page=' + page + '&per_page=' + PAGE);
        if (!data || !Array.isArray(data.users)) throw new Error('users');
        out.push(...data.users.filter((u) => u.app_metadata && u.app_metadata.portal));
        if (data.users.length < PAGE) break;
    }
    return out;
}

async function member(env, id) {
    if (!isUuid(id)) return null;
    const user = await authFetch(env, 'admin/users/' + id);
    return user && user.app_metadata && user.app_metadata.portal ? user : null;
}

async function profiles(env, ids) {
    const map = new Map();
    for (let i = 0; i < ids.length; i += 100) {
        const res = await rest(env, 'user_profiles?id=in.(' + ids.slice(i, i + 100).join(',') + ')&select=id,balance:user_data->>user_balance,code:user_data->>referral_code');
        if (!res.ok || !Array.isArray(res.data)) throw new Error('profiles ' + res.status);
        res.data.forEach((row) => map.set(row.id, row));
    }
    return map;
}

function count(list, field) {
    const map = new Map();
    list.forEach((row) => {
        const key = String(row[field] || '').toUpperCase();
        if (key) map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
}

async function overview(env) {
    const users = await members(env);
    const [profile, referred, sales] = await Promise.all([
        profiles(env, users.map((u) => u.id)),
        all(env, 'user_profiles?select=by:user_data->>referred_by&user_data->>referred_by=not.is.null&order=id.asc'),
        all(env, 'vend_log?status=eq.success&or=(reference.like.RS_*,reference.like.API_*)&select=user_id&order=reference.asc')
    ]);
    const referrals = count(referred, 'by');
    const sold = count(sales, 'user_id');
    const list = users.map((u) => {
        const portal = u.app_metadata.portal;
        const row = profile.get(u.id) || {};
        const code = String(row.code || portal.referral_code || '').toUpperCase();
        return {
            id: u.id,
            email: u.email || '',
            full_name: portal.full_name || '',
            business_name: portal.business_name || '',
            phone: portal.phone || '',
            account_type: portal.account_type || 'new',
            joined_at: portal.joined_at || u.created_at,
            balance: toNumber(row.balance),
            referrals: referrals.get(code) || 0,
            sales: sold.get(u.id.toUpperCase()) || 0
        };
    });
    list.sort((a, b) => Date.parse(b.joined_at) - Date.parse(a.joined_at));
    return answer(200, 'success', 'Loaded.', { users: list });
}

async function view(env, id) {
    const user = await member(env, id);
    if (!user) return failed(404, 'User not found.');
    const [profile, withdrawals] = await Promise.all([
        rest(env, 'user_profiles?id=eq.' + user.id + '&select=user_data'),
        rest(env, 'withdrawals?user_id=eq.' + user.id + '&order=created_at.desc&limit=10&select=' + WITHDRAWAL_FIELDS)
    ]);
    if (!profile.ok || !Array.isArray(profile.data)) throw new Error('profile ' + profile.status);
    const data = profile.data[0] ? profile.data[0].user_data || {} : {};
    const portal = user.app_metadata.portal;
    const history = Array.isArray(data.transactions) ? data.transactions.slice() : [];
    history.sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
    return answer(200, 'success', 'Loaded.', {
        user: {
            id: user.id,
            email: user.email || '',
            full_name: portal.full_name || '',
            business_name: portal.business_name || '',
            phone: portal.phone || '',
            gender: portal.gender || '',
            account_type: portal.account_type || 'new',
            joined_at: portal.joined_at || user.created_at,
            last_login: user.last_sign_in_at || null,
            referral_code: data.referral_code || portal.referral_code || '',
            referred_by: data.referred_by || '',
            balance: toNumber(data.user_balance),
            accounts: Array.isArray(data.virtual_accounts) ? data.virtual_accounts : [],
            key_mode: portal.key_mode || '',
            pin_locked: Date.parse(portal.pin_locked_until) > Date.now()
        },
        transactions: history.slice(0, 20),
        withdrawals: withdrawals.ok && Array.isArray(withdrawals.data) ? withdrawals.data : []
    });
}

async function edit(env, body) {
    const user = await member(env, body.id);
    if (!user) return failed(404, 'User not found.');
    const name = String(body.full_name || '').trim().replace(/\s+/g, ' ');
    const business = String(body.business_name || '').trim().replace(/\s+/g, ' ');
    const phone = String(body.phone || '').trim();
    const gender = String(body.gender || '');
    const type = String(body.account_type || '');
    if (!/^[\p{L} .'-]{3,60}$/u.test(name)) return failed(400, 'Enter a correct full name.');
    if (!/^[\p{L}\p{N} .&'-]{2,60}$/u.test(business)) return failed(400, 'Enter a correct business name.');
    if (!/^0\d{10}$/.test(phone)) return failed(400, 'Enter an 11 digit phone number.');
    if (gender !== 'male' && gender !== 'female') return failed(400, 'Select the gender.');
    if (!TYPES.includes(type)) return failed(400, 'Choose an account type.');
    const portal = Object.assign({}, user.app_metadata.portal, { full_name: name, business_name: business, phone: phone, gender: gender, account_type: type });
    if (body.unlock_pin === true) {
        delete portal.pin_fails;
        delete portal.pin_locked_until;
    }
    const saved = await authAdmin(env, 'users/' + user.id, 'PUT', { app_metadata: { portal: portal } });
    if (!saved.ok) return failed(503, 'Could not save. Please try again.');
    const synced = await rpc(env, 'portal_edit_profile', { p_user: user.id, p_name: name, p_phone: phone });
    return answer(200, 'success', synced.ok ? 'Saved.' : 'Saved on the portal. The main app name was not changed: run the new SQL.');
}

async function remove(env, body) {
    const user = await member(env, body.id);
    if (!user) return failed(404, 'User not found.');
    if (await isAdminEmail(user.email)) return failed(403, 'An admin account cannot be removed.');
    if (body.mode !== 'portal' && body.mode !== 'full') return failed(400, 'Choose what to remove.');
    if (String(body.confirm_email || '').trim().toLowerCase() !== String(user.email).toLowerCase()) return failed(400, 'The email you typed does not match.');

    const open = await rest(env, 'withdrawals?user_id=eq.' + user.id + '&' + OPEN + '&select=id&limit=1');
    if (!open.ok || !Array.isArray(open.data)) return failed(503, 'Please try again.');
    if (open.data.length) return failed(409, 'This user has a pending withdrawal. Confirm or cancel it first.');

    if (body.mode === 'portal') {
        const saved = await authAdmin(env, 'users/' + user.id, 'PUT', { app_metadata: { portal: null } });
        return saved.ok ? answer(200, 'success', 'Removed from the API portal. The customer account is still there.') : failed(503, 'Could not remove. Please try again.');
    }

    const gone = await authAdmin(env, 'users/' + user.id, 'DELETE');
    if (!gone.ok) return failed(503, 'Could not delete this account. Nothing was removed.');
    const cleared = await rest(env, 'user_profiles?id=eq.' + user.id, { method: 'DELETE' });
    if (!cleared.ok) return failed(503, 'Login was deleted but the profile row remains. Delete it in Supabase: ' + user.id);
    return answer(200, 'success', 'Account deleted. They can register again.');
}

async function withdrawals(env) {
    const users = await members(env);
    const map = new Map(users.map((u) => [u.id, u.app_metadata.portal]));
    const ids = users.map((u) => u.id);
    const open = [];
    const done = [];
    for (let i = 0; i < ids.length; i += 100) {
        const filter = 'withdrawals?user_id=in.(' + ids.slice(i, i + 100).join(',') + ')&select=' + WITHDRAWAL_FIELDS;
        const [a, b] = await Promise.all([
            all(env, filter + '&' + OPEN + '&order=created_at.asc'),
            rest(env, filter + '&status=in.(completed,cancelled)&order=created_at.desc&limit=30')
        ]);
        if (!b.ok || !Array.isArray(b.data)) throw new Error('withdrawals ' + b.status);
        open.push(...a);
        done.push(...b.data);
    }
    const profile = await profiles(env, Array.from(new Set(open.map((w) => w.user_id))));
    const shape = (w) => {
        const portal = map.get(w.user_id) || {};
        return Object.assign({}, w, {
            account_type: portal.account_type || '',
            business_name: portal.business_name || '',
            phone: portal.phone || '',
            balance: profile.has(w.user_id) ? toNumber(profile.get(w.user_id).balance) : null
        });
    };
    const time = (w) => Date.parse(w.created_at) || 0;
    return answer(200, 'success', 'Loaded.', {
        pending: open.sort((a, b) => time(a) - time(b)).map(shape),
        history: done.sort((a, b) => time(b) - time(a)).slice(0, 30).map(shape)
    });
}

async function openWithdrawal(env, id) {
    const key = String(id || '');
    if (!/^[A-Za-z0-9-]{1,64}$/.test(key)) return null;
    const res = await rest(env, 'withdrawals?id=eq.' + key + '&select=id,user_id');
    if (!res.ok || !Array.isArray(res.data) || !res.data[0]) return null;
    return (await member(env, res.data[0].user_id)) ? res.data[0] : null;
}

async function claim(env, id, status) {
    const res = await rest(env, 'withdrawals?id=eq.' + id + '&status=eq.pending', { method: 'PATCH', prefer: 'return=representation', body: JSON.stringify({ status: status }) });
    return res.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
}

async function confirmWithdrawal(env, body, adminId) {
    const found = await openWithdrawal(env, body.id);
    if (!found) return failed(404, 'Withdrawal not found.');
    const row = await claim(env, found.id, 'processing');
    if (!row) return failed(409, 'This request is no longer pending.');
    const release = () => rest(env, 'withdrawals?id=eq.' + found.id + '&status=eq.processing', { method: 'PATCH', body: JSON.stringify({ status: 'pending' }) });

    const amount = round2(toNumber(row.amount));
    const debit = await rpc(env, 'wallet_debit', {
        p_user: row.user_id,
        p_amount: amount,
        p_tx: {
            type: 'withdrawal',
            direction: 'out',
            title: 'Withdrawal to ' + (row.bank_name || 'bank'),
            amount: amount,
            status: 'success',
            reference: row.reference,
            created_at: new Date().toISOString()
        }
    });

    let balance = null;
    if (debit.ok) {
        balance = round2(Number(debit.data)).toFixed(2);
    } else {
        const message = String((debit.data && debit.data.message) || '');
        if (/DUPLICATE_REQUEST/.test(message)) {
            const owner = await profiles(env, [row.user_id]);
            if (owner.has(row.user_id)) balance = round2(toNumber(owner.get(row.user_id).balance)).toFixed(2);
        }
        if (balance === null) {
            await release();
            if (/INSUFFICIENT_FUNDS/.test(message)) return failed(402, 'The wallet balance is lower than the withdrawal. Do not pay.');
            console.error('adminportal debit', row.reference, debit.status, message.slice(0, 200));
            return failed(503, 'Could not debit the wallet. Please try again.');
        }
    }

    for (let attempt = 0; attempt < 3; attempt++) {
        const saved = await rest(env, 'withdrawals?id=eq.' + found.id, {
            method: 'PATCH',
            prefer: 'return=representation',
            body: JSON.stringify({ status: 'completed', completed_at: new Date().toISOString(), completed_by: adminId, balance_after: balance })
        });
        if (saved.ok && Array.isArray(saved.data) && saved.data[0]) return answer(200, 'success', 'Payment confirmed and wallet debited.');
    }
    return failed(500, 'Wallet was debited but the status was not saved. Reference: ' + row.reference);
}

async function cancelWithdrawal(env, body) {
    const found = await openWithdrawal(env, body.id);
    if (!found) return failed(404, 'Withdrawal not found.');
    return (await claim(env, found.id, 'cancelled')) ? answer(200, 'success', 'Request cancelled. No money was taken.') : failed(409, 'This request is no longer pending.');
}

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY) return failed(500, 'Server is not configured.');
    try {
        const me = await admin(env, request);
        if (!me) return failed(401, 'Admin sign in required.');
        const body = await readBody(request);
        if (!body) return failed(400, 'Invalid request.');
        if (body.action === 'overview') return await overview(env);
        if (body.action === 'view') return await view(env, body.id);
        if (body.action === 'edit') return await edit(env, body);
        if (body.action === 'remove') return await remove(env, body);
        if (body.action === 'withdrawals') return await withdrawals(env);
        if (body.action === 'confirm') return await confirmWithdrawal(env, body, me.id);
        if (body.action === 'cancel') return await cancelWithdrawal(env, body);
        return failed(400, 'Unknown action.');
    } catch (err) {
        console.error('adminportal', err && err.message);
        return failed(500, 'Something went wrong. Reload the page and check before trying again.');
    }
}
