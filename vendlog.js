import { mountShell, showLoader, hideLoader, reveal, toast, escapeHtml, money, confirmDialog, apiPost } from './uix.js';
import { requireSession, accessToken } from './auth.js';

(function () {
    const ENDPOINT = '/api/vendadmin';
    const PAGE = 50;
    const VIEWS = [['success', 'Success'], ['failed', 'Failed'], ['pending', 'Pending']];

    mountShell();
    showLoader();

    const $ = (id) => document.getElementById(id);
    const container = $('appContainer');

    let day = todayWat();
    let summary = null;
    let openKey = null;
    let view = 'success';
    let rows = [];
    let more = false;
    let busy = false;

    function todayWat() {
        return new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
    }

    function when(iso) {
        return new Date(iso).toLocaleString('en-NG', { timeZone: 'Africa/Lagos', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
    }

    function naira(n) {
        return '₦' + money(n);
    }

    async function call(payload) {
        const token = await accessToken();
        if (!token) {
            window.location.reload();
            return { success: false, message: 'Please sign in again.' };
        }
        const r = await apiPost(ENDPOINT, token, payload);
        if (r.status === 401) setTimeout(() => window.location.reload(), 2200);
        return r.data;
    }

    async function run(fn) {
        if (busy) return;
        busy = true;
        showLoader();
        try {
            await fn();
        } finally {
            hideLoader();
            busy = false;
        }
    }

    async function loadSummary() {
        const r = await call({ action: 'summary', day: day });
        if (!r || !r.success) {
            toast((r && r.message) || 'Could not load the summary.', 'err');
            return false;
        }
        summary = r;
        renderSummary();
        return true;
    }

    async function loadRows(reset) {
        if (!openKey) return;
        const offset = reset ? 0 : rows.length;
        const r = await call({ action: 'list', provider: openKey, view: view, day: day, limit: PAGE, offset: offset });
        if (!r || !r.success) {
            toast((r && r.message) || 'Could not load the list.', 'err');
            return;
        }
        rows = reset ? r.rows : rows.concat(r.rows);
        more = r.rows.length === PAGE;
        renderBody();
    }

    async function refresh() {
        await loadSummary();
        if (openKey) await loadRows(true);
    }

    function renderSummary() {
        const s = summary;
        $('totalSales').textContent = naira(s.totals.amount);
        $('totalCount').textContent = String(s.totals.count);
        $('totalProfit').textContent = naira(s.totals.profit);

        const errs = s.providers.filter((p) => p.failed.count > 0).sort((a, b) => b.failed.count - a.failed.count);
        const card = $('errorCard');
        if (!errs.length) {
            card.classList.add('hidden');
        } else {
            const top = errs[0].failed.count;
            $('errorList').innerHTML = errs.map((p) =>
                '<div class="rank-line"><span>' + escapeHtml(p.label) + (p.key === s.worst ? ' <span class="tag bad">Most errors</span>' : '') + '</span>' +
                '<strong>' + p.failed.count + ' failed · ' + p.errorRate + '%</strong>' +
                '<div class="rank-track"><div class="rank-fill" style="width:' + Math.max(4, Math.round((p.failed.count / top) * 100)) + '%"></div></div></div>'
            ).join('');
            card.classList.remove('hidden');
        }

        $('provList').innerHTML = s.providers.map((p) =>
            '<section class="prov-card' + (openKey === p.key ? ' open' : '') + (p.key === s.worst ? ' worst' : '') + '" data-card="' + p.key + '">' +
            '<button type="button" class="prov-btn" data-act="toggle" data-key="' + p.key + '">' +
            '<div><div class="prov-name">' + escapeHtml(p.label) + '</div>' +
            '<div class="prov-sub"><span class="good">' + p.success.count + ' success · ' + naira(p.success.amount) + '</span>' +
            '<span class="bad">' + p.failed.count + ' failed</span>' +
            '<span class="wait">' + p.pending.count + ' pending</span></div></div>' +
            '<i class="fa-solid fa-chevron-down chev"></i></button>' +
            '<div class="prov-body"></div></section>'
        ).join('');

        if (openKey) renderBody();
    }

    function emptyBlock(text) {
        return '<div class="empty-state"><i class="fa-solid fa-inbox empty-icon"></i><p class="empty-desc">' + escapeHtml(text) + '</p></div>';
    }

    function itemSuccess(r) {
        return '<div class="item-card"><div class="item-top"><div><div class="item-title">' + escapeHtml(r.title || r.service) + '</div>' +
            '<div class="item-time">' + escapeHtml(when(r.created_at)) + '</div></div>' +
            '<div class="item-amount">' + naira(r.price) + '</div></div>' +
            '<div class="item-foot"><span class="tag ok">Success</span>' +
            '<button type="button" class="btn-icon bad" data-act="del" data-ref="' + escapeHtml(r.reference) + '" aria-label="Delete"><i class="fa-solid fa-trash-can"></i></button></div></div>';
    }

    function itemFailed(r) {
        const loss = r.status === 'loss';
        return '<div class="item-card"><div class="item-top"><div><div class="item-title">' + escapeHtml(r.title || r.service) + '</div>' +
            '<div class="item-time">' + escapeHtml(when(r.created_at)) + '</div></div>' +
            '<div class="item-amount">' + naira(r.price) + '</div></div>' +
            '<div class="row-msg bad">' + escapeHtml(r.message || 'The provider did not complete this order.') + '</div>' +
            '<div class="item-foot"><span class="tag bad">' + (loss ? 'Loss' : 'Refunded') + '</span>' +
            '<button type="button" class="btn-icon bad" data-act="del" data-ref="' + escapeHtml(r.reference) + '" aria-label="Delete"><i class="fa-solid fa-trash-can"></i></button></div></div>';
    }

    function itemPending(r) {
        const ref = escapeHtml(r.reference);
        const review = r.status === 'review';
        const stuck = r.status === 'settling';
        const buttons = review
            ? '<button type="button" class="btn-icon bad" data-act="del" data-ref="' + ref + '" aria-label="Delete"><i class="fa-solid fa-trash-can"></i></button>'
            : stuck
                ? '<button type="button" class="btn-icon info" data-act="retry" data-ref="' + ref + '" aria-label="Retry"><i class="fa-solid fa-arrows-rotate"></i></button>'
                : '<button type="button" class="btn-icon ok" data-act="refund" data-ref="' + ref + '" aria-label="Refund user"><i class="fa-solid fa-rotate-left"></i></button>' +
                  '<button type="button" class="btn-icon bad" data-act="del" data-ref="' + ref + '" aria-label="Delete"><i class="fa-solid fa-trash-can"></i></button>' +
                  '<button type="button" class="btn-icon info" data-act="retry" data-ref="' + ref + '" aria-label="Retry"><i class="fa-solid fa-arrows-rotate"></i></button>';
        return '<div class="item-card"><div class="item-top"><div><div class="item-title">' + escapeHtml(r.title || r.service) + '</div>' +
            '<div class="item-time">' + escapeHtml(when(r.created_at)) + ' · ' + escapeHtml(r.phone || '') + '</div></div>' +
            '<div class="item-amount">' + naira(r.price) + '</div></div>' +
            (r.message ? '<div class="row-msg">' + escapeHtml(r.message) + '</div>' : '') +
            '<div class="item-foot"><span class="tag">' + escapeHtml(review ? 'Needs review' : r.status) + '</span><div class="icon-row">' + buttons + '</div></div></div>';
    }

    function renderBody() {
        const card = document.querySelector('[data-card="' + openKey + '"] .prov-body');
        if (!card || !summary) return;
        const p = summary.providers.find((x) => x.key === openKey);
        const counts = { success: p.success.count, failed: p.failed.count, pending: p.pending.count };

        const tabs = '<div class="filter-tabs">' + VIEWS.map((v) =>
            '<button type="button" class="tab-btn' + (view === v[0] ? ' active' : '') + '" data-act="tab" data-view="' + v[0] + '">' + v[1] + ' (' + counts[v[0]] + ')</button>'
        ).join('') + '</div>';

        let tools = '';
        if (view === 'success') {
            tools = '<div class="total-line"><span>Total for the day</span><strong>' + naira(p.success.amount) + '</strong></div>' +
                '<div class="toolbar"><button type="button" class="btn-small" data-act="pdf"><i class="fa-solid fa-file-pdf"></i> Download PDF</button>' +
                (rows.length ? '<button type="button" class="btn-small danger" data-act="delall"><i class="fa-solid fa-trash-can"></i> Delete shown</button>' : '') + '</div>';
        } else if (view === 'failed') {
            tools = '<div class="total-line"><span>Error rate</span><strong>' + p.errorRate + '%</strong></div>' +
                (rows.length ? '<div class="toolbar"><button type="button" class="btn-small danger" data-act="delall"><i class="fa-solid fa-trash-can"></i> Delete shown</button></div>' : '');
        }

        let list = '';
        if (!rows.length) {
            list = emptyBlock(view === 'pending' ? 'No pending orders.' : view === 'failed' ? 'No failed orders on this day.' : 'No successful orders on this day.');
        } else {
            list = rows.map((r) => (view === 'success' ? itemSuccess(r) : view === 'failed' ? itemFailed(r) : itemPending(r))).join('');
        }
        const next = more ? '<button type="button" class="btn-small alt block" data-act="more">Load more</button>' : '';
        card.innerHTML = tabs + tools + list + next;
    }

    async function exportPdf() {
        const lib = window.jspdf;
        if (!lib || !lib.jsPDF) {
            toast('The PDF tool could not be loaded. Check your network.', 'err');
            return;
        }
        let all = [];
        for (let i = 0; i < 5; i++) {
            const r = await call({ action: 'list', provider: openKey, view: 'success', day: day, limit: 1000, offset: all.length });
            if (!r || !r.success) {
                toast((r && r.message) || 'Could not prepare the PDF.', 'err');
                return;
            }
            all = all.concat(r.rows);
            if (r.rows.length < 1000) break;
        }
        if (!all.length) {
            toast('Nothing to download for this day.', 'err');
            return;
        }
        const p = summary.providers.find((x) => x.key === openKey);
        const doc = new lib.jsPDF();
        doc.setFontSize(14);
        doc.text('AmanData - ' + p.label + ' - ' + day, 14, 16);
        doc.setFontSize(10);
        doc.text('Successful orders: ' + all.length + '    Total: NGN ' + money(all.reduce((s, r) => s + Number(r.price), 0)), 14, 23);
        doc.autoTable({
            startY: 28,
            head: [['Time', 'Order', 'Phone', 'Amount (NGN)']],
            body: all.map((r) => [when(r.created_at), r.title || r.service, r.phone || '', money(r.price)]),
            styles: { fontSize: 8 },
            headStyles: { fillColor: [72, 52, 212] }
        });
        doc.save('sales-' + openKey + '-' + day + '.pdf');
        toast('PDF downloaded.', 'ok');
    }

    async function removeRefs(refs, label) {
        const ok = await confirmDialog({
            title: 'Delete ' + label + '?',
            html: 'This only clears the record from this page. The customer history is not changed.',
            danger: true,
            okLabel: 'Delete'
        });
        if (!ok) return;
        await run(async () => {
            const r = await call({ action: 'delete', references: refs });
            toast((r && r.message) || 'Done.', r && r.success ? 'ok' : 'err');
            await refresh();
        });
    }

    async function onAction(el) {
        const act = el.dataset.act;
        const ref = el.dataset.ref;

        if (act === 'toggle') {
            const key = el.dataset.key;
            openKey = openKey === key ? null : key;
            view = 'success';
            rows = [];
            more = false;
            renderSummary();
            if (openKey) await run(() => loadRows(true));
            return;
        }
        if (act === 'tab') {
            view = el.dataset.view;
            rows = [];
            more = false;
            renderBody();
            await run(() => loadRows(true));
            return;
        }
        if (act === 'more') {
            await run(() => loadRows(false));
            return;
        }
        if (act === 'pdf') {
            await run(exportPdf);
            return;
        }
        if (act === 'del') {
            await removeRefs([ref], 'this record');
            return;
        }
        if (act === 'delall') {
            await removeRefs(rows.map((r) => r.reference), rows.length + ' records');
            return;
        }
        if (act === 'refund') {
            const ok = await confirmDialog({
                title: 'Refund the user?',
                html: 'The provider will be checked first. If it delivered, the order is completed. If it did not confirm, the user is refunded.',
                okLabel: 'Refund'
            });
            if (!ok) return;
            await run(async () => {
                const r = await call({ action: 'refund', reference: ref });
                toast((r && r.message) || 'Done.', r && r.success ? 'ok' : 'err');
                await refresh();
            });
            return;
        }
        if (act === 'retry') {
            const ok = await confirmDialog({
                title: 'Send this order again?',
                html: 'The provider is checked first, so the customer is never charged or served twice.',
                okLabel: 'Retry'
            });
            if (!ok) return;
            await run(async () => {
                const r = await call({ action: 'retry', reference: ref });
                toast((r && r.message) || 'Done.', r && r.success ? 'ok' : 'err');
                await refresh();
            });
        }
    }

    $('provList').addEventListener('click', (e) => {
        const el = e.target.closest('[data-act]');
        if (el) onAction(el);
    });

    $('dayInput').addEventListener('change', () => {
        const v = $('dayInput').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
        day = v;
        rows = [];
        run(refresh);
    });

    $('btnSyncAll').addEventListener('click', () => run(async () => {
        const r = await call({ action: 'sync_all' });
        toast((r && r.message) || 'Done.', r && r.success ? 'ok' : 'err');
        await refresh();
    }));

    $('btnRefresh').addEventListener('click', () => run(refresh));
    $('btnBack').addEventListener('click', () => { window.location.href = 'admin.html'; });

    async function initialize() {
        try {
            const session = await requireSession();
            if (!session) return;
            $('dayInput').value = day;
            await loadSummary();
        } catch (err) {
            toast('Something went wrong. Try again.', 'err');
        } finally {
            reveal(container, 1200);
        }
    }

    initialize();
})();
