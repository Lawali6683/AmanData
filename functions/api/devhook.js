const ROOT = 'https://pzyxknmysydjbszumptt.supabase.co';
const TIMEOUT = 5000;
const TRIES = 2;

async function sign(secret, text) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const out = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
    return Array.from(new Uint8Array(out), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hookSecret(env, userId) {
    return 'amh_' + (await sign(env.PIN_SECRET, 'hook:' + userId)).slice(0, 48);
}

export function validHookUrl(value) {
    let url;
    try {
        url = new URL(String(value || ''));
    } catch (err) {
        return '';
    }
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.href.length > 300) return '';
    if (!host.includes('.') || host.startsWith('[') || /^[0-9.]+$/.test(host) || /\.(local|localhost|internal|home|lan)\.?$/.test(host)) return '';
    return url.href;
}

export async function deliver(env, userId, url, payload) {
    const target = validHookUrl(url);
    if (!target) return false;
    const secret = await hookSecret(env, userId);
    const body = JSON.stringify(payload);
    const headers = {
        'Content-Type': 'application/json',
        'User-Agent': 'AmanData-Webhook/1.0',
        'X-AmanData-Hash': secret,
        'X-AmanData-Signature': await sign(secret, body)
    };
    for (let i = 0; i < TRIES; i++) {
        try {
            const res = await fetch(target, { method: 'POST', redirect: 'manual', headers: headers, body: body, signal: AbortSignal.timeout(TIMEOUT) });
            if (res.status >= 200 && res.status < 300) return true;
        } catch (err) {
            console.error('webhook', userId, err && err.message);
        }
    }
    return false;
}

export async function notify(env, row, status, extra) {
    try {
        const reference = row && row.request && row.request.client_reference;
        if (!reference || !/^API_/.test(String(row.reference || '')) || !env.PIN_SECRET) return false;
        const key = env.SUPABASE_SERVICE_ROLE_KEY;
        const res = await fetch(ROOT + '/auth/v1/admin/users/' + row.user_id, {
            headers: { apikey: key, Authorization: 'Bearer ' + key },
            signal: AbortSignal.timeout(TIMEOUT)
        });
        if (!res.ok) return false;
        const user = await res.json();
        const portal = user && user.app_metadata && user.app_metadata.portal;
        if (!portal || !portal.webhook_url) return false;
        const data = {
            event: 'transaction',
            reference: reference,
            status: status,
            service: row.service,
            title: row.title,
            amount: Number(row.price),
            refunded: status === 'failed',
            sent_at: new Date().toISOString()
        };
        ['pins', 'token', 'units'].forEach((field) => {
            if (extra && extra[field]) data[field] = extra[field];
        });
        return await deliver(env, row.user_id, portal.webhook_url, data);
    } catch (err) {
        console.error('webhook notify', err && err.message);
        return false;
    }
}
