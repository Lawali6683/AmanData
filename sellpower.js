import { $, money, value, phoneOk, plans, waiting, reveal, digits, confirm } from './sellcore.js';

const SHARE = 0.5;
const round2 = (n) => Math.round(n * 100) / 100;
let list = [];
let extra = {};
let disco = null;
let type = 'prepaid';

function charge(amount) {
    const rule = extra[disco.disco];
    if (!rule) return null;
    if (!(rule.value > 0)) return 0;
    const full = rule.mode === 'fixed' ? round2(rule.value) : round2((amount * rule.value) / 100);
    return round2(full * SHARE);
}

function total() {
    const amount = Number(value('amount'));
    if (!disco || !(amount > 0)) return ($('total').textContent = '');
    const fee = charge(amount);
    $('total').textContent = fee === null ? money(amount) + ' plus any service charge' : 'You pay ' + money(amount + fee);
}

function draw() {
    $('discos').onclick = null;
    $('discos').innerHTML = list.length
        ? list.map((d) => {
            const logo = extra[d.disco] && extra[d.disco].logo;
            return '<button type="button" class="disco" data-id="' + AD.esc(d.disco) + '"><span class="disco-logo">' + (logo ? '<img src="' + AD.esc(logo) + '" alt="">' : '<i class="fa-solid fa-bolt"></i>') + '</span><span><b>' + AD.esc(d.name) + '</b><small>Prepaid &amp; Postpaid</small></span><i class="fa-solid fa-chevron-right"></i></button>';
        }).join('')
        : '<p class="none">Nothing available right now.</p>';
}

async function logos() {
    try {
        const res = await fetch('/api/catalog?type=electricity', { signal: AbortSignal.timeout(15000) });
        const data = await res.json();
        (data.discos || []).forEach((d) => { extra[String(d.plan_id)] = d; });
    } catch (e) {
        extra = {};
    }
}

async function load() {
    waiting($('discos'));
    try {
        const [found] = await Promise.all([plans('electricity'), logos()]);
        list = found.filter((d) => !extra[d.disco] || extra[d.disco].enabled !== false);
        draw();
    } catch (e) {
        $('discos').innerHTML = '<button type="button" class="btn btn-line wide" id="retry">Try again</button>';
        $('retry').addEventListener('click', load);
        AD.toast('Could not load the companies.', 'err');
    }
}

$('discos').addEventListener('click', (event) => {
    const button = event.target.closest('[data-id]');
    if (!button) return;
    disco = list.find((d) => d.disco === button.dataset.id);
    $('pickedName').textContent = disco.name;
    $('discos').hidden = true;
    total();
    reveal('form');
});

$('change').addEventListener('click', () => {
    disco = null;
    $('form').hidden = true;
    $('discos').hidden = false;
});

$('types').addEventListener('click', (event) => {
    const button = event.target.closest('[data-type]');
    if (!button) return;
    type = button.dataset.type;
    $('types').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === button));
});

digits(['phone', 'meter', 'amount']);
$('amount').addEventListener('input', total);

$('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const phone = value('phone');
    const meter = value('meter');
    const amount = Number(value('amount'));
    if (!disco) return AD.toast('Choose a company.', 'err');
    if (!/^\d{6,20}$/.test(meter)) return AD.toast('Enter a correct meter number.', 'err');
    if (!Number.isInteger(amount) || amount < 500 || amount > 500000) return AD.toast('Amount must be 500 to 500,000.', 'err');
    if (phone && !phoneOk(phone)) return AD.toast('The phone number is not correct.', 'err');
    const payload = { service: 'electricity', disco: disco.disco, meter: meter, meter_type: type, amount: amount };
    if (phone) payload.phone = phone;
    confirm(payload, [disco.name, type + ' meter ' + meter, $('total').textContent]);
});

load();
