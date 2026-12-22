import { json, rest, snippet, completeSuccess, completeFailure, patchRow } from './walletcore.js';
import { PROVIDERS } from './providers.js';

const enc = encodeURIComponent;
const AUTH_TIMEOUT_MS = 10000;

const cleanRoot = (url) => String(url || '').replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

export async function hmacHex(algo, secret, text) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: algo }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
    return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function safeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

export async function requireAdmin(request, env) {
    const root = cleanRoot(env.AUTH_SUPABASE_URL || env.SUPABASE_URL);
    const key = env.AUTH_SUPABASE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
    if (!root || !key) return json({ success: false, message: 'Server setup is incomplete.' }, 200);

    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) return json({ success: false, message: 'Please sign in first.' }, 401);

    let res;
    try {
        res = await fetch(root + '/rest/v1/rpc/is_admin_user', {
            method: 'POST',
            headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: '{}',
            signal: AbortSignal.timeout(AUTH_TIMEOUT_MS)
        });
    } catch (err) {
        return json({ success: false, message: 'Could not verify your access: ' + snippet(err && err.message) }, 200);
    }
    if (res.status === 401) return json({ success: false, message: 'Your session has expired. Sign in again.' }, 401);
    if (!res.ok) return json({ success: false, message: 'Access check failed (' + res.status + ').' }, 200);
    let allowed = false;
    try {
        allowed = (await res.json()) === true;
    } catch (err) {
        allowed = false;
    }
    if (!allowed) return json({ success: false, message: 'You do not have access to this page.' }, 403);
    return null;
}

export async function findRow(env, reference) {
    const res = await rest(env, 'vend_log?reference=eq.' + enc(reference) + '&select=*&limit=1');
    return res.ok && Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
}

export async function findByProviderRef(env, providerName, providerRef) {
    const res = await rest(env, 'vend_log?provider=eq.' + providerName + '&provider_ref=eq.' + enc(providerRef) + '&select=*&limit=1');
    if (!res.ok) throw new Error('vend_log ' + res.status);
    return Array.isArray(res.data) && res.data[0] ? res.data[0] : null;
}

export async function applyResult(context, providerName, providerRef, state, info) {
    const env = context.env;
    const details = info || {};
    const row = await findByProviderRef(env, providerName, providerRef);
    if (!row) return { handled: false };

    if (state === 'success') {
        if (row.status === 'pending') {
            const result = await completeSuccess(context, row.reference, { cost: details.cost, message: details.message }, 'pending');
            if (result.error) throw new Error('settle ' + row.reference);
            return { handled: true, done: result.done };
        }
        if (row.status === 'failed') {
            await patchRow(env, row.reference, { status: 'loss', message: 'The provider delivered after the user was refunded.' });
            return { handled: true, done: true, loss: true };
        }
        return { handled: true, done: false };
    }

    if (state === 'failed') {
        if (row.status === 'pending') {
            const result = await completeFailure(env, row.reference, details.message, 'pending');
            if (result.error) throw new Error('refund ' + row.reference);
            return { handled: true, done: result.done };
        }
        return { handled: true, done: false };
    }

    return { handled: true, done: false };
}

export async function syncRow(context, row) {
    const provider = PROVIDERS[row.provider];
    if (!provider || !provider.canLookup) return { state: 'unknown', supported: false, message: 'Status check is not available for this provider.' };
    const st = await provider.status(context.env, row.provider_ref);
    if (st.state === 'success' || st.state === 'failed') {
        await applyResult(context, row.provider, row.provider_ref, st.state, { cost: st.cost, message: st.message });
    }
    return st;
}

export async function retryRow(context, row) {
    const env = context.env;
    const provider = PROVIDERS[row.provider];
    if (!provider || !provider.canLookup) return { ok: false, message: 'This provider cannot be checked automatically. Refund or wait.' };
    if (row.status !== 'pending') return { ok: false, message: 'Only pending orders can be retried.' };

    const st = await provider.status(env, row.provider_ref);
    if (st.state === 'success') {
        await applyResult(context, row.provider, row.provider_ref, 'success', { cost: st.cost, message: st.message });
        return { ok: true, message: 'The provider had already delivered. Order completed.' };
    }
    if (st.state !== 'failed' && st.state !== 'missing') {
        return { ok: false, message: 'The provider has not given a final answer yet. Try again in a minute.' };
    }
    if (!(await provider.gate(env))) return { ok: false, message: 'Too many requests to the provider. Wait a minute and try again.' };

    const attempts = Number(row.attempts) || 1;
    const nextRef = row.reference + 'r' + (attempts + 1);
    const moved = await rest(env, 'vend_log?reference=eq.' + enc(row.reference) + '&status=eq.pending&provider_ref=eq.' + enc(row.provider_ref), {
        method: 'PATCH',
        body: JSON.stringify({ provider_ref: nextRef, attempts: attempts + 1, message: 'Retry sent', updated_at: new Date().toISOString() }),
        prefer: 'return=representation'
    });
    if (!moved.ok || !Array.isArray(moved.data) || !moved.data[0]) return { ok: false, message: 'The order changed. Refresh and try again.' };

    const outcome = await provider.buy(env, row.request, nextRef);
    if (outcome.state === 'success') {
        const result = await completeSuccess(context, row.reference, { cost: outcome.cost, message: outcome.message }, 'pending');
        return result.done
            ? { ok: true, message: 'Delivered. Order completed.' }
            : { ok: false, message: 'Delivered but the record could not be completed. Check again.' };
    }
    if (outcome.state === 'failed') {
        await patchRow(env, row.reference, { message: snippet(outcome.message) });
        return { ok: false, message: 'The provider refused again: ' + snippet(outcome.message) + ' You can refund the user.' };
    }
    return { ok: true, message: 'Retry sent. Waiting for the provider.' };
}
