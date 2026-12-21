import { supabase } from './client.js';
import { mountShell, showLoader, hideLoader, reveal, toast, escapeHtml, confirmDialog } from './uix.js';
import { requireSession } from './auth.js';

(function () {
    mountShell();
    showLoader();

    const $ = (s) => document.querySelector(s);
    const on = (s, name, fn) => { const n = $(s); if (n) n.addEventListener(name, fn); };
    const TABLE = 'worker_ids';
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const DEF = '<p>Date: ' + date + '</p><br><p>The Manager,<br>.....................................</p><br><p><b>SUBJECT: ..........................................</b></p><br><p>Dear Sir/Madam,</p><br><p>Write your letter here.</p><br><p>Yours faithfully,</p>';
    const pdfCache = {};
    let view = 'home';
    let cur = '';
    let editing = '';
    let recs = [];
    let busy = false;

    function show(id) {
        view = id;
        ['home', 'letter', 'idapp'].forEach((x) => { $('#' + x).hidden = x !== id; });
        $('#fab').hidden = id !== 'idapp';
        window.scrollTo(0, 0);
        fit();
    }

    function fit() {
        const sh = $('#sheet');
        const z = Math.min(1, ($('#sw').clientWidth - 24) / 794);
        sh.style.transform = z < 1 ? 'scale(' + z + ')' : '';
        $('#sw').style.height = z < 1 && !$('#letter').hidden ? (1123 * z + 24) + 'px' : '';
    }

    async function snap(el, scale) {
        const canvas = await window.html2canvas(el, { scale: scale || 2, useCORS: true, backgroundColor: '#ffffff' });
        return canvas.toDataURL('image/jpeg', 0.95);
    }

    async function letterPdf() {
        const sh = $('#sheet');
        const keep = sh.style.transform;
        sh.style.transform = '';
        const full = !$('#full').hidden;
        const parent = sh.parentNode;
        if (full) document.body.appendChild(sh);
        const img = await snap(sh, 2);
        if (full) parent.appendChild(sh);
        sh.style.transform = keep;
        const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
        pdf.addImage(img, 'JPEG', 0, 0, 210, 297);
        pdf.save('AmanData-Letter.pdf');
    }

    function viewLetter() {
        const sh = $('#sheet');
        sh.style.transform = '';
        $('#fc').appendChild(sh);
        $('#full').hidden = false;
        const z = Math.min(1, (window.innerWidth - 28) / 794);
        sh.style.transform = z < 1 ? 'scale(' + z + ')' : '';
        $('#fc').style.cssText = 'height:' + (1123 * z) + 'px;width:' + (794 * z) + 'px;margin:0 auto';
    }

    function closeFull() {
        $('#sw').appendChild($('#sheet'));
        $('#full').hidden = true;
        fit();
    }

    function editLetter() {
        const b = $('#body');
        const onNow = !b.classList.contains('ed');
        b.classList.toggle('ed', onNow);
        b.contentEditable = onNow;
        $('#lEdit').textContent = onNow ? 'Done' : 'Edit';
        if (onNow) b.focus();
    }

    async function newLetter() {
        const ok = await confirmDialog({ title: 'New letter', html: 'Start a new blank letter?', okLabel: 'Yes', noLabel: 'Cancel' });
        if (ok) $('#body').innerHTML = DEF;
    }

    async function uploadToImgur(file) {
        const base64 = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1]);
            reader.readAsDataURL(file);
        });
        const res = await fetch('https://api.imgur.com/3/image', {
            method: 'POST',
            headers: { Authorization: 'Client-ID 5acf7eff9c91660' },
            body: new URLSearchParams({ image: base64, type: 'base64' })
        });
        const data = await res.json();
        if (!data.success) throw new Error('Image upload failed.');
        return data.data.link;
    }

    const titleCase = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s\-'])([a-z])/g, (m, a, b) => a + b.toUpperCase());
    const genCode = () => 'AMD-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n % 31]).join('');

    function resetForm() {
        editing = '';
        cur = '';
        ['fn', 'ad', 'pn', 'em', 'po'].forEach((i) => { $('#' + i).value = ''; });
        $('#ph').value = '';
        $('#pv').style.backgroundImage = '';
        $('#pv').innerHTML = '<i class="fa-solid fa-camera"></i>';
        $('#ft').textContent = 'New Worker ID';
        $('#sv').textContent = 'Create ID & Agreement';
        $('#cn').hidden = true;
        $('#formc').hidden = false;
        $('#res').hidden = true;
        closeOv();
    }

    async function save() {
        if (busy) return;
        const file = $('#ph').files[0];
        const v = {
            full_name: titleCase($('#fn').value),
            address: titleCase($('#ad').value),
            phone: $('#pn').value.trim(),
            email: $('#em').value.trim().toLowerCase(),
            position: titleCase($('#po').value),
            gender: $('#ge').value
        };
        if (!v.full_name || !v.phone || !v.email || !v.position || !v.address) return toast('Please fill all fields.', 'err');
        if (!/^\S+@\S+\.\S+$/.test(v.email)) return toast('Enter a valid email address.', 'err');
        if (!editing && !file) return toast('Please upload a photo.', 'err');
        busy = true;
        showLoader();
        try {
            if (file) v.photo_url = await uploadToImgur(file);
            let row = null;
            if (editing) {
                const r = await supabase.from(TABLE).update(v).eq('code', editing).select().single();
                if (r.error) throw new Error('Could not update. Try again.');
                row = r.data;
            } else {
                for (let i = 0; i < 4 && !row; i++) {
                    const r = await supabase.from(TABLE).insert(Object.assign({ code: genCode() }, v)).select().single();
                    if (!r.error) row = r.data;
                    else if (r.error.code !== '23505') throw new Error('Could not save. Check your admin access.');
                }
                if (!row) throw new Error('Could not create a unique code. Try again.');
            }
            cur = row.code;
            delete pdfCache[cur];
            editing = '';
            $('#formc').hidden = true;
            $('#res').hidden = false;
            $('#frm').src = '/id?code=' + cur + '&embed=1&t=' + Date.now();
            toast('Saved successfully.', 'ok');
        } catch (err) {
            toast(err.message || 'Something went wrong.', 'err');
        }
        hideLoader();
        busy = false;
    }

    function frame(code) {
        return new Promise((resolve, reject) => {
            const f = document.createElement('iframe');
            f.src = '/id?code=' + code + '&embed=1&t=' + Date.now();
            f.style.cssText = 'position:fixed;left:-3000px;top:0;width:900px;height:1600px;border:0';
            f.onload = () => {
                let n = 0;
                const t = setInterval(() => {
                    if (f.contentWindow.__ready) { clearInterval(t); resolve(f); }
                    else if (++n > 100) { clearInterval(t); f.remove(); reject(new Error('Timeout')); }
                }, 150);
            };
            document.body.appendChild(f);
        });
    }

    async function pdfs(code) {
        if (pdfCache[code]) return pdfCache[code];
        const f = await frame(code);
        const d = f.contentDocument;
        const J = window.jspdf.jsPDF;
        const card = new J({ unit: 'mm', format: [86, 137] });
        card.addImage(await snap(d.querySelector('#front'), 3), 'JPEG', 0, 0, 86, 137);
        card.addPage([86, 137]);
        card.addImage(await snap(d.querySelector('#back'), 3), 'JPEG', 0, 0, 86, 137);
        const ag = d.querySelector('#agr');
        const agr = new J({ unit: 'mm', format: 'a4' });
        agr.addImage(await snap(ag, 2), 'JPEG', 0, 0, 210, Math.min(297, 210 * ag.offsetHeight / ag.offsetWidth));
        f.remove();
        pdfCache[code] = { card: card, agr: agr };
        return pdfCache[code];
    }

    async function withLoader(fn) {
        if (busy) return;
        busy = true;
        showLoader();
        try { await fn(); } catch (err) { toast('Could not complete: ' + (err.message || 'error'), 'err'); }
        hideLoader();
        busy = false;
    }

    function dlPdf(code) {
        return withLoader(async () => {
            const p = await pdfs(code);
            p.card.save('AmanData-ID-' + code + '.pdf');
            setTimeout(() => p.agr.save('AmanData-Agreement-' + code + '.pdf'), 600);
        });
    }

    async function pdfFiles(code) {
        const p = await pdfs(code);
        return [
            new File([p.card.output('blob')], 'AmanData-ID-' + code + '.pdf', { type: 'application/pdf' }),
            new File([p.agr.output('blob')], 'AmanData-Agreement-' + code + '.pdf', { type: 'application/pdf' })
        ];
    }

    function share(code) {
        return withLoader(async () => {
            const fs = await pdfFiles(code);
            if (navigator.canShare && navigator.canShare({ files: fs })) await navigator.share({ files: fs, title: 'AmanData Worker ID' });
            else {
                await navigator.clipboard.writeText(location.origin + '/id?code=' + code);
                toast('Verification link copied.', 'ok');
            }
        });
    }

    function mail(code) {
        return withLoader(async () => {
            let r = recs.find((x) => x.code === code);
            if (!r) {
                const q = await supabase.from(TABLE).select('*').eq('code', code).single();
                r = q.data;
            }
            if (!r || !r.email) throw new Error('Worker email not found.');
            const sub = 'Your AmanData Worker ID and Agreement';
            const body = 'Dear ' + r.full_name + ',\n\nWelcome to AmanData. Attached are your worker ID card and your agreement (PDF).\n\nVerify your ID: ' + location.origin + '/id?code=' + r.code + '\n\nAmanData - Clean Data. Pure Insight.\nwww.amandata.com.ng | 0706 073 9494';
            const fs = await pdfFiles(code);
            if (navigator.canShare && navigator.canShare({ files: fs })) {
                await navigator.share({ files: fs, title: sub, text: body });
                return;
            }
            fs.forEach((f, i) => setTimeout(() => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(f);
                a.download = f.name;
                a.click();
            }, i * 600));
            toast('PDFs downloaded. Attach them in Gmail.', 'ok');
            setTimeout(() => { window.location.href = 'mailto:' + r.email + '?subject=' + encodeURIComponent(sub) + '&body=' + encodeURIComponent(body); }, 1500);
        });
    }

    function closeOv() { $('#ov').hidden = true; }

    async function openRecs() {
        $('#ov').hidden = false;
        $('#ovc').innerHTML = '<p style="padding:20px">Loading...</p>';
        const r = await supabase.from(TABLE).select('*').order('created_at', { ascending: false });
        if (r.error) { $('#ovc').innerHTML = '<p style="padding:20px;color:#c62828">Could not load. Check your admin access.</p>'; return; }
        recs = r.data || [];
        if (!recs.length) { $('#ovc').innerHTML = '<p style="padding:20px">No IDs registered yet.</p>'; return; }
        $('#ovc').innerHTML = '<h3 style="margin:6px 0 14px">Registered IDs (' + recs.length + ')</h3>' + recs.map((x) =>
            '<div class="rec"><img src="' + escapeHtml(x.photo_url) + '"><div class="i"><b>' + escapeHtml(x.full_name) + '</b>' + escapeHtml(x.position) + '<br>' + escapeHtml(x.code) + '</div>' +
            '<div class="a" data-c="' + escapeHtml(x.code) + '"><button class="sb" data-a="view">View</button><button class="sb o" data-a="edit">Edit</button><button class="sb g" data-a="mail">Email</button><button class="sb r" data-a="del">Delete</button></div></div>'
        ).join('');
    }

    function viewRec(code) {
        cur = code;
        closeOv();
        $('#formc').hidden = true;
        $('#res').hidden = false;
        $('#frm').src = '/id?code=' + code + '&embed=1&t=' + Date.now();
        window.scrollTo(0, 0);
    }

    function editRec(code) {
        const r = recs.find((x) => x.code === code);
        if (!r) return;
        editing = code;
        closeOv();
        $('#res').hidden = true;
        $('#formc').hidden = false;
        $('#fn').value = r.full_name;
        $('#ad').value = r.address || '';
        $('#pn').value = r.phone || '';
        $('#em').value = r.email || '';
        $('#po').value = r.position || '';
        $('#ge').value = r.gender || 'Male';
        $('#pv').style.backgroundImage = 'url(' + r.photo_url + ')';
        $('#pv').innerHTML = '';
        $('#ph').value = '';
        $('#ft').textContent = 'Edit ' + r.code;
        $('#sv').textContent = 'Save changes';
        $('#cn').hidden = false;
        window.scrollTo(0, 0);
    }

    async function delRec(code) {
        const ok = await confirmDialog({ title: 'Delete ID', html: 'Delete <strong>' + escapeHtml(code) + '</strong> permanently from the database?', okLabel: 'Yes, delete', noLabel: 'Cancel' });
        if (!ok) return;
        showLoader();
        const r = await supabase.from(TABLE).delete().eq('code', code);
        hideLoader();
        if (r.error) return toast('Could not delete.', 'err');
        delete pdfCache[code];
        toast('Deleted.', 'ok');
        openRecs();
    }

    function bind() {
        $('#body').innerHTML = DEF;
        new window.QRCode($('#lqr'), { text: 'https://amandata.com.ng', width: 160, height: 160, colorDark: '#031642', colorLight: '#ffffff' });
        on('#goLetter', 'click', (e) => { e.preventDefault(); show('letter'); });
        on('#goId', 'click', (e) => { e.preventDefault(); show('idapp'); });
        on('#btnBack', 'click', () => { if (view === 'home') window.location.href = 'admin.html'; else show('home'); });
        on('#lPdf', 'click', letterPdf);
        on('#fPdf', 'click', letterPdf);
        on('#lView', 'click', viewLetter);
        on('#fClose', 'click', closeFull);
        on('#lEdit', 'click', editLetter);
        on('#lNew', 'click', newLetter);
        on('#sv', 'click', save);
        on('#cn', 'click', resetForm);
        on('#rNew', 'click', resetForm);
        on('#rPdf', 'click', () => dlPdf(cur));
        on('#rMail', 'click', () => mail(cur));
        on('#rShare', 'click', () => share(cur));
        on('#fab', 'click', openRecs);
        on('#ovx', 'click', closeOv);
        on('#ph', 'change', (e) => {
            const f = e.target.files[0];
            if (!f) return;
            $('#pv').style.backgroundImage = 'url(' + URL.createObjectURL(f) + ')';
            $('#pv').innerHTML = '';
        });
        on('#ovc', 'click', (e) => {
            const b = e.target.closest('button[data-a]');
            if (!b) return;
            const code = b.parentNode.getAttribute('data-c');
            const a = b.getAttribute('data-a');
            if (a === 'view') viewRec(code);
            else if (a === 'edit') editRec(code);
            else if (a === 'mail') mail(code);
            else if (a === 'del') delRec(code);
        });
        window.addEventListener('resize', fit);
    }

    async function initialize() {
        try {
            const session = await requireSession();
            if (!session) return;
            bind();
            show('home');
        } catch (err) {
            toast('Something went wrong. Try again.', 'err');
        } finally {
            reveal($('#appContainer'), 1200);
        }
    }

    initialize();
})();
