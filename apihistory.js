import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
const money = (n) => '₦' + Number(n).toLocaleString('en-NG', { maximumFractionDigits: 2 });
const when = (date) => new Date(date).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const row = (t) => '<div class="receipt"><span>' + AD.esc(t.title) + '<br><small>' + AD.esc(when(t.created_at)) + '</small></span><b>' + money(t.amount) + '</b></div>';
let history = null;

async function load() {
    try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return window.location.replace('api.html#login');
        const res = await fetch('/api/portalhistory', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + data.session.access_token },
            cache: 'no-store',
            signal: AbortSignal.timeout(40000)
        });
        const out = await res.json();
        if (out.code === 401) return window.location.replace('api.html#login');
        if (!out.success) throw new Error(out.message);
        history = out;
        $('sales').textContent = out.sales;
        ['profit', 'referral', 'deposits', 'withdrawals'].forEach((key) => { $(key).textContent = money(out[key]); });
        $('days').innerHTML = out.days.map((d) => '<section class="panel"><h2>' + d.name + '</h2><p>' + d.count + ' sales · Profit ' + money(d.profit) + '</p>' + d.items.map(row).join('') + '</section>').join('');
    } catch (e) {
        AD.toast('Could not load your history. Refresh the page.', 'err');
    }
}

$('allBtn').addEventListener('click', () => {
    if (!history) return AD.toast('History is still loading.', 'info');
    $('all').innerHTML = '<h2>Successful data sends</h2>' + (history.data.length ? history.data.map(row).join('') : '<p>No data sent yet.</p>');
    $('all').hidden = false;
    $('all').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

load();
