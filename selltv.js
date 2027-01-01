import { $, money, value, phoneOk, plans, tiles, cards, waiting, reveal, digits, confirm } from './sellcore.js';

const CABLES = [{ key: 'DSTV', name: 'DStv', logo: AD.logos.dstv }, { key: 'GOTV', name: 'GOtv', logo: AD.logos.gotv }, { key: 'STARTIMES', name: 'StarTimes', logo: AD.logos.startimes }];
let all = null;
let provider = '';
let plan = null;

tiles($('picks'), CABLES, async (key) => {
    provider = key;
    plan = null;
    $('form').hidden = true;
    $('planStep').hidden = false;
    if (!all) {
        waiting($('plans'));
        try {
            all = await plans('tv');
        } catch (e) {
            $('planStep').hidden = true;
            return AD.toast('Could not load prices. Tap the provider again.', 'err');
        }
    }
    cards($('plans'), (all[provider] || []).map((p) => ({ id: p.plan_id, name: p.name, price: p.price })), (chosen) => {
        plan = chosen;
        $('total').textContent = chosen.name + ' - ' + money(chosen.price);
        reveal('form');
    });
});

digits(['phone', 'iuc']);

$('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const phone = value('phone');
    const iuc = value('iuc');
    if (!plan) return AD.toast('Choose a package.', 'err');
    if (!/^\d{10}$/.test(iuc)) return AD.toast('The IUC number must be 10 digits.', 'err');
    if (phone && !phoneOk(phone)) return AD.toast('The phone number is not correct.', 'err');
    const payload = { service: 'tv', provider: provider, plan_id: plan.id, iuc: iuc };
    if (phone) payload.phone = phone;
    confirm(payload, [provider + ' ' + plan.name, 'IUC ' + iuc, 'You pay ' + money(plan.price)]);
});
