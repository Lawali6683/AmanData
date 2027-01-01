import { $, money, value, phoneOk, plans, tiles, cards, waiting, reveal, digits, confirm } from './sellcore.js';

const EXAMS = [{ key: 'waec', name: 'WAEC', logo: AD.logos.waec }, { key: 'neco', name: 'NECO', logo: AD.logos.neco }, { key: 'nabteb', name: 'NABTEB', logo: AD.logos.nabteb }, { key: 'jamb', name: 'JAMB', logo: AD.logos.jamb }];
let all = null;
let exam = '';
let item = null;

const quantity = () => (item && item.profile ? 1 : Number(value('quantity') || 1));
const total = () => { $('total').textContent = item && quantity() > 0 ? 'You pay ' + money(item.price * quantity()) : ''; };

tiles($('picks'), EXAMS, async (key) => {
    exam = key;
    item = null;
    $('form').hidden = true;
    $('planStep').hidden = false;
    if (!all) {
        waiting($('plans'));
        try {
            all = await plans('exam');
        } catch (e) {
            $('planStep').hidden = true;
            return AD.toast('Could not load prices. Tap the exam again.', 'err');
        }
    }
    cards($('plans'), (all[exam] || []).map((p) => ({ id: p.exam_id, name: p.name, price: p.price, profile: p.profile })), (chosen) => {
        item = chosen;
        $('profileField').hidden = !chosen.profile;
        $('quantityField').hidden = Boolean(chosen.profile);
        total();
        reveal('form');
    });
});

digits(['phone', 'quantity', 'profile']);
$('quantity').addEventListener('input', total);

$('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const phone = value('phone');
    if (!item) return AD.toast('Choose a pin.', 'err');
    if (phone && !phoneOk(phone)) return AD.toast('The phone number is not correct.', 'err');
    const payload = { service: 'exam', exam: exam, exam_id: item.id };
    if (phone) payload.phone = phone;
    const lines = [item.name];
    if (item.profile) {
        if (!/^\d{10}$/.test(value('profile'))) return AD.toast('Enter the 10 digit profile code.', 'err');
        payload.profile_code = value('profile');
        lines.push('Profile code ' + payload.profile_code);
    } else {
        if (!Number.isInteger(quantity()) || quantity() < 1 || quantity() > 10) return AD.toast('Quantity must be 1 to 10.', 'err');
        payload.quantity = quantity();
        lines.push('Quantity ' + payload.quantity);
    }
    confirm(payload, lines.concat('You pay ' + money(item.price * quantity())));
});
