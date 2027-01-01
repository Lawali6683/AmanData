import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
const money = (n) => '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let busy = false;
let verified = '';

async function call(payload) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return window.location.replace('api.html#login');
    const res = await fetch('/api/portalwithdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: AbortSignal.timeout(40000)
    });
    const out = await res.json();
    if (out.code === 401) window.location.replace('api.html#login');
    return out;
}

async function load() {
    try {
        const out = await call({ action: 'overview' });
        if (!out.success) throw new Error(out.message);
        $('balance').textContent = money(out.balance);
        $('waitBox').hidden = !out.pending;
        $('form').hidden = out.pending;
        $('history').innerHTML = out.history.length
            ? out.history.map((w) => '<div class="receipt"><span><b>' + money(w.amount) + '</b><br>' + AD.esc(w.bank_name) + ' · ' + AD.esc(w.account_number) + '<br><small>' + AD.esc(new Date(w.created_at).toLocaleString('en-GB', { timeZone: 'Africa/Lagos' })) + '</small></span><span class="chip">' + AD.esc(w.status) + '</span></div>').join('')
            : '<p>No withdrawals yet.</p>';
    } catch (e) {
        AD.toast('Could not load your withdrawals. Refresh the page.', 'err');
    }
}

async function loadBanks() {
    try {
        const out = await call({ action: 'banks' });
        if (!out.success) throw new Error(out.message);
        $('bank').innerHTML = '<option value="">Choose bank</option>' + out.banks.map((b) => '<option value="' + AD.esc(b.code) + '">' + AD.esc(b.name) + '</option>').join('');
    } catch (e) {
        AD.toast('Could not load banks. Refresh the page.', 'err');
    }
}

async function verify() {
    const account = $('account').value;
    const bank = $('bank').value;
    const key = bank + ':' + account;
    if (!bank || account.length !== 10) {
        verified = '';
        $('accountName').textContent = '';
        return;
    }
    if (key === verified) return;
    verified = key;
    $('accountName').textContent = 'Checking account';
    try {
        const out = await call({ action: 'verify', bank_code: bank, account_number: account });
        if (verified !== key) return;
        $('accountName').textContent = out.success ? out.account_name : out.message;
        if (!out.success) verified = '';
    } catch (e) {
        verified = '';
        $('accountName').textContent = 'Could not check this account.';
    }
}

['amount', 'account', 'pin'].forEach((id) => $(id).addEventListener('input', () => { $(id).value = $(id).value.replace(/\D/g, ''); }));
$('amount').addEventListener('input', () => {
    const amount = Number($('amount').value);
    $('total').textContent = amount > 0 ? 'You will receive ' + money(amount - Math.round(amount) / 100) : '';
});
$('account').addEventListener('input', verify);
$('bank').addEventListener('change', verify);

$('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const payload = { action: 'request', amount: Number($('amount').value), bank_code: $('bank').value, account_number: $('account').value, pin: $('pin').value };
    if (!(payload.amount > 0)) return AD.toast('Enter the amount.', 'err');
    if (!payload.bank_code) return AD.toast('Choose your bank.', 'err');
    if (!/^\d{10}$/.test(payload.account_number)) return AD.toast('Enter a 10 digit account number.', 'err');
    if (!/^\d{6}$/.test(payload.pin)) return AD.toast('Enter your 6 digit PIN.', 'err');
    busy = true;
    AD.loader.show('Sending request');
    try {
        const out = await call(payload);
        AD.toast(out.message, out.success ? 'ok' : 'err');
    } catch (e) {
        AD.toast('No reply from server. Check your history before trying again.', 'err');
    }
    $('pin').value = '';
    await load();
    busy = false;
    AD.loader.hide();
});

load();
loadBanks();
