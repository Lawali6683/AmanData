import { supabase } from './supabase.js';

export const $ = (id) => document.getElementById(id);
export const money = (n) => '₦' + Number(n).toLocaleString('en-NG', { maximumFractionDigits: 2 });
export const phoneOk = (v) => /^(0\d{10}|234\d{10})$/.test(v);
export const value = (id) => ($(id) ? $(id).value.trim() : '');
let order = null;
let busy = false;

async function session() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) window.location.replace('api.html#login');
    return data.session;
}

async function call(url, payload) {
    const current = await session();
    if (!current) return { success: false, code: 401 };
    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + current.access_token },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: AbortSignal.timeout(60000)
    });
    const out = await res.json();
    if (out.code === 401) window.location.replace('api.html#login');
    return out;
}

export async function plans(of) {
    const out = await call('/api/resell', { service: 'plans', of: of });
    if (!out.success) throw new Error(out.message);
    return out.plans;
}

async function account() {
    try {
        const out = await call('/api/portal', { action: 'overview' });
        if (!out.success) throw new Error(out.message);
        if (out.account_type !== 'reseller') return window.location.replace('resellerdash.html');
        $('who').textContent = out.full_name || out.business_name;
        $('balance').textContent = '₦' + Number(out.balance).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    } catch (e) {
        AD.toast('Could not load your wallet. Refresh the page.', 'err');
    }
}

export function tiles(box, list, pick) {
    box.innerHTML = list.map((t) => '<button type="button" class="tile-pick" data-key="' + AD.esc(t.key) + '" aria-label="' + AD.esc(t.name) + '" aria-pressed="false"><span><img src="' + AD.esc(t.logo) + '" alt="' + AD.esc(t.name) + '"></span><i class="fa-solid fa-check"></i></button>').join('');
    box.addEventListener('click', (event) => {
        const button = event.target.closest('[data-key]');
        if (!button) return;
        box.querySelectorAll('[data-key]').forEach((b) => {
            b.classList.toggle('on', b === button);
            b.setAttribute('aria-pressed', String(b === button));
        });
        pick(button.dataset.key);
    });
}

export function cards(box, list, pick) {
    box.innerHTML = list.length
        ? list.map((p) => '<button type="button" class="plan" data-id="' + AD.esc(p.id) + '"><b>' + AD.esc(p.name) + '</b>' + (p.days ? '<small><i class="fa-regular fa-clock"></i> ' + AD.esc(p.days) + '</small>' : '') + '<span>' + money(p.price) + '</span></button>').join('')
        : '<p class="none">Nothing available right now.</p>';
    box.onclick = (event) => {
        const button = event.target.closest('[data-id]');
        if (!button) return;
        box.querySelectorAll('.plan').forEach((b) => b.classList.toggle('on', b === button));
        pick(list.find((p) => String(p.id) === button.dataset.id));
    };
}

export const waiting = (box) => {
    box.onclick = null;
    box.innerHTML = '<p class="none"><i class="fa-solid fa-spinner fa-spin"></i> Loading prices</p>';
};

export function reveal(id) {
    $(id).hidden = false;
    $(id).scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function digits(ids) {
    ids.forEach((id) => $(id).addEventListener('input', () => { $(id).value = $(id).value.replace(/\D/g, ''); }));
}

export function confirm(payload, lines) {
    order = payload;
    $('summary').textContent = lines.concat('Check the number well before you pay.').join('\n');
    $('pin').value = '';
    $('sheet').hidden = false;
    $('pin').focus();
}

function referenceFor(payload) {
    const key = 'ad_order_' + JSON.stringify(payload);
    let id = '';
    try { id = sessionStorage.getItem(key) || ''; } catch (e) {}
    if (!id) id = crypto.randomUUID().replace(/-/g, '');
    try { sessionStorage.setItem(key, id); } catch (e) {}
    return { key: key, id: id };
}

function show(out) {
    const extra = [];
    (out.pins || []).forEach((p) => extra.push([p.serial ? 'PIN (serial ' + p.serial + ')' : 'PIN', p.pin]));
    if (out.token) extra.push(['Token', out.token]);
    if (out.units) extra.push(['Units', out.units]);
    const state = out.status === 'success' ? ['Successful', 'fa-circle-check'] : out.status === 'pending' ? ['Pending', 'fa-clock'] : ['Failed', 'fa-circle-xmark'];
    const box = $('result');
    box.className = 'outcome ' + (out.status || 'failed');
    box.innerHTML = '<i class="fa-solid ' + state[1] + '"></i><h2>' + state[0] + '</h2><p>' + AD.esc(out.message) + '</p>' + extra.map((e) => '<div class="receipt"><span>' + AD.esc(e[0]) + '<br><b>' + AD.esc(e[1]) + '</b></span><button type="button" class="icon-btn" data-copy="' + AD.esc(e[1]) + '" aria-label="Copy"><i class="fa-regular fa-copy"></i></button></div>').join('');
    reveal('result');
}

$('cancel').addEventListener('click', () => { if (!busy) $('sheet').hidden = true; });
digits(['pin']);

$('pinForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const pin = $('pin').value;
    if (busy || !order) return;
    if (!/^\d{6}$/.test(pin)) return AD.toast('Enter your 6 digit PIN.', 'err');
    busy = true;
    AD.loader.show('Processing');
    const reference = referenceFor(order);
    let out;
    try {
        out = await call('/api/resell', Object.assign({}, order, { reference: reference.id, pin: pin }));
    } catch (e) {
        out = { success: false, status: 'pending', message: 'No reply from server. Check your balance. Buying this same order again will not charge you twice.' };
    }
    $('pin').value = '';
    $('sheet').hidden = true;
    if (out.status !== 'pending') {
        try { sessionStorage.removeItem(reference.key); } catch (e) {}
    }
    show(out);
    AD.toast(out.message, out.status === 'success' ? 'ok' : out.status === 'pending' ? 'info' : 'err');
    await account();
    busy = false;
    AD.loader.hide();
});

$('result').addEventListener('click', (event) => {
    const button = event.target.closest('[data-copy]');
    if (button) AD.copy(button.dataset.copy);
});

account();
