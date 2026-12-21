import { json } from './walletcore.js';
import { hmacHex, safeEqual, applyResult } from './vendops.js';

const OK = ['success', 'successful', 'delivered', 'completed'];
const BAD = ['failed', 'error', 'refunded', 'reversed', 'cancelled', 'canceled', 'rejected'];

export async function onRequestPost(context) {
    const { request, env } = context;
    const secret = env.MELE_SECRET_HASH;
    if (!secret) return json({ success: false, message: 'Webhook is not configured.' }, 500);

    const raw = await request.text();
    const given = (request.headers.get('X-Mele-Signature') || '').trim().toLowerCase();
    if (!given) return json({ success: false, message: 'Invalid signature.' }, 401);

    let valid = safeEqual(given, await hmacHex('SHA-512', secret, raw));
    let body = null;
    try {
        body = JSON.parse(raw);
    } catch (err) {
        body = null;
    }
    if (!valid && body) valid = safeEqual(given, await hmacHex('SHA-512', secret, JSON.stringify(body)));
    if (!valid) return json({ success: false, message: 'Invalid signature.' }, 401);
    if (!body || typeof body !== 'object') return json({ success: false, message: 'Invalid request.' }, 400);

    const data = body.data && typeof body.data === 'object' ? body.data : {};
    const reference = String(data.reference || '');
    const status = String(data.status || '').toLowerCase();
    if (!reference) return json({ status: 'ok' });

    let state = '';
    if (OK.indexOf(status) !== -1) state = 'success';
    else if (BAD.indexOf(status) !== -1) state = 'failed';
    if (!state) return json({ status: 'ok' });

    try {
        await applyResult(context, 'mele', reference, state, {
            cost: data.amount,
            message: 'Mele ' + status + (data.message ? ': ' + data.message : '')
        });
    } catch (err) {
        console.error('meleweb error', reference, err && err.message);
        return json({ success: false, message: 'Could not process now.' }, 500);
    }
    return json({ status: 'ok' });
}
