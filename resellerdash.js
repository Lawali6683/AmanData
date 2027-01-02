import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
const money = (n) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TYPES = { new: 'New account', reseller: 'Reseller', api: 'API Developer' };
let account = null;
let action = null;
let busy = false;
let hidden = false;

try { hidden = localStorage.getItem('ad_hide') === '1'; } catch (e) {}

const leave = () => window.location.replace('api.html#login');

async function call(payload) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return { success: false, code: 401 };
    const res = await fetch('/api/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: AbortSignal.timeout(25000)
    });
    return res.json();
}

function drawBalance() {
    $('balance').textContent = hidden ? '₦ ••••••' : money(account.balance);
    $('eyeBtn').innerHTML = '<i class="fa-solid ' + (hidden ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
}

function draw() {
    const hour = new Date().getHours();
    $('greeting').textContent = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    $('business').textContent = account.business_name;
    $('badge').textContent = TYPES[account.account_type] || TYPES.new;
    drawBalance();
    $('accounts').innerHTML = account.accounts.length
        ? account.accounts.map((a) => '<p>' + AD.esc(a.bankName) + '</p><div class="line"><span class="bank">' + AD.esc(a.accountNumber) + '</span><button type="button" class="icon-btn" data-copy="' + AD.esc(a.accountNumber) + '" aria-label="Copy account number"><i class="fa-regular fa-copy"></i></button></div><p>' + AD.esc(a.accountName) + '</p>').join('')
        : '<p>No account number yet. Contact support on WhatsApp.</p>';
    $('choices').hidden = account.account_type !== 'new';
    $('resellerBox').hidden = account.account_type !== 'reseller';
    $('apiBox').hidden = account.account_type !== 'api';
    $('dash').hidden = false;
    $('dock').hidden = false;
    document.body.dataset.kind = TYPES[account.account_type] ? account.account_type : 'new';
}

async function load() {
    try {
        const data = await call({ action: 'overview' });
        if (data.code === 401) return leave();
        if (data.code === 403) {
            await supabase.auth.signOut({ scope: 'local' });
            return window.location.replace('api.html#register');
        }
        if (!data.success) throw new Error(data.message);
        account = data;
        draw();
    } catch (e) {
        AD.toast('Could not load your dashboard. Check your network and refresh.', 'err');
    }
}

function close() {
    if (busy) return;
    $('menuSheet').hidden = true;
    $('confirmSheet').hidden = true;
    $('pin').value = '';
}

function ask(type) {
    if (!account) return;
    if (account.account_type === type) {
        close();
        $(type === 'reseller' ? 'resellerBox' : 'apiBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
    }
    $('menuSheet').hidden = true;
    if (type === 'reseller' && account.balance < account.reseller_fee) {
        AD.toast('Fund your wallet with ' + money(account.reseller_price) + ' to become a reseller.', 'err');
        $('accounts').scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
    }
    action = type;
    if (type === 'reseller') {
        $('confirmTitle').textContent = 'Confirm Reseller';
        $('confirmText').textContent = 'Reseller fee: ' + money(account.reseller_price) + '. ' + money(account.reseller_fee) + ' will be removed from your wallet (your deposit fee is already counted).' + (account.account_type === 'api' ? ' Your API access will stop.' : '');
    } else {
        $('confirmTitle').textContent = 'Activate API';
        $('confirmText').textContent = account.account_type === 'reseller'
            ? 'API is free. Your reseller access will be removed and you must pay the fee again to get it back. Your wallet money stays.'
            : 'API is free. Enter your PIN to activate it.';
    }
    $('confirmSheet').hidden = false;
    $('pin').focus();
}

document.addEventListener('click', async (event) => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-close')) return close();
    if (target.dataset.copy) return AD.copy(target.dataset.copy);
    if (target.dataset.page) {
        const found = await fetch(target.dataset.page, { method: 'HEAD' }).then((r) => r.ok, () => false);
        if (found) window.location.href = target.dataset.page;
        else AD.toast('This page is not ready yet.', 'info');
        return;
    }
    const go = target.dataset.go;
    if (go === 'home') {
        close();
        window.scrollTo(0, 0);
    } else if (go === 'logout') {
        await supabase.auth.signOut({ scope: 'local' });
        leave();
    } else if (go) {
        ask(go);
    }
});

$('menuFab').addEventListener('click', () => { $('menuSheet').hidden = false; });

$('eyeBtn').addEventListener('click', () => {
    hidden = !hidden;
    try { localStorage.setItem('ad_hide', hidden ? '1' : '0'); } catch (e) {}
    drawBalance();
});

$('pin').addEventListener('input', () => { $('pin').value = $('pin').value.replace(/\D/g, ''); });

$('confirmForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const pin = $('pin').value;
    if (!/^\d{6}$/.test(pin)) return AD.toast('Enter your 6 digit PIN.', 'err');
    busy = true;
    AD.loader.show('Confirming');
    let data;
    try {
        data = await call({ action: action, pin: pin });
    } catch (e) {
        data = { success: false, message: 'No reply from server. Check your balance before trying again.' };
    }
    busy = false;
    $('pin').value = '';
    if (data.code === 401) return leave();
    if (data.success) close();
    AD.toast(data.message, data.success ? 'ok' : 'err');
    await load();
    AD.loader.hide();
});

await load();
