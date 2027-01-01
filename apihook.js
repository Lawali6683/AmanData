import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
let secret = '';
let busy = false;
let timer;

async function call(payload) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return window.location.replace('api.html#login');
    const res = await fetch('/api/portalhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: AbortSignal.timeout(30000)
    });
    return res.json();
}

function hide() {
    clearTimeout(timer);
    secret = '';
    $('hookSecret').textContent = 'amh_••••••••••••';
}

async function run(payload, done) {
    if (busy) return;
    busy = true;
    AD.loader.show('Please wait');
    try {
        const out = await call(payload);
        if (!out.success) AD.toast(out.message, 'err');
        else done(out);
    } catch (e) {
        AD.toast('Network problem. Please try again.', 'err');
    } finally {
        busy = false;
        AD.loader.hide();
    }
}

function pin() {
    const value = $('hookPin').value;
    if (/^\d{6}$/.test(value)) return value;
    AD.toast('Enter your 6 digit PIN.', 'err');
    $('hookPin').focus();
    return '';
}

function show(then) {
    const value = pin();
    if (!value) return;
    run({ action: 'secret', pin: value }, (out) => {
        secret = out.secret;
        $('hookSecret').textContent = secret;
        $('hookPin').value = '';
        clearTimeout(timer);
        timer = setTimeout(hide, 60000);
        if (then) then();
    });
}

$('hookPin').addEventListener('input', () => { $('hookPin').value = $('hookPin').value.replace(/\D/g, ''); });
$('hookForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const value = pin();
    if (!value) return;
    run({ action: 'save', url: $('hookUrl').value.trim(), pin: value }, (out) => {
        $('hookPin').value = '';
        AD.toast(out.message, 'ok');
    });
});
$('hookShow').addEventListener('click', () => (secret ? hide() : show()));
$('hookCopy').addEventListener('click', () => (secret ? AD.copy(secret) : show(() => AD.toast('Hash is now visible. Tap Copy hash again.', 'info'))));
$('hookTest').addEventListener('click', () => run({ action: 'test' }, (out) => AD.toast(out.message, 'ok')));
document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });

try {
    const out = await call({ action: 'info' });
    if (out.success && out.active) {
        $('hookUrl').value = out.url;
        $('hookPanel').hidden = false;
    }
} catch (e) {
    AD.toast('Could not load your webhook. Refresh the page.', 'err');
}
