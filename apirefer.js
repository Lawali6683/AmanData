import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);

async function load() {
    try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) return window.location.replace('api.html#login');
        const res = await fetch('/api/portalrefer', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + data.session.access_token },
            cache: 'no-store',
            signal: AbortSignal.timeout(20000)
        });
        const out = await res.json();
        if (out.code === 401) return window.location.replace('api.html#login');
        if (!out.success) throw new Error(out.message);
        const link = 'https://amandata.com.ng/api.html?ref=' + out.code;
        $('count').textContent = out.referred;
        $('code').textContent = out.code;
        $('link').textContent = link;
        $('box').hidden = false;
        $('copyCode').onclick = () => AD.copy(out.code);
        $('copyLink').onclick = () => AD.copy(link);
        if (window.QRCode) new window.QRCode($('qr'), { text: link, width: 200, height: 200 });
        else $('qr').textContent = 'QR code could not load.';
    } catch (e) {
        AD.toast('Could not load your referral details. Refresh the page.', 'err');
    }
}

load();
