import { $, money, value, phoneOk, plans, tiles, cards, waiting, reveal, digits, confirm } from './sellcore.js';

const NETWORKS = [{ key: 'mtn', name: 'MTN', logo: AD.logos.mtn }, { key: 'airtel', name: 'Airtel', logo: AD.logos.airtel }, { key: 'glo', name: 'Glo', logo: AD.logos.glo }, { key: '9mobile', name: '9mobile', logo: AD.logos['9mobile'] }];
let all = null;
let network = '';
let plan = null;

function draw() {
    cards($('plans'), (all[network] || []).map((p) => ({ id: p.plan_id, name: p.name, days: p.days, price: p.price })), (chosen) => {
        plan = chosen;
        $('total').textContent = chosen.name + ' - ' + money(chosen.price);
        reveal('form');
    });
}

tiles($('picks'), NETWORKS, async (key) => {
    network = key;
    plan = null;
    $('form').hidden = true;
    $('planStep').hidden = false;
    if (!all) {
        waiting($('plans'));
        try {
            all = await plans('data');
        } catch (e) {
            $('planStep').hidden = true;
            return AD.toast('Could not load prices. Tap the network again.', 'err');
        }
    }
    draw();
});

digits(['phone']);

$('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const phone = value('phone');
    if (!plan) return AD.toast('Choose a plan.', 'err');
    if (!phoneOk(phone)) return AD.toast('Enter a correct phone number.', 'err');
    confirm({ service: 'data', network: network, plan_id: plan.id, phone: phone }, [network.toUpperCase() + ' ' + plan.name, phone, 'You pay ' + money(plan.price)]);
});
