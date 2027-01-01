import { json, patchRow } from './walletcore.js';
import { safeEqual, applyResult, findByProviderRef } from './vendops.js';

const OK = ['success', 'successful'];
const BAD = ['fail', 'failed', 'refunded', 'reversed'];
const MIN_SECRET = 32;

export async function onRequestPost(context) {
    const { request, env } = context;
    const secret = String(env.BILAL_WEBHOOK_SECRET || '');
    if (secret.length < MIN_SECRET) return json({ success: false, message: 'Webhook is not configured.' }, 500);

    const given = new URL(request.url).searchParams.get('key') || '';
    if (!safeEqual(given, secret)) return json({ success: false, message: 'Invalid key.' }, 401);

    let body = null;
    try {
        const raw = await request.text();
        body = raw.length <= 10000 ? JSON.parse(raw) : null;
    } catch (err) {
        body = null;
    }
    if (!body || typeof body !== 'object') return json({ success: false, message: 'Invalid request.' }, 400);

    const reference = String(body['request-id'] || body.request_id || '');
    const status = String(body.status || '').toLowerCase();
    const state = OK.indexOf(status) !== -1 ? 'success' : BAD.indexOf(status) !== -1 ? 'failed' : '';
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(reference) || !state) return json({ status: 'ok' });

    const message = String(body.response || body.message || '').slice(0, 500);
    try {
        const row = await findByProviderRef(env, 'bilal', reference);
        if (!row) return json({ status: 'ok' });
        if (state === 'failed' && row.status === 'success') {
            await patchRow(env, row.reference, { status: 'review', message: 'Bilal reported failure after success. Check it.' });
            return json({ status: 'ok' });
        }
        await applyResult(context, 'bilal', reference, state, { message: message });
    } catch (err) {
        console.error('bilalweb', reference, err && err.message);
        return json({ success: false, message: 'Could not process now.' }, 500);
    }
    return json({ status: 'ok' });
}
