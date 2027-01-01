import { mountShell, showLoader, hideLoader, reveal, toast, escapeHtml, money, confirmDialog, apiPost } from './uix.js';
import { requireSession, accessToken } from './auth.js';

(function () {
    const API = '/api/adminportal';
    mountShell();
    showLoader();

    const $ = (id) => document.getElementById(id);
    let data = { pending: [], history: [] };
    let tab = 'pending';
    let busy = false;

    async function call(payload) {
        const token = await accessToken();
        if (!token) {
            window.location.reload();
            return { success: false };
        }
        try {
            const r = await apiPost(API, token, payload);
            return r.data || { success: false };
        } catch (err) {
            return { success: false, message: 'No reply from server. Refresh and check before trying again.' };
        }
    }

    const line = (label, value) => '<div class="pa-line"><span>' + escapeHtml(label) + '</span><span>' + escapeHtml(String(value === null || value === '' || value === undefined ? '-' : value)) + '</span></div>';
    const naira = (n) => '₦' + money(n);
    const date = (v) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }) : '-');

    function card(w) {
        const waiting = tab === 'pending';
        const short = waiting && w.balance !== null && w.balance < Number(w.amount);
        return '<article class="pa-card"><div class="pa-head"><div><b>' + escapeHtml(w.full_name || w.email) + '</b><small>' + escapeHtml([w.business_name, w.phone].filter(Boolean).join(' · ')) + '</small></div><span class="pa-tag">' + escapeHtml(w.account_type) + '</span></div>' +
            line('Send to account', naira(w.net_amount)) + line('Bank', w.bank_name) + line('Account number', w.account_number) + line('Account name', w.account_name) +
            line('Amount / fee', naira(w.amount) + ' / ' + naira(w.fee)) + (waiting ? line('Wallet balance', w.balance === null ? '-' : naira(w.balance)) : '') +
            line('Status', w.status) + line('Date', date(w.created_at)) + line('Reference', w.reference) +
            (short ? '<div class="pa-warn">Balance is lower than this withdrawal. Do not send money.</div>' : '') +
            (waiting ? '<div class="pa-actions"><button type="button" class="btn-small alt" data-copy="' + escapeHtml(w.account_number) + '"><i class="fa-regular fa-copy"></i> Copy number</button>' +
                (w.status === 'pending'
                    ? (short ? '' : '<button type="button" class="btn-small" data-act="confirm" data-id="' + escapeHtml(w.id) + '"><i class="fa-solid fa-check"></i> Confirm paid</button>') +
                        '<button type="button" class="btn-small danger" data-act="cancel" data-id="' + escapeHtml(w.id) + '">❌ Cancel</button>'
                    : '') + '</div>' : '') + '</article>';
    }

    function render() {
        const list = data[tab];
        $('sum').textContent = money(data.pending.reduce((total, w) => total + Number(w.net_amount || 0), 0));
        $('list').innerHTML = list.length ? list.map(card).join('') : '<div class="empty-state"><i class="fa-solid fa-money-bill-transfer empty-icon"></i><h3 class="empty-title">Nothing here</h3></div>';
        $('tabPending').classList.toggle('active', tab === 'pending');
        $('tabHistory').classList.toggle('active', tab === 'history');
    }

    async function load() {
        const out = await call({ action: 'withdrawals' });
        if (!out.success) return toast(out.message || 'Could not load withdrawals.', 'err');
        data = { pending: out.pending, history: out.history };
        render();
    }

    $('list').addEventListener('click', async (event) => {
        const copy = event.target.closest('[data-copy]');
        if (copy) {
            try {
                await navigator.clipboard.writeText(copy.dataset.copy);
                toast('Copied.', 'ok');
            } catch (err) {
                toast('Could not copy. Copy it by hand.', 'err');
            }
            return;
        }
        const button = event.target.closest('[data-act]');
        if (!button || busy) return;
        const paying = button.dataset.act === 'confirm';
        const row = data.pending.find((w) => String(w.id) === button.dataset.id);
        if (!row) return;
        busy = true;
        const ok = await confirmDialog({
            title: paying ? 'Confirm payment' : 'Cancel request',
            html: paying ? 'Have you sent ' + escapeHtml(naira(row.net_amount)) + ' to ' + escapeHtml(row.account_number) + '? The wallet will be debited now.' : 'No money will be taken from the user.',
            okLabel: paying ? 'Yes, I have paid' : 'Cancel request',
            noLabel: 'Go back',
            danger: !paying
        });
        if (ok) {
            showLoader();
            const out = await call({ action: button.dataset.act, id: row.id });
            toast(out.message || 'Failed. Please try again.', out.success ? 'ok' : 'err');
            await load();
            hideLoader();
        }
        busy = false;
    });
    $('tabPending').addEventListener('click', () => { tab = 'pending'; render(); });
    $('tabHistory').addEventListener('click', () => { tab = 'history'; render(); });
    $('btnBack').addEventListener('click', () => { window.location.href = 'admin.html'; });
    $('btnRefresh').addEventListener('click', async () => {
        showLoader();
        await load();
        hideLoader();
    });

    (async function () {
        try {
            if (await requireSession()) await load();
        } finally {
            reveal($('appContainer'), 1200);
        }
    })();
})();
