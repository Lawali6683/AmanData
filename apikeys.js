import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
const URLS = { test: 'https://amandata.com.ng/api/sambox', live: 'https://amandata.com.ng/api/v3' };
let info = null;
let shown = '';
let task = null;
let busy = false;
let timer;

async function call(payload) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return window.location.replace('api.html#login');
    const res = await fetch('/api/portalkeys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: AbortSignal.timeout(20000)
    });
    const out = await res.json();
    if (out.code === 401) window.location.replace('api.html#login');
    return out;
}

function hide() {
    clearTimeout(timer);
    shown = '';
    draw();
}

function reveal(key) {
    clearTimeout(timer);
    shown = key;
    timer = setTimeout(hide, 60000);
    draw();
}

function draw() {
    const mode = info.mode;
    $('badge').textContent = mode === 'live' ? 'LIVE' : mode === 'test' ? 'TEST MODE' : 'No key yet';
    $('keyPanel').hidden = !mode;
    $('urlPanel').hidden = !mode;
    $('testBtn').hidden = mode === 'test';
    $('liveBtn').hidden = mode === 'live';
    $('page').hidden = false;
    if (!mode) return;
    $('keyText').textContent = shown || info.masked;
    $('showBtn').innerHTML = shown ? '<i class="fa-solid fa-eye-slash"></i>Hide' : '<i class="fa-solid fa-eye"></i>Show';
    $('urlText').textContent = URLS[mode];
    $('example').textContent = 'curl -X POST ' + URLS[mode] + ' \\\n -H "Authorization: Bearer YOUR_KEY" \\\n -H "Content-Type: application/json" \\\n -d \'{"service":"data","network":"mtn","plan_id":"1","phone":"08012345678","reference":"order0001"}\'';
}

async function load() {
    try {
        const out = await call({ action: 'info' });
        if (!out.success) {
            if (out.code === 403) return window.location.replace('api.html#register');
            throw new Error(out.message);
        }
        info = out;
        draw();
    } catch (e) {
        AD.toast('Could not load your keys. Refresh the page.', 'err');
    }
}

function open(next) {
    task = next;
    const isPin = next.action === 'create';
    $('sheetTitle').textContent = next.title;
    $('sheetText').textContent = next.text;
    $('secretLabel').textContent = isPin ? 'Transaction PIN (6 digits)' : 'Login password';
    $('secret').inputMode = isPin ? 'numeric' : 'text';
    $('secret').value = '';
    $('sheet').hidden = false;
    $('secret').focus();
}

function askCreate(mode) {
    if (mode === 'live' && info.account_type !== 'api') return AD.toast('Activate your API account from the dashboard first.', 'info');
    const text = !info.mode
        ? 'A new ' + mode + ' key will be created.'
        : info.mode === 'live'
            ? (mode === 'test' ? 'Your live key will be deleted and your live integration will stop.' : 'Your old live key will stop working now.')
            : (mode === 'live' ? 'Your test key will be deleted. Live requests use real money.' : 'Your old test key will stop working.');
    open({ action: 'create', mode: mode, title: mode === 'live' ? 'Live key' : 'Test key', text: text });
}

function askReveal(then) {
    open({ action: 'reveal', then: then, title: 'Confirm it is you', text: 'Enter your login password.' });
}

const copy = () => AD.copy(shown);

$('testBtn').addEventListener('click', () => askCreate('test'));
$('liveBtn').addEventListener('click', () => askCreate('live'));
$('newBtn').addEventListener('click', () => askCreate(info.mode));
$('showBtn').addEventListener('click', () => (shown ? hide() : askReveal()));
$('copyKey').addEventListener('click', () => (shown ? copy() : askReveal(() => AD.toast('Key is now visible. Tap Copy key again.', 'info'))));
$('copyUrl').addEventListener('click', () => AD.copy(URLS[info.mode]));
$('cancel').addEventListener('click', () => { if (!busy) $('sheet').hidden = true; });

$('sheetForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const secret = $('secret').value;
    if (busy || !secret) return;
    busy = true;
    AD.loader.show('Please wait');
    try {
        const payload = task.action === 'create' ? { action: 'create', mode: task.mode, pin: secret } : { action: 'reveal', password: secret };
        const out = await call(payload);
        if (!out.success) {
            AD.toast(out.message, 'err');
        } else {
            $('sheet').hidden = true;
            if (task.action === 'create') {
                await load();
                AD.toast(out.message, 'ok');
            }
            reveal(out.key);
            if (task.then) task.then();
        }
    } catch (e) {
        AD.toast('Network problem. Please try again.', 'err');
    } finally {
        $('secret').value = '';
        busy = false;
        AD.loader.hide();
    }
});

document.addEventListener('visibilitychange', () => { if (document.hidden && shown) hide(); });

await load();
