import { toast, showLoader, hideLoader } from './uix.js';
import { supabase } from './client.js';
let loadCeo, saveCeo;
let DEFAULT_CEO = {};

const B = {
    name: 'AmanData', short: 'AmanData', prefix: 'AMD',
    about: 'provides data, airtime, electricity bill and TV subscription services through its mobile app',
    site: 'https://amandata.com.ng', web: 'www.amandata.com.ng', email: 'amandataapp@gmail.com',
    address: 'No 11 in front of 100 Housing Estate, Gusau, Zamfara State, Nigeria.',
    phone: '0706 073 9494', store: 'Google Play Store & App Store: AmanData',
    logo: 'https://i.imgur.com/uJFl6m8.png', sign: 'https://i.imgur.com/Nr2DIEi.png', stamp: 'https://i.imgur.com/L3zmCG6.png',
    signer: 'Gazali Samaila', title: 'CEO, AmanData',
    top: 184, bottom: 150, foot: 130
};

const TPL = [
    { id: 'blank', label: 'Blank letter', subject: '', body: '' },
    { id: 'induction', label: 'Induction and orientation', subject: 'Induction and Orientation Welcome',
      body: 'I am pleased to welcome you to {org}. Following your acceptance, you are invited to our induction and orientation programme, where you will be introduced to our mission, values, working standards and the people you will work with.\n\nDuring the induction you will learn how we deliver quality, protect customer data and support one another. Please bring a valid means of identification.\n\nWe believe you will grow with us, and we look forward to working with you. Welcome to the family.' },
    { id: 'partner', label: 'Partnership and collaboration', subject: 'Proposal for Partnership and Collaboration',
      body: '{org} writes to propose a working partnership with you. We are based in Gusau, Zamfara State, and we believe that combining our strengths will create value for both parties and for the communities we serve.\n\nWe would like to discuss areas of cooperation, shared responsibilities and a clear timeline, all documented in a written agreement.\n\nPlease let us know your availability. We look forward to a long and successful collaboration.' },
    { id: 'job', label: 'Employment offer', subject: 'Offer of Employment',
      body: 'Following your application and interview, we are pleased to offer you a position at {org}. Your role, duties, working hours and remuneration will be as agreed and set out in your employment terms.\n\nThis offer is subject to the acceptance of our rules and the submission of the required documents. Kindly confirm your acceptance in writing within seven (7) days of receiving this letter.\n\nWe are delighted to have you on our team.' },
    { id: 'invite', label: 'Invitation', subject: 'Invitation',
      body: '{org} is pleased to invite you to our upcoming programme.\n\nVenue, date and time: [add details here].\n\nYour presence will be highly valued. Kindly confirm your attendance by contacting us on the number shown on this letter.' },
    { id: 'intro', label: 'Letter of introduction', subject: 'Letter of Introduction',
      body: '{org} {about}. We are based in Gusau, Zamfara State, Nigeria, and we serve customers across the country.\n\nWe write to introduce ourselves and to explore how we can support you. We would be glad to arrange a meeting at your convenience.\n\nThank you for your time and consideration.' }
];

const ICONS = {
    mail: 'M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
    phone: 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z',
    pin: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z',
    app: 'M17 1H7c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-2-2-2zm0 18H7V5h10v14z'
};

let CEO = {};
let saveTimer = null;
const S = { sign: { url: '', on: true, custom: false }, stamp: { url: '', on: true, custom: false }, refEdited: false, blob: null, name: 'letter.pdf' };
const $ = (id) => document.getElementById(id);
const esc = (v) => { const d = document.createElement('div'); d.textContent = String(v == null ? '' : v); return d.innerHTML; };
const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const assetUrl = (k) => S[k].url || B[k];

function icon(name, color, size) {
    const s = size || 14;
    if (name === 'globe') return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="' + color + '" stroke-width="2"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>';
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '"><path fill="' + color + '" d="' + ICONS[name] + '"/></svg>';
}

function makeRef() {
    const d = new Date();
    const r = Math.random().toString(36).slice(2, 6).toUpperCase();
    return B.prefix + '/' + d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + r;
}

function countWords() {
    const n = ($('lbody').value.trim().match(/\S+/g) || []).length;
    $('count').textContent = n + (n === 1 ? ' word' : ' words');
}

function paintAssets() {
    document.querySelectorAll('#lhForm .asset').forEach((row) => {
        const k = row.dataset.kind;
        const img = row.querySelector('.th img');
        img.style.display = '';
        img.onerror = () => { img.style.display = 'none'; };
        img.src = assetUrl(k);
        row.querySelector('input[type=text]').value = S[k].custom && S[k].url.indexOf('data:') !== 0 ? S[k].url : '';
    });
}

function shrinkImage(file) {
    return new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onerror = rej;
        fr.onload = () => {
            const im = new Image();
            im.onerror = rej;
            im.onload = () => {
                const r = Math.min(1, 800 / Math.max(im.width, im.height));
                const c = document.createElement('canvas');
                c.width = Math.round(im.width * r);
                c.height = Math.round(im.height * r);
                c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
                res(c.toDataURL('image/png'));
            };
            im.src = fr.result;
        };
        fr.readAsDataURL(file);
    });
}

async function uploadToImgur(base64) {
    const res = await fetch('https://api.imgur.com/3/image', {
        method: 'POST',
        headers: { Authorization: 'Client-ID 5acf7eff9c91660' },
        body: new URLSearchParams({ image: base64, type: 'base64' })
    });
    const data = await res.json();
    if (!data || !data.success || !data.data || !data.data.link) throw new Error('upload failed');
    return String(data.data.link).replace('http://', 'https://');
}

function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
        const clean = (u) => (u && u.indexOf('data:') === 0 ? '' : u);
        const cfg = {
            signer: $('signer').value.trim() || DEFAULT_CEO.signer,
            title: $('signerTitle').value.trim() || DEFAULT_CEO.title,
            signUrl: clean(S.sign.url) || DEFAULT_CEO.signUrl,
            stampUrl: clean(S.stamp.url) || DEFAULT_CEO.stampUrl,
            signOn: S.sign.on,
            stampOn: S.stamp.on
        };
        const ok = await saveCeo(supabase, cfg);
        if (ok) { CEO = cfg; toast('Saved. Used on every letter, ID and agreement until you change it.', 'ok'); }
        else toast('Could not save the default. Run supabase.sql again in Supabase.', 'err');
    }, 700);
}

function applySaved(c) {
    CEO = c;
    $('signer').value = c.signer;
    $('signerTitle').value = c.title;
    S.sign = { url: c.signUrl === DEFAULT_CEO.signUrl ? '' : c.signUrl, on: c.signOn !== false, custom: c.signUrl !== DEFAULT_CEO.signUrl };
    S.stamp = { url: c.stampUrl === DEFAULT_CEO.stampUrl ? '' : c.stampUrl, on: c.stampOn !== false, custom: c.stampUrl !== DEFAULT_CEO.stampUrl };
    document.querySelectorAll('#lhForm .asset').forEach((r) => { r.querySelector('.sw input').checked = S[r.dataset.kind].on; });
    paintAssets();
}

function bindAssets() {
    document.querySelectorAll('#lhForm .asset').forEach((row) => {
        const k = row.dataset.kind;
        const file = row.querySelector('input[type=file]');
        const link = row.querySelector('input[type=text]');
        row.querySelector('[data-up]').addEventListener('click', () => file.click());
        row.querySelector('[data-reset]').addEventListener('click', () => { S[k] = { url: '', on: S[k].on, custom: false }; paintAssets(); persist(); });
        row.querySelector('.sw input').addEventListener('change', (e) => { S[k].on = e.target.checked; persist(); });
        link.addEventListener('change', () => {
            const v = link.value.trim();
            if (!v) { S[k].url = ''; S[k].custom = false; paintAssets(); persist(); return; }
            if (!/^https:\/\//i.test(v)) { toast('The link must start with https://', 'err'); paintAssets(); return; }
            S[k].url = v;
            S[k].custom = true;
            paintAssets();
            persist();
        });
        file.addEventListener('change', async () => {
            const f = file.files[0];
            file.value = '';
            if (!f) return;
            if (!/^image\//.test(f.type)) { toast('Please choose an image.', 'err'); return; }
            const btn = row.querySelector('[data-up]');
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
            let dataUrl = '';
            try {
                dataUrl = await shrinkImage(f);
                S[k].url = await uploadToImgur(dataUrl.split(',')[1]);
                S[k].custom = true;
                toast('Image uploaded and saved.', 'ok');
            } catch (e) {
                if (dataUrl) { S[k].url = dataUrl; S[k].custom = true; toast('Upload failed. Image used for this letter only.', 'err'); }
                else toast('Please try a different image.', 'err');
            }
            btn.innerHTML = '<i class="fa-solid fa-camera"></i>';
            paintAssets();
            persist();
        });
    });
}

function headerHtml() {
    return '<div class="hd"><img class="lg" src="' + B.logo + '" crossorigin="anonymous"><div class="ht"><b>AMANDATA</b>CAC RC 9713385<br>Clean Data. Pure Insight.</div><i class="ac"></i></div>';
}

function footerHtml(qr) {
    const li = (n, t) => '<div>' + icon(n, '#fff', 14) + '<span>' + esc(t) + '</span></div>';
    return '<div class="ft"><i class="ac"></i><div class="fl">' + li('mail', B.email) + li('globe', B.web) + li('app', B.store) + li('phone', B.phone) + li('pin', B.address) + '</div><div class="qr"><img src="' + qr + '">SCAN TO VISIT</div></div>';
}

function parseBlocks(body) {
    const paras = body.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
    const marker = /^([-*\u2022]|\d+[.)])\s+/;
    return paras.map((p) => {
        const single = p.indexOf('\n') === -1;
        if (single && marker.test(p)) return { t: 'li', x: p.replace(marker, '') };
        const head = single && p.length <= 60 && !/[.,;:!?]$/.test(p);
        return { t: head ? 'h' : 'p', x: p };
    });
}

function waitImages(el) {
    return Promise.all(Array.from(el.querySelectorAll('img')).map((img) => img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })));
}

function build(opts) {
    const stage = $('stage');
    stage.innerHTML = '';
    const q = window.qrcode(0, 'M');
    q.addData(B.site);
    q.make();
    const qr = q.createDataURL(6, 1);
    const multi = opts.recipients.length > 1;
    const SHRINK = [];
    for (let z = 9.5; z <= 13.01; z += 0.5) SHRINK.push(z);
    const N = opts.maxPages;

    function letter(rc, idx, fs) {
        const pages = [];
        const ref = multi ? opts.ref + '-' + String(idx + 1).padStart(2, '0') : opts.ref;
        const name = rc || 'Sir/Madam';
        const lh = fs >= 13.5 ? 1.62 : (fs >= 11.5 ? 1.52 : 1.42);
        const ik = Math.min(1.25, fs / 13.5);
        let cur = null;

        const newPage = (first) => {
            const el = document.createElement('div');
            el.className = 'lh-page';
            el.innerHTML = headerHtml() + '<div class="lh-body" style="top:' + B.top + 'px;bottom:' + B.bottom + 'px;font-size:' + fs + 'px;line-height:' + lh + ';--ik:' + ik + '"></div>' + footerHtml(qr) + '<div class="lh-pn" style="bottom:' + (B.foot + 6) + 'px"></div>';
            stage.appendChild(el);
            const p = { el: el, body: el.querySelector('.lh-body') };
            pages.push(p);
            if (!first) p.body.insertAdjacentHTML('beforeend', '<div class="lh-chead">' + esc(ref) + ' &middot; continued</div>');
            return p;
        };
        const over = () => cur.body.scrollHeight > cur.body.clientHeight + 1;
        const turn = () => {
            cur.el.insertAdjacentHTML('beforeend', '<div class="lh-cont" style="bottom:' + (B.foot + 6) + 'px">Continued on next page &rarr;</div>');
            cur = newPage(false);
        };
        const put = (html, cls) => {
            const d = document.createElement('div');
            d.className = cls || '';
            d.innerHTML = html;
            cur.body.appendChild(d);
            if (over() && cur.body.children.length > 1) { cur.body.removeChild(d); turn(); cur.body.appendChild(d); }
        };
        const text = (t) => {
            let rest = t;
            while (rest.length) {
                const el = document.createElement('div');
                el.className = 'lh-p';
                el.textContent = rest;
                cur.body.appendChild(el);
                if (!over()) return;
                const parts = rest.split(/(\s+)/);
                let lo = 0, hi = parts.length;
                while (lo < hi) {
                    const mid = (lo + hi + 1) >> 1;
                    el.textContent = parts.slice(0, mid).join('');
                    if (over()) hi = mid - 1; else lo = mid;
                }
                if (lo === 0) {
                    if (cur.body.children.length <= 2) { el.textContent = rest; return; }
                    cur.body.removeChild(el);
                    turn();
                    continue;
                }
                el.textContent = parts.slice(0, lo).join('').replace(/\s+$/, '');
                rest = parts.slice(lo).join('').replace(/^\s+/, '');
                turn();
            }
        };

        cur = newPage(true);
        put('<span>Ref: ' + esc(ref) + '</span><span>Date: ' + esc(opts.date) + '</span>', 'lh-meta');
        const rb = [];
        if (rc) rb.push('<b>' + esc(rc) + '</b>');
        if (opts.rTitle) rb.push(esc(opts.rTitle));
        if (opts.rAddr) rb.push(esc(opts.rAddr));
        if (rb.length) put(rb.join('<br>'), 'lh-rc');
        if (opts.subject) put(esc(opts.subject), 'lh-sub');
        put('Dear ' + esc(name) + ',', 'lh-p');

        const body = opts.body.replace(/\{name\}/g, name).replace(/\{org\}/g, B.name).replace(/\{about\}/g, B.about).replace(/\{signer\}/g, opts.signer);
        parseBlocks(body).forEach((b) => {
            if (b.t === 'h') put(esc(b.x), 'lh-h');
            else if (b.t === 'li') put('<span class="lh-bl">&bull;</span><span>' + esc(b.x) + '</span>', 'lh-li');
            else text(b.x);
        });

        const sg = S.sign.on ? '<img src="' + esc(assetUrl('sign')) + '" crossorigin="anonymous" onerror="this.remove()">' : '<div style="height:50px"></div>';
        const st = S.stamp.on ? '<img src="' + esc(assetUrl('stamp')) + '" crossorigin="anonymous" onerror="this.remove()">' : '';
        const cl = document.createElement('div');
        cl.className = 'lh-close';
        cl.innerHTML = '<div style="margin-bottom:6px">' + (rc ? 'Yours sincerely,' : 'Yours faithfully,') + '</div><div class="lh-sg"><div class="lh-sgl">' + sg + '<div class="lh-ln"></div><b>' + esc(opts.signer) + '</b><div style="font-size:.88em">' + esc(opts.signerTitle) + '</div></div><div class="lh-sgr"><div class="dt">Date: ' + esc(opts.date) + '</div>' + st + '</div></div>';
        cur.body.appendChild(cl);
        if (over() && cur.body.children.length > 1) {
            cur.body.removeChild(cl);
            const last = cur.body.lastElementChild;
            const carry = (cur.body.children.length > 2 && last && last.className === 'lh-p') ? last : null;
            if (carry) cur.body.removeChild(carry);
            turn();
            if (carry) cur.body.appendChild(carry);
            cur.body.appendChild(cl);
        }
        pages.forEach((p, i) => { p.el.querySelector('.lh-pn').textContent = (multi ? name + ' \u00B7 ' : '') + 'Page ' + (i + 1) + ' of ' + pages.length; });
        return pages;
    }

    const drop = (list) => list.forEach((p) => p.el.remove());
    let all = [];
    opts.recipients.forEach((rc, idx) => {
        let best = letter(rc, idx, 13.5);
        let used = 13.5;
        if (best.length > N) {
            drop(best);
            const smallest = letter(rc, idx, SHRINK[0]);
            if (smallest.length > N) { const err = new Error('too long'); err.needed = smallest.length; throw err; }
            best = smallest;
            used = SHRINK[0];
            let lo = 0, hi = SHRINK.length - 1;
            while (lo < hi) {
                const mid = (lo + hi + 1) >> 1;
                const t = letter(rc, idx, SHRINK[mid]);
                if (t.length <= N) { drop(best); best = t; used = SHRINK[mid]; lo = mid; } else { drop(t); hi = mid - 1; }
            }
        }
        opts.used.push(used);
        all = all.concat(best);
    });
    return all;
}

function showPreview(pages) {
    const box = $('pagesBox');
    box.innerHTML = '';
    const scale = Math.min(1, Math.min(window.innerWidth - 32, 760) / 794);
    pages.forEach((p) => {
        const w = document.createElement('div');
        w.className = 'pw';
        w.style.width = Math.round(794 * scale) + 'px';
        w.style.height = Math.round(1123 * scale) + 'px';
        const inner = document.createElement('div');
        inner.className = 'inner';
        inner.style.transform = 'scale(' + scale + ')';
        const c = p.el.cloneNode(true);
        c.style.position = 'relative';
        inner.appendChild(c);
        w.appendChild(inner);
        box.appendChild(w);
    });
}

async function makePdf(pages) {
    const pdf = new window.jspdf.jsPDF('p', 'mm', 'a4');
    for (let i = 0; i < pages.length; i++) {
        await waitImages(pages[i].el);
        const canvas = await window.html2canvas(pages[i].el, { scale: pages.length > 4 ? 2 : 3, useCORS: true, backgroundColor: '#ffffff', width: 794, height: 1123 });
        if (i > 0) pdf.addPage('a4', 'p');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, 297);
    }
    return pdf.output('blob');
}

async function generate() {
    const body = $('lbody').value.trim();
    if (!body) { toast('Please write or paste your letter text first.', 'err'); return; }
    let recipients = $('rcpt').value.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!recipients.length) recipients = [''];
    const opts = {
        recipients: recipients, rTitle: $('rTitle').value.trim(), rAddr: $('rAddr').value.trim(),
        subject: $('subject').value.trim(), body: body, ref: $('lref').value.trim() || makeRef(),
        maxPages: parseInt($('maxPages').value, 10) || 3, used: [], date: today(),
        signer: $('signer').value.trim() || CEO.signer, signerTitle: $('signerTitle').value.trim() || CEO.title
    };
    $('genBtn').disabled = true;
    showLoader();
    try {
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        const pages = build(opts);
        await Promise.all(pages.map((p) => waitImages(p.el)));
        S.blob = await makePdf(pages);
        S.name = 'AmanData-Letter-' + opts.ref.replace(/[^A-Za-z0-9-]+/g, '-') + '.pdf';
        showPreview(pages);
        let info = pages.length + (pages.length === 1 ? ' page' : ' pages') + ' \u2022 AmanData letterhead' + (recipients.length > 1 ? ' \u2022 ' + recipients.length + ' letters' : '');
        if (Math.min.apply(null, opts.used) < 13.5) info += ' \u2022 text size reduced to fit ' + opts.maxPages + (opts.maxPages === 1 ? ' page' : ' pages');
        $('resInfo').textContent = info;
        $('lhForm').hidden = true;
        $('lhResult').hidden = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
        if (e && e.needed) toast('This text needs at least ' + e.needed + ' pages. Choose more pages or shorten the text.', 'err');
        else toast('Could not create the letter. Check your connection and try again.', 'err');
    }
    hideLoader();
    $('genBtn').disabled = false;
}

function download() {
    if (!S.blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(S.blob);
    a.download = S.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

async function share() {
    if (!S.blob) return;
    const file = new File([S.blob], S.name, { type: 'application/pdf' });
    try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Letter from AmanData' });
        else { download(); toast('Sharing is not supported here. The PDF was downloaded.', 'ok'); }
    } catch (e) {}
}

function newLetter() {
    ['rcpt', 'rTitle', 'rAddr', 'subject', 'lbody'].forEach((id) => { $(id).value = ''; });
    $('tpl').value = 'blank';
    $('signer').value = CEO.signer;
    $('signerTitle').value = CEO.title;
    S.refEdited = false;
    $('lref').value = makeRef();
    $('ldate').value = today() + ' (automatic)';
    S.blob = null;
    $('stage').innerHTML = '';
    $('pagesBox').innerHTML = '';
    countWords();
    $('lhResult').hidden = true;
    $('lhForm').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

export async function initLetterhead() {
    const m = await import('./idcard.js?t=' + Date.now());
    loadCeo = m.loadCeo;
    saveCeo = m.saveCeo;
    DEFAULT_CEO = m.DEFAULT_CEO;
    CEO = Object.assign({}, DEFAULT_CEO);
    TPL.forEach((t) => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.label; $('tpl').appendChild(o); });
    $('signer').value = CEO.signer;
    $('signerTitle').value = CEO.title;
    $('lref').value = makeRef();
    $('ldate').value = today() + ' (automatic)';
    $('tpl').addEventListener('change', function () {
        const t = TPL.filter((x) => x.id === this.value)[0];
        if (!t) return;
        $('subject').value = t.subject;
        $('lbody').value = t.body;
        countWords();
    });
    $('lbody').addEventListener('input', countWords);
    $('lref').addEventListener('input', () => { S.refEdited = true; });
    $('genBtn').addEventListener('click', generate);
    $('dlBtn').addEventListener('click', download);
    $('shareBtn').addEventListener('click', share);
    $('viewBtn').addEventListener('click', () => {
        if (!S.blob) return;
        const url = URL.createObjectURL(S.blob);
        if (!window.open(url, '_blank')) window.location.href = url;
    });
    $('editBtn').addEventListener('click', () => { $('lhResult').hidden = true; $('lhForm').hidden = false; window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('newBtn').addEventListener('click', newLetter);
    $('signer').addEventListener('change', persist);
    $('signerTitle').addEventListener('change', persist);
    bindAssets();
    paintAssets();
    countWords();
    loadCeo(supabase).then(applySaved);
}
