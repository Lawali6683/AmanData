import { json, patchRow } from './walletcore.js';
import { hmacHex, safeEqual, applyResult, findByProviderRef } from './vendops.js';

const TOLERANCE_SECONDS = 300;

export async function onRequestPost(context) {
    const { request, env } = context;
    const secret = env.GSUBZ_WEBHOOK_SECRET;
    if (!secret) return json({ success: false, message: 'Webhook is not configured.' }, 500);

    const raw = await request.text();
    const stamp = request.headers.get('X-Gsubz-Timestamp') || '';
    const given = request.headers.get('X-Gsubz-Signature') || '';
    const expected = 'sha256=' + (await hmacHex('SHA-256', secret, stamp + '.' + raw));
    const seconds = parseInt(stamp, 10);
    if (!given || !safeEqual(given, expected) || !isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > TOLERANCE_SECONDS) {
        return json({ success: false, message: 'Invalid signature.' }, 401);
    }

    let body = null;
    try {
        body = JSON.parse(raw);
    } catch (err) {
        return json({ success: false, message: 'Invalid request.' }, 400);
    }
    if (!body || body.event !== 'transaction.updated') return json({ status: 'ok' });

    const data = body.data && typeof body.data === 'object' ? body.data : {};
    const change = data.change && typeof data.change === 'object' ? data.change : {};
    const tx = data.transaction && typeof data.transaction === 'object' ? data.transaction : {};
    const reference = String(tx.requestID || '');
    const status = String(tx.status || '').toLowerCase();
    if (!reference) return json({ status: 'ok' });

    try {
        if (change.type === 'COMPLETED') {
            const state = status === 'successful' ? 'success' : status === 'failed' ? 'failed' : '';
            if (state) {
                await applyResult(context, 'gsubz', reference, state, {
                    cost: tx.amountPaid,
                    message: 'Gsubz ' + status + (tx.api_response ? ': ' + tx.api_response : '')
                });
            }
        } else if (change.type === 'REFUNDED') {
            const row = await findByProviderRef(env, 'gsubz', reference);
            if (row && row.status === 'success') {
                await patchRow(env, row.reference, { status: 'review', message: 'Gsubz refunded this order after delivery. Check it.' });
            }
        }
    } catch (err) {
        console.error('gsubzweb error', reference, err && err.message);
        return json({ success: false, message: 'Could not process now.' }, 500);
    }
    return json({ status: 'ok' });
}
