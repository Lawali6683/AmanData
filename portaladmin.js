import { mountShell, showLoader, hideLoader, reveal, toast, escapeHtml, money, confirmDialog, apiPost } from './uix.js';
import { requireSession, accessToken } from './auth.js';

(function () {
    const API = '/api/adminportal';
    const STEP = 30;
    mountShell();
    showLoader();

    const $ = (id) => document.getElementById(id);
    let users = [];
    let type = 'all';
    let shown = STEP;
    let busy = false;
    let current = null;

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
            return { success: false, message: 'No reply from server. Check your connection.' };
        }
    }

    const line = (label, value) => '<div class="pa-line"><span>' + escapeHtml(label) + '</span><span>' + escapeHtml(String(value === null || value === '' || value === undefined ? '-' : value)) + '</span></div>';
    const naira = (n) => '₦' + money(n);
    const date = (v) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }) : '-');

    function renderStats() {
        const of = (t) => users.filter((u) => u.account_type === t).length;
        $('total').textContent = users.length;
        $('stats').innerHTML = [['Resellers', of('reseller')], ['API users', of('api')], ['New', of('new')]]
            .map((s) => '<div class="pa-stat"><b>' + s[1] + '</b><span>' + s[0] + '</span></div>').join('');
        $('leaders').innerHTML = [['Most money', 'balance', naira], ['Most referrals', 'referrals', String], ['Most sales', 'sales', String]].map((l) => {
            const top = users.filter((u) => u[l[1]] > 0).sort((a, b) => b[l[1]] - a[l[1]])[0];
            return line(l[0], top ? (top.full_name || top.email) + ' (' + l[2](top[l[1]]) + ')' : 'None yet');
        }).join('');
    }

    function filtered() {
        const q = $('search').value.trim().toLowerCase();
        return users.filter((u) => (type === 'all' || u.account_type === type) &&
            (!q || [u.full_name, u.business_name, u.phone, u.email].join(' ').toLowerCase().includes(q)));
    }

    function renderList() {
        const list = filtered();
        $('list').innerHTML = list.length ? list.slice(0, shown).map((u) =>
            '<article class="pa-card"><div class="pa-head"><div><b>' + escapeHtml(u.full_name || u.email) + '</b><small>' + escapeHtml(u.business_name) + '</small><small>' + escapeHtml(u.phone) + '</small></div><span class="pa-tag">' + escapeHtml(u.account_type) + '</span></div>' +
            line('Balance', naira(u.balance)) + line('Sales', u.sales) + line('Referrals', u.referrals) +
            '<div class="pa-actions"><button type="button" class="btn-small" data-view="' + escapeHtml(u.id) + '"><i class="fa-solid fa-eye"></i> View</button></div></article>').join('')
            : '<div class="empty-state"><i class="fa-solid fa-users empty-icon"></i><h3 class="empty-title">No users found</h3></div>';
        $('more').classList.toggle('hidden', list.length <= shown);
    }

    async function load() {
        const out = await call({ action: 'overview' });
        if (!out.success) return toast(out.message || 'Could not load users.', 'err');
        users = out.users;
        renderStats();
        renderList();
    }

    function close() {
        current = null;
        $('sheet').classList.add('hidden');
        $('box').innerHTML = '';
    }

    const closeButton = '<button type="button" class="link-btn" data-act="close">❌ Close</button>';

    function showDetail() {
        const u = current.user;
        $('box').innerHTML = closeButton + '<h3 class="form-title">' + escapeHtml(u.full_name || u.email) + '</h3>' +
            line('Type', u.account_type) + line('Business', u.business_name) + line('Email', u.email) + line('Phone', u.phone) + line('Gender', u.gender) +
            line('Balance', naira(u.balance)) + line('Referral code', u.referral_code) + line('Referred by', u.referred_by) +
            u.accounts.map((a) => line(a.bankName || 'Bank', [a.accountNumber, a.accountName].filter(Boolean).join(' - '))).join('') +
            line('API key', u.key_mode || 'none') + line('PIN locked', u.pin_locked ? 'Yes' : 'No') + line('Joined', date(u.joined_at)) + line('Last login', date(u.last_login)) +
            '<div class="pa-actions"><button type="button" class="btn-small" data-act="edit"><i class="fa-solid fa-pen"></i> Edit</button>' +
            '<button type="button" class="btn-small danger" data-act="delete"><i class="fa-solid fa-trash"></i> Delete</button></div>' +
            '<h4>Last transactions</h4>' + (current.transactions.length ? current.transactions.map((t) => line((t.title || t.type || 'Transaction') + ' · ' + date(t.created_at), naira(t.amount) + ' ' + (t.status || ''))).join('') : line('None', '')) +
            '<h4>Withdrawals</h4>' + (current.withdrawals.length ? current.withdrawals.map((w) => line(date(w.created_at), naira(w.amount) + ' ' + w.status)).join('') : line('None', ''));
    }

    async function open(id) {
        showLoader();
        const out = await call({ action: 'view', id: id });
        hideLoader();
        if (!out.success) return toast(out.message || 'Could not open this user.', 'err');
        current = out;
        showDetail();
        $('sheet').classList.remove('hidden');
        $('sheet').scrollTop = 0;
    }

    const input = (id, label, value) => '<label for="' + id + '">' + label + '</label><input class="input" id="' + id + '" value="' + escapeHtml(value) + '">';
    const select = (id, label, value, options) => '<label for="' + id + '">' + label + '</label><select class="input" id="' + id + '">' +
        options.map((o) => '<option value="' + o + '"' + (o === value ? ' selected' : '') + '>' + o + '</option>').join('') + '</select>';

    function showEdit() {
        const u = current.user;
        $('box').innerHTML = closeButton + '<h3 class="form-title">Edit user</h3>' +
            input('eName', 'Full name', u.full_name) + input('eBusiness', 'Business name', u.business_name) + input('ePhone', 'Phone', u.phone) +
            select('eGender', 'Gender', u.gender, ['male', 'female']) + select('eType', 'Account type', u.account_type, ['new', 'reseller', 'api']) +
            (u.pin_locked ? '<label><input type="checkbox" id="eUnlock"> Unlock PIN</label>' : '') +
            '<div class="pa-actions"><button type="button" class="btn-small" data-act="save"><i class="fa-solid fa-floppy-disk"></i> Save</button>' +
            '<button type="button" class="btn-small alt" data-act="back">❌ Cancel</button></div>';
    }

    function showDelete() {
        const u = current.user;
        $('box').innerHTML = closeButton + '<h3 class="form-title">Delete ' + escapeHtml(u.full_name || u.email) + '</h3>' +
            '<div class="pa-warn">Full delete removes the login, wallet balance (' + escapeHtml(naira(u.balance)) + ') and history, in the customer app too. It cannot be undone.</div>' +
            '<div class="pa-warn">Remove from portal keeps the customer account and money.</div>' +
            input('dEmail', 'Type ' + escapeHtml(u.email) + ' to confirm', '') +
            '<div class="pa-actions"><button type="button" class="btn-small alt" data-act="portal">Remove from portal</button>' +
            '<button type="button" class="btn-small danger" data-act="full">Delete completely</button></div>' +
            '<button type="button" class="link-btn" data-act="back">❌ Cancel</button>';
    }

    async function send(payload) {
        if (busy) return;
        busy = true;
        showLoader();
        const out = await call(payload);
        toast(out.message || 'Failed. Please try again.', out.success ? 'ok' : 'err');
        if (out.success) {
            close();
            await load();
        }
        hideLoader();
        busy = false;
    }

    async function act(name) {
        if (name === 'close') return close();
        if (!current) return;
        if (name === 'back') return showDetail();
        if (name === 'edit') return showEdit();
        if (name === 'delete') return showDelete();
        const id = current.user.id;
        if (name === 'save') {
            return send({ action: 'edit', id: id, full_name: $('eName').value, business_name: $('eBusiness').value, phone: $('ePhone').value, gender: $('eGender').value, account_type: $('eType').value, unlock_pin: Boolean($('eUnlock') && $('eUnlock').checked) });
        }
        const email = $('dEmail').value;
        if (email.trim().toLowerCase() !== current.user.email.toLowerCase()) return toast('Type the email exactly to confirm.', 'err');
        const ok = await confirmDialog({
            title: name === 'full' ? 'Delete completely' : 'Remove from portal',
            html: 'Are you sure?',
            okLabel: 'Yes, continue',
            noLabel: 'No',
            danger: true
        });
        if (ok) await send({ action: 'remove', id: id, mode: name, confirm_email: email });
    }

    $('list').addEventListener('click', (event) => {
        const button = event.target.closest('[data-view]');
        if (button) open(button.dataset.view);
    });
    $('box').addEventListener('click', (event) => {
        const button = event.target.closest('[data-act]');
        if (button) act(button.dataset.act);
    });
    $('tabs').addEventListener('click', (event) => {
        const button = event.target.closest('[data-type]');
        if (!button) return;
        type = button.dataset.type;
        shown = STEP;
        $('tabs').querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('active', b === button));
        renderList();
    });
    $('search').addEventListener('input', () => { shown = STEP; renderList(); });
    $('more').addEventListener('click', () => { shown += STEP; renderList(); });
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
