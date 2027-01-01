import { supabase } from './supabase.js';

const form = document.getElementById('forgotForm');
const input = document.getElementById('email');
const button = form.querySelector('[type="submit"]');

button.disabled = false;

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = input.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        AD.toast('Enter a valid email address.', 'err');
        return;
    }
    button.disabled = true;
    AD.loader.show('Sending reset link');
    try {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/reset.html' });
        if (error) throw error;
        form.hidden = true;
        document.getElementById('openMail').hidden = false;
        document.getElementById('note').textContent = 'If this email has an account, a reset link is on its way. Check your spam folder too.';
        AD.toast('Request sent. Check your email.', 'ok');
    } catch (err) {
        button.disabled = false;
        AD.toast('Could not send the link. Please wait a moment and try again.', 'err');
    } finally {
        AD.loader.hide();
    }
});
