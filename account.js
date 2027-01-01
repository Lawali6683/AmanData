import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
const loginForm = $('loginForm');
const registerForm = $('registerForm');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DASHBOARD = 'resellerdash.html';
let busy = false;

const rules = {
    business_name: (v) => v.trim().length >= 2 || 'Enter your business name',
    full_name: (v) => /^[\p{L} .'-]{3,60}$/u.test(v.trim()) || 'Enter your full name using letters',
    phone: (v) => /^0\d{10}$/.test(v) || 'Enter 11 digits, for example 08012345678',
    email: (v) => EMAIL.test(v.trim()) || 'Enter a valid email address',
    pin: (v) => (/^\d{6}$/.test(v) && !/^(\d)\1{5}$/.test(v) && v !== '123456') || 'Use 6 digits that are hard to guess',
    referral: (v) => v === '' || /^[A-Za-z0-9]{6,12}$/.test(v) || 'This code is not correct',
    gender: (v) => v !== '' || 'Select your gender',
    password: (v) => v.length >= 8 || 'Use 8 characters or more',
    confirm: (v) => (v !== '' && v === $('password').value) || 'Passwords do not match'
};

function mark(id, result) {
    const field = $(id).closest('.field');
    const empty = result === true && $(id).value === '';
    field.classList.toggle('good', result === true && !empty);
    field.classList.toggle('bad', result !== true);
    field.querySelector('.hint').textContent = result === true ? (empty ? '' : 'Looks good') : result;
    return result === true;
}

const check = (id) => mark(id, rules[id]($(id).value));

function show(tab) {
    const register = tab === 'register';
    registerForm.hidden = !register;
    loginForm.hidden = register;
    $('tabRegister').classList.toggle('on', register);
    $('tabLogin').classList.toggle('on', !register);
    $('title').textContent = register ? 'Create your account' : 'Welcome back';
}

function remember() {
    try { localStorage.setItem('ad_member', '1'); } catch (e) {}
}

function isMember() {
    try { return localStorage.getItem('ad_member') === '1'; } catch (e) { return false; }
}

async function signIn(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
        const wrong = error && /invalid login/i.test(error.message);
        AD.toast(wrong ? 'Email or password is incorrect.' : 'Login failed. Please try again.', 'err');
        return false;
    }
    if (!data.user.app_metadata.portal) {
        await supabase.auth.signOut({ scope: 'local' });
        show('register');
        $('email').value = email;
        AD.toast('Complete this form once, using your current password.', 'info');
        return false;
    }
    remember();
    AD.toast('Login successful.', 'ok');
    window.location.replace(DASHBOARD);
    return true;
}

async function run(text, task) {
    if (busy) return;
    busy = true;
    AD.loader.show(text);
    try {
        await task();
    } catch (e) {
        AD.toast('Network problem. Please check your connection and try again.', 'err');
    } finally {
        busy = false;
        AD.loader.hide();
    }
}

loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const email = $('login_email').value.trim().toLowerCase();
    const password = $('login_password').value;
    const okEmail = mark('login_email', EMAIL.test(email) || 'Enter a valid email address');
    const okPassword = mark('login_password', password !== '' || 'Enter your password');
    if (okEmail && okPassword) run('Signing you in', () => signIn(email, password));
});

registerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const bad = Object.keys(rules).filter((id) => !check(id));
    if (bad.length) {
        $(bad[0]).focus();
        AD.toast('Please correct the fields marked in red.', 'err');
        return;
    }
    run('Creating your account', async () => {
        const body = {};
        Object.keys(rules).forEach((id) => { if (id !== 'confirm') body[id] = $(id).value; });
        const res = await fetch('/api/registerapi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(40000)
        });
        const data = await res.json();
        if (!data.success) {
            if (data.field && rules[data.field]) mark(data.field, data.message);
            AD.toast(data.message, 'err');
            return;
        }
        remember();
        AD.toast(data.message, 'ok');
        if (!(await signIn(body.email.trim().toLowerCase(), body.password))) show('login');
    });
});

Object.keys(rules).forEach((id) => {
    $(id).addEventListener(id === 'gender' ? 'change' : 'blur', () => check(id));
});

['phone', 'pin'].forEach((id) => {
    $(id).addEventListener('input', () => { $(id).value = $(id).value.replace(/\D/g, ''); });
});

document.querySelectorAll('.eye').forEach((eye) => {
    eye.addEventListener('click', () => {
        const input = eye.parentNode.querySelector('input');
        const reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        eye.innerHTML = '<i class="fa-solid ' + (reveal ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
    });
});

$('tabLogin').addEventListener('click', () => show('login'));
$('tabRegister').addEventListener('click', () => show('register'));
window.addEventListener('hashchange', () => show(location.hash === '#register' ? 'register' : 'login'));

const code = (new URLSearchParams(location.search).get('ref') || '').trim().toUpperCase();
const hasCode = /^[A-Z0-9]{6,12}$/.test(code);
if (hasCode) {
    $('referral').value = code;
    $('referral').readOnly = true;
} else {
    $('referral').addEventListener('focus', async () => {
        if ($('referral').value || !navigator.clipboard || !navigator.clipboard.readText) return;
        try {
            const text = (await navigator.clipboard.readText()).trim().toUpperCase();
            if (/^AD[A-Z2-9]{8}$/.test(text) && !$('referral').value) $('referral').value = text;
        } catch (e) {}
    }, { once: true });
}

show(location.hash === '#register' || (location.hash !== '#login' && (hasCode || !isMember())) ? 'register' : 'login');
document.querySelectorAll('[type="submit"]').forEach((button) => { button.disabled = false; });

const { data } = await supabase.auth.getSession();
if (!busy && data.session && data.session.user.app_metadata.portal) window.location.replace(DASHBOARD);
