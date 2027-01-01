import { $, money, value, phoneOk, tiles, reveal, digits, confirm } from './sellcore.js';

const NETWORKS = [{ key: 'mtn', name: 'MTN', logo: AD.logos.mtn }, { key: 'airtel', name: 'Airtel', logo: AD.logos.airtel }, { key: 'glo', name: 'Glo', logo: AD.logos.glo }, { key: '9mobile', name: '9mobile', logo: AD.logos['9mobile'] }];
let network = '';

const total = () => { $('total').textContent = Number(value('amount')) > 0 ? 'You pay ' + money(value('amount')) : ''; };

tiles($('picks'), NETWORKS, (key) => {
    network = key;
    reveal('form');
});

digits(['phone', 'amount']);
$('amount').addEventListener('input', total);

$('quick').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    $('amount').value = button.textContent;
    total();
});

$('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const phone = value('phone');
    const amount = Number(value('amount'));
    if (!Number.isInteger(amount) || amount < 50 || amount > 50000) return AD.toast('Amount must be 50 to 50,000.', 'err');
    if (!phoneOk(phone)) return AD.toast('Enter a correct phone number.', 'err');
    confirm({ service: 'airtime', network: network, amount: amount, phone: phone }, [network.toUpperCase() + ' airtime', phone, 'You pay ' + money(amount)]);
});
