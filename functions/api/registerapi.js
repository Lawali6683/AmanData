import { rest, json, readBody } from './walletcore.js';

const ROOT = 'https://pzyxknmysydjbszumptt.supabase.co';
const PAYSTACK = 'https://api.paystack.co';
const SITE = 'https://amandata.com.ng';
const LIMIT = 10;
const WINDOW_SECONDS = 600;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const fail = (code, message, field) => json({ success: false, code: code, message: message, field: field || null }, code);

function validate(body) {
    const data = {
        business: String(body.business_name || '').trim().replace(/\s+/g, ' '),
        name: String(body.full_name || '').trim().replace(/\s+/g, ' '),
        phone: String(body.phone || '').replace(/\s+/g, ''),
        email: String(body.email || '').trim().toLowerCase(),
        pin: String(body.pin || ''),
        gender: String(body.gender || ''),
        password: String(body.password || ''),
        referral: String(body.referral || '').trim().toUpperCase()
    };
    if (!/^[\p{L}\p{N} .&'-]{2,60}$/u.test(data.business)) return { error: ['business_name', 'Enter your business name.'] };
    if (!/^[\p{L} .'-]{3,60}$/u.test(data.name)) return { error: ['full_name', 'Enter your full name.'] };
    if (!/^0\d{10}$/.test(data.phone)) return { error: ['phone', 'Enter an 11 digit phone number.'] };
    if (data.email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { error: ['email', 'Enter a valid email address.'] };
    if (!/^\d{6}$/.test(data.pin) || /^(\d)\1{5}$/.test(data.pin) || data.pin === '123456') return { error: ['pin', 'Choose a 6 digit PIN that is hard to guess.'] };
    if (data.gender !== 'male' && data.gender !== 'female') return { error: ['gender', 'Select your gender.'] };
    if (data.password.length < 8 || data.password.length > 72) return { error: ['password', 'Password must be 8 characters or more.'] };
    if (data.referral && !/^[A-Z0-9]{6,12}$/.test(data.referral)) return { error: ['referral', 'This referral code is not correct.'] };
    return { data: data };
}

async function tooMany(env, request) {
    if (!env.LOCK_KV) return false;
    const key = 'portal-register:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
    const count = parseInt((await env.LOCK_KV.get(key)) || '0', 10) || 0;
    if (count >= LIMIT) return true;
    await env.LOCK_KV.put(key, String(count + 1), { expirationTtl: WINDOW_SECONDS });
    return false;
}

async function hashPin(env, userId, pin) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(env.PIN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sign = await crypto.subtle.sign('HMAC', key, encoder.encode(userId + ':' + pin));
    return Array.from(new Uint8Array(sign), (b) => b.toString(16).padStart(2, '0')).join('');
}

function newCode() {
    return 'AD' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % ALPHABET.length]).join('');
}

async function auth(env, path, method, body) {
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    const res = await fetch(ROOT + '/auth/v1/' + path, {
        method: method,
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000)
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data: data };
}

async function paystack(env, path, payload) {
    const res = await fetch(PAYSTACK + path, {
        method: payload ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + env.PAYSTACK_API_KEY, 'Content-Type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(15000)
    });
    const data = await res.json().catch(() => null);
    return res.ok && data && data.status === true ? data.data : null;
}

async function virtualAccount(env, data) {
    const parts = data.name.split(' ');
    const customer = await paystack(env, '/customer', {
        email: data.email,
        first_name: parts[0],
        last_name: parts.slice(1).join(' ') || parts[0],
        phone: data.phone
    });
    if (!customer || !customer.customer_code) return null;
    const existing = await paystack(env, '/customer/' + encodeURIComponent(customer.customer_code));
    let account = existing && existing.dedicated_account;
    if (!account || !account.account_number) {
        account = await paystack(env, '/dedicated_account', { customer: customer.customer_code, preferred_bank: 'wema-bank' });
    }
    if (!account || !account.account_number) return null;
    return {
        code: customer.customer_code,
        accounts: [{
            bankName: (account.bank && account.bank.name) || 'Wema Bank',
            accountNumber: String(account.account_number),
            accountName: account.account_name || data.name
        }]
    };
}

async function portalData(env, userId, data, referralCode) {
    return {
        business_name: data.business,
        full_name: data.name,
        phone: data.phone,
        gender: data.gender,
        account_type: 'new',
        referral_code: referralCode,
        pin_hash: await hashPin(env, userId, data.pin),
        joined_at: new Date().toISOString()
    };
}

const done = (referralCode, linked) => json({
    success: true,
    code: linked ? 200 : 201,
    message: linked ? 'Your AmanData account is now connected to the API portal.' : 'Account created successfully.',
    referral_code: referralCode
}, linked ? 200 : 201);

async function linkExisting(env, data) {
    const login = await auth(env, 'token?grant_type=password', 'POST', { email: data.email, password: data.password });
    const user = login.ok && login.data ? login.data.user : null;
    if (!user) return fail(409, 'This email already has an AmanData account. Enter its current password, or use Forgot password.', 'password');
    if (user.app_metadata && user.app_metadata.portal) return fail(409, 'You are already registered here. Please login.', 'email');

    const profile = await rest(env, 'user_profiles?id=eq.' + user.id + '&select=code:user_data->>referral_code');
    if (!profile.ok || !Array.isArray(profile.data) || !profile.data[0]) return fail(409, 'This account cannot be connected. Contact support.', 'email');

    const referralCode = profile.data[0].code || newCode();
    const saved = await auth(env, 'admin/users/' + user.id, 'PUT', { app_metadata: { portal: await portalData(env, user.id, data, referralCode) } });
    if (!saved.ok) return fail(503, 'Could not save your account. Please try again.');
    return done(referralCode, true);
}

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.PAYSTACK_API_KEY || !env.PIN_SECRET) return fail(500, 'Server is not configured.');

    let createdId = null;
    const rollback = async () => {
        if (!createdId) return;
        const id = createdId;
        createdId = null;
        await auth(env, 'admin/users/' + id, 'DELETE').catch((e) => console.error('rollback', id, e && e.message));
    };

    try {
        if (await tooMany(env, request)) return fail(429, 'Too many attempts. Try again in 10 minutes.');
        const body = await readBody(request);
        if (!body) return fail(400, 'Invalid request.');
        const { data, error } = validate(body);
        if (error) return fail(400, error[1], error[0]);

        if (data.referral) {
            const found = await rest(env, 'user_profiles?select=id&user_data->>referral_code=eq.' + data.referral + '&limit=1');
            if (!found.ok) return fail(503, 'Service is busy. Please try again.');
            if (!found.data.length) return fail(400, 'This referral code does not exist.', 'referral');
        }

        const userId = crypto.randomUUID();
        const referralCode = newCode();
        const created = await auth(env, 'admin/users', 'POST', {
            id: userId,
            email: data.email,
            password: data.password,
            email_confirm: true,
            user_metadata: { full_name: data.name, phone_number: data.phone },
            app_metadata: { portal: await portalData(env, userId, data, referralCode) }
        });
        if (!created.ok) {
            const text = JSON.stringify(created.data || {}).toLowerCase();
            if (text.includes('weak')) return fail(400, 'Password is too weak. Use a stronger one.', 'password');
            if (text.includes('already') || text.includes('exists')) return await linkExisting(env, data);
            return fail(503, 'Could not create your account. Please try again.');
        }
        createdId = userId;

        const bank = await virtualAccount(env, data);
        if (!bank) {
            await rollback();
            return fail(502, 'Your bank account number could not be created. Please try again.');
        }

        const saved = await rest(env, 'user_profiles', {
            method: 'POST',
            body: JSON.stringify({
                id: userId,
                user_data: {
                    full_name: data.name,
                    email: data.email,
                    phone_number: data.phone,
                    pin: '',
                    referral_code: referralCode,
                    referral_link: SITE + '/api.html?ref=' + referralCode,
                    referred_by: data.referral || null,
                    register_date: new Date().toISOString(),
                    user_balance: '0.00',
                    transactions: [],
                    virtual_accounts: bank.accounts,
                    paystack_customer_code: bank.code
                }
            })
        });
        if (!saved.ok) {
            await rollback();
            return fail(503, 'Could not save your account. Please try again.');
        }
        return done(referralCode, false);
    } catch (err) {
        console.error('registerapi', err && err.message);
        await rollback();
        return fail(500, 'Something went wrong. Please try again.');
    }
}
