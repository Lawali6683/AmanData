import { supabase } from './client.js';
import { mountShell, showLoader, hideLoader, reveal, toast, escapeHtml, confirmDialog } from './uix.js';
import { requireSession } from './auth.js';
let Idc = null;

(function () {
    mountShell();
    showLoader();

    const $ = (s) => document.querySelector(s);
    const on = (s, name, fn) => { const n = $(s); if (n) n.addEventListener(name, fn); };
    const TABLE = 'worker_ids';
    const pdfCache = {};
    let view = 'home';
    let cur = '';
    let editing = '';
    let recs = [];
    let busy = false;

    function show(id) {
        view = id;
        ['home', 'letter', 'idapp'].forEach((x) => { $('#' + x).hidden = x !== id; });
        $('#fab').hidden = id === 'letter';
        window.scrollTo(0, 0);
    }

    async function snap(el, scale) {
        const canvas = await window.html2canvas(el, { scale: scale || 2, useCORS: true, backgroundColor: '#ffffff' });
        return canvas.toDataURL('image/jpeg', 0.95);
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
        $('#phName').textContent = '';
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
                if (r.error) throw new Error('Could not update: ' + r.error.message);
                row = r.data;
            } else {
                for (let i = 0; i < 4 && !row; i++) {
                    const r = await supabase.from(TABLE).insert(Object.assign({ code: genCode() }, v)).select().single();
                    if (!r.error) row = r.data;
                    else if (r.error.code !== '23505') throw new Error('Could not save: ' + r.error.message);
                }
                if (!row) throw new Error('Could not create a unique code. Try again.');
            }
            cur = row.code;
            delete pdfCache[cur];
            editing = '';
            $('#formc').hidden = true;
            $('#res').hidden = false;
            await showId(row);
            toast('Saved successfully.', 'ok');
        } catch (err) {
            toast(err.message || 'Something went wrong.', 'err');
        }
        hideLoader();
        busy = false;
    }

    async function getRow(code) {
        const q = await supabase.from(TABLE).select('*').eq('code', code).single();
        if (q.error || !q.data) throw new Error('Record not found.');
        return q.data;
    }

    async function showId(row) {
        Idc.injectIdStyles();
        const ceo = await Idc.loadCeo(supabase);
        const box = $('#idView');
        box.innerHTML = Idc.idMarkup(row, ceo);
        await Idc.idFinish(box, row);
        Idc.fitView(box);
    }

    async function pdfs(code) {
        if (pdfCache[code]) return pdfCache[code];
        Idc.injectIdStyles();
        const row = await getRow(code);
        const ceo = await Idc.loadCeo(supabase);
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:-4000px;top:0;width:900px';
        host.innerHTML = Idc.idMarkup(row, ceo);
        document.body.appendChild(host);
        try {
            await Idc.idFinish(host, row);
            const J = window.jspdf.jsPDF;
            const card = new J({ unit: 'mm', format: [86, 137] });
            card.addImage(await snap(host.querySelector('#front'), 3), 'JPEG', 0, 0, 86, 137);
            card.addPage([86, 137]);
            card.addImage(await snap(host.querySelector('#back'), 3), 'JPEG', 0, 0, 86, 137);
            const ag = host.querySelector('#agr');
            const agr = new J({ unit: 'mm', format: 'a4' });
            agr.addImage(await snap(ag, 3), 'JPEG', 0, 0, 210, Math.min(297, 210 * ag.offsetHeight / ag.offsetWidth));
            pdfCache[code] = { card: card, agr: agr };
        } finally {
            host.remove();
        }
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

    function viewPdf(code, which) {
        const win = window.open('', '_blank');
        return withLoader(async () => {
            const p = await pdfs(code);
            const url = p[which].output('bloburl');
            if (win) win.location.href = url; else window.location.href = url;
        });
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
            const r = await getRow(code);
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
        if (r.error) { $('#ovc').innerHTML = '<p style="padding:20px;color:#c62828">Could not load: ' + escapeHtml(r.error.message) + '</p>'; return; }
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
        withLoader(async () => { await showId(await getRow(code)); });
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
        if (r.error) return toast('Could not delete: ' + r.error.message, 'err');
        delete pdfCache[code];
        toast('Deleted.', 'ok');
        openRecs();
    }

    function bind() {
        on('#goLetter', 'click', (e) => { e.preventDefault(); show('letter'); });
        on('#goId', 'click', (e) => { e.preventDefault(); show('idapp'); });
        on('#goRecs', 'click', (e) => { e.preventDefault(); show('idapp'); openRecs(); });
        on('#btnBack', 'click', () => { if (view === 'home') window.location.href = 'admin.html'; else show('home'); });
        on('#sv', 'click', save);
        on('#cn', 'click', resetForm);
        on('#rNew', 'click', resetForm);
        on('#rPdf', 'click', () => dlPdf(cur));
        on('#rMail', 'click', () => mail(cur));
        on('#rShare', 'click', () => share(cur));
        on('#rViewId', 'click', () => viewPdf(cur, 'card'));
        on('#rViewAgr', 'click', () => viewPdf(cur, 'agr'));
        import('./letterhead.js?t=' + Date.now()).then((m) => m.initLetterhead()).catch((err) => toast('Letter form error: ' + (err && err.message), 'err'));
        on('#phBtn', 'click', () => $('#ph').click());
        on('#pv', 'click', () => $('#ph').click());
        on('#fab', 'click', openRecs);
        on('#ovx', 'click', closeOv);
        on('#ph', 'change', (e) => {
            const f = e.target.files[0];
            $('#phName').textContent = f ? f.name : '';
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
    }

    async function initialize() {
        try {
            const session = await requireSession({ anyUser: true });
            if (!session) return;
            Idc = await import('./idcard.js?t=' + Date.now());
            show('home');
            bind();
        } catch (err) {
            toast('Error: ' + (err && err.message ? err.message : 'Try again.'), 'err');
        } finally {
            reveal($('#appContainer'), 1200);
        }
    }

    initialize();
})();
