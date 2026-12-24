import { escapeHtml } from './uix.js';

export const DEFAULT_CEO = {
    signer: 'Gazali Samaila',
    title: 'CEO, AmanData',
    signUrl: 'https://i.imgur.com/Nr2DIEi.png',
    stampUrl: 'https://i.imgur.com/L3zmCG6.png',
    signOn: true,
    stampOn: true
};

const FOUNDER = { name: 'Cormd Haruna Lawali', title: 'IDT CEO, Founder AmanData', signUrl: 'https://i.imgur.com/rk8LSnd.png' };
const A = { logo: 'https://i.imgur.com/uJFl6m8.png' };
const CSS = `.idv{display:flex;flex-direction:column;align-items:center;gap:20px;width:100%}
.idv .banner{width:100%;max-width:794px;padding:14px 18px;border-radius:12px;font-weight:700;text-align:center;color:#fff}
.idv .ok{background:linear-gradient(90deg,#0a3fbf,#00a6e8)}
.idv .bad{background:#c62828}
.idv .row{display:flex;gap:20px;flex-wrap:wrap;justify-content:center}
.idv .card{width:320px;height:510px;border-radius:20px;overflow:hidden;position:relative;box-shadow:0 14px 34px rgba(3,22,66,.35);font-family:Segoe UI,Roboto,Arial,sans-serif}
.idv .card small{display:block;font-size:8px;letter-spacing:2px;font-weight:700;opacity:.75}
.idv .f{background:linear-gradient(165deg,#020f33 0%,#0a2f8f 58%,#0b78e0 100%);color:#fff}
.idv .f .gl{position:absolute;left:0;top:0;width:320px;height:510px}
.idv .f .tp{position:absolute;left:22px;right:22px;top:22px;display:flex;justify-content:space-between;align-items:center}
.idv .f .lgo{height:38px;max-width:190px;object-fit:contain}
.idv .chip{width:40px;height:30px;border-radius:7px;background:linear-gradient(135deg,#eaf3ff,#8fb8ff);position:relative;box-shadow:0 0 12px rgba(0,212,255,.55)}
.idv .chip i{position:absolute;left:0;right:0;height:1px;background:rgba(3,22,66,.45)}
.idv .chip i:nth-child(1){top:9px}
.idv .chip i:nth-child(2){top:15px}
.idv .chip i:nth-child(3){top:21px}
.idv .pf{position:absolute;left:76px;top:86px;width:168px;height:188px;border-radius:30px;padding:4px;background:linear-gradient(135deg,#00d4ff,#ffffff 45%,#0a3fbf);box-shadow:0 0 28px rgba(0,212,255,.55)}
.idv .pfi{width:100%;height:100%;border-radius:26px;overflow:hidden;background:#cfe0ff}
.idv .pfi img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.idv .cb{position:absolute;width:20px;height:20px;border:3px solid #00d4ff}
.idv .c1{left:-9px;top:-9px;border-right:0;border-bottom:0;border-radius:12px 0 0 0}
.idv .c2{right:-9px;top:-9px;border-left:0;border-bottom:0;border-radius:0 12px 0 0}
.idv .c3{left:-9px;bottom:-9px;border-right:0;border-top:0;border-radius:0 0 0 12px}
.idv .c4{right:-9px;bottom:-9px;border-left:0;border-top:0;border-radius:0 0 12px 0}
.idv .seal{position:absolute;left:206px;top:238px;width:62px;height:62px;border-radius:50%;background:linear-gradient(135deg,#ff6ec7,#7873f5 30%,#4adede 55%,#aef359 80%,#ffd36e);border:3px solid #fff;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#031642;box-shadow:0 4px 14px rgba(0,0,0,.45)}
.idv .seal b{font-size:22px;line-height:1}
.idv .seal small{font-size:6.5px;font-weight:800;letter-spacing:1px;opacity:1}
.idv .f .nm{position:absolute;left:14px;right:14px;top:300px;text-align:center;font-size:21px;line-height:1.1;font-weight:800;text-transform:uppercase;letter-spacing:.5px;max-height:48px;overflow:hidden}
.idv .f .ps{position:absolute;left:30px;right:30px;top:346px;text-align:center;background:linear-gradient(90deg,#00b8f0,#0a3fbf);padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700;letter-spacing:2.5px;text-transform:uppercase;box-shadow:0 4px 14px rgba(0,184,240,.4)}
.idv .f .cd{position:absolute;left:22px;right:22px;top:386px;height:50px;border-radius:12px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3);text-align:center;padding-top:7px}
.idv .f .cd b{display:block;font:700 19px 'Courier New',monospace;letter-spacing:3px;color:#7fe9ff;margin-top:2px}
.idv .f .vd{position:absolute;left:22px;right:22px;top:446px;display:flex;justify-content:space-between;text-align:center}
.idv .f .vd b{font-size:11px;font-weight:700}
.idv .f .vd .on{color:#5dff9d}
.idv .f .vd .off{color:#ff7a7a}
.idv .f .mc{position:absolute;left:0;right:0;bottom:0;height:24px;background:#020a22;font-size:7.5px;line-height:24px;font-weight:700;letter-spacing:2px;text-align:center;color:#6fd8ff;overflow:hidden;white-space:nowrap}
.idv .b{background:#f4f8ff;color:#0b1b3a}
.idv .b .th{position:absolute;left:0;right:0;top:0;height:64px;background:linear-gradient(100deg,#020f33,#0a3fbf);display:flex;align-items:center;justify-content:space-between;padding:0 20px}
.idv .b .th img{height:34px}
.idv .b .th span{font-size:8px;font-weight:700;letter-spacing:2px;color:#7fe9ff;text-align:right;line-height:1.5}
.idv .b .tt{position:absolute;left:22px;right:22px;top:76px}
.idv .b h3{font-size:11px;font-weight:800;letter-spacing:2.5px;color:#0a3fbf;margin-bottom:6px}
.idv .b ol{font-size:9.4px;line-height:1.45;color:#33415f;margin-left:14px}
.idv .b li{margin-bottom:3px}
.idv .b .bc{position:absolute;left:22px;right:22px;top:272px;height:44px}
.idv .b .bc svg{display:block;width:100%;height:100%}
.idv .b .bt{position:absolute;left:0;right:0;top:319px;text-align:center;font:700 11px 'Courier New',monospace;letter-spacing:3px}
.idv .b .ln{position:absolute;left:22px;right:22px;top:342px;height:2px;background:linear-gradient(90deg,#00d4ff,#0a3fbf)}
.idv .b .qrb{position:absolute;left:22px;top:354px;width:104px;text-align:center;font-size:8px;font-weight:700;color:#0a3fbf}
.idv .qr{display:flex;justify-content:center;margin-bottom:4px}
.idv .qr img,.idv .qr canvas{width:92px!important;height:92px!important}
.idv .b .sgb{position:absolute;right:22px;top:354px;width:150px;text-align:center;font-size:9.5px;line-height:1.4}
.idv .b .sw{position:relative;height:60px;display:flex;justify-content:center;align-items:center}
.idv .b .sw img{height:52px;object-fit:contain}
.idv .b .sw .stp{position:absolute;right:-4px;top:6px;height:54px;opacity:.85}
.idv .b .sl{height:1.5px;background:#0b1b3a;margin:2px 0 4px}
.idv .b .ft{position:absolute;left:0;right:0;bottom:0;height:42px;background:linear-gradient(100deg,#020f33,#0a3fbf);color:#fff;font-size:8.4px;line-height:1.55;font-weight:600;text-align:center;padding-top:6px}
.idv .agrwrap{max-width:100%;overflow-x:auto}
.idv #agr{width:794px;min-height:1123px;background:#fff;color:#1c2a48;padding:56px 64px;position:relative;box-shadow:0 12px 30px rgba(10,63,191,.15);overflow:hidden;font-family:Segoe UI,Roboto,Arial,sans-serif}
.idv #agr:before{content:"";position:absolute;top:0;left:0;right:0;height:14px;background:linear-gradient(90deg,#0a3fbf,#00d4ff)}
.idv #agr .h{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0a3fbf;padding-bottom:14px;margin-top:6px}
.idv #agr .h img{height:54px;background:#031642;padding:8px 14px;border-radius:10px}
.idv #agr .h div{text-align:right;font-size:12px;color:#33415f;line-height:1.6}
.idv #agr h1{text-align:center;font-size:22px;letter-spacing:3px;color:#0a3fbf;margin:26px 0 4px}
.idv #agr .sub{text-align:center;font-size:12px;color:#5b6b8c;margin-bottom:20px}
.idv #agr .pt{background:#f2f7ff;border-left:4px solid #0a3fbf;padding:12px 16px;font-size:13px;line-height:1.8;margin-bottom:16px}
.idv #agr ol{font-size:13px;line-height:1.75;margin-left:20px}
.idv #agr li{margin-bottom:7px}
.idv #agr .sig{display:flex;justify-content:space-between;margin-top:34px;font-size:12px}
.idv #agr .sig>div{width:44%;text-align:center}
.idv #agr .sig .l{height:78px;display:flex;align-items:flex-end;justify-content:center;gap:8px;border-bottom:1.5px solid #0b1b3a}
.idv #agr .sig img{max-height:74px;max-width:130px;object-fit:contain}
.idv #agr .ft{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(90deg,#031642,#0a3fbf);color:#fff;text-align:center;font-size:11px;padding:12px}
.idv .f .nm{top:288px;font-size:22px}
.idv .f .ps{top:338px;font-size:17px;font-weight:800;padding:9px 10px;letter-spacing:2px;line-height:1.15;max-height:44px;overflow:hidden;white-space:nowrap;box-shadow:0 4px 16px rgba(0,184,240,.55)}
.idv .f .cd{top:392px}
.idv .f .vd{top:452px}
.idv #agr .h div{font-size:13px}
.idv #agr h1{font-size:27px;margin:28px 0 4px}
.idv #agr .sub{font-size:13px;margin-bottom:20px}
.idv #agr .prow{display:flex;gap:18px;align-items:flex-start;margin-bottom:18px}
.idv #agr .prow .pt{flex:1;font-size:15px;line-height:1.7;margin-bottom:0}
.idv #agr .phb{width:116px;height:140px;border:2.5px solid #0a3fbf;border-radius:10px;overflow:hidden;background:#eef3ff;flex:none}
.idv #agr .phb img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.idv #agr ol{font-size:14.5px;line-height:1.65}
.idv #agr li{margin-bottom:9px}
.idv #agr .sig{font-size:14px;margin-top:36px}
.idv #agr .sig .l{height:84px}
.idv #agr .sig small{display:block;margin-top:2px;font-size:11px;color:#5b6b8c}
.idv #agr .ft{font-size:12px;padding:14px}

.idv #agr{padding:0 64px}
.idv #agr:before{display:none}
.idv #agr .ah{display:flex;align-items:center;gap:20px;margin:0 -64px;padding:0 48px;height:176px;background:linear-gradient(100deg,#031642,#0a3fbf 75%,#00b8f0);border-bottom:6px solid #00d4ff;color:#fff}
.idv #agr .ah .alg{height:72px;max-width:250px;object-fit:contain;flex:none}
.idv #agr .ai{flex:1;min-width:0;font-size:13px;line-height:1.65;text-align:left}
.idv #agr .ai b{display:block;font-size:21px;letter-spacing:2.5px;margin-bottom:3px}
.idv #agr .aph{flex:none;width:118px;height:146px;border:4px solid #fff;border-radius:6px;overflow:hidden;background:#dce8ff;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.idv #agr .aph img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.idv #agr h1{margin-top:26px}
.idv #agr .pt{margin-bottom:18px}
`;

export function injectIdStyles() {
    if (document.getElementById('idcard-css')) return;
    const s = document.createElement('style');
    s.id = 'idcard-css';
    s.textContent = CSS;
    document.head.appendChild(s);
}

export async function loadCeo(supabase) {
    try {
        const r = await supabase.from('letter_settings').select('value').eq('key', 'ceo').maybeSingle();
        const v = r && r.data && r.data.value ? r.data.value : {};
        return Object.assign({}, DEFAULT_CEO, v);
    } catch (err) {
        return Object.assign({}, DEFAULT_CEO);
    }
}

export async function saveCeo(supabase, cfg) {
    try {
        const r = await supabase.from('letter_settings').upsert({ key: 'ceo', value: cfg, updated_at: new Date().toISOString() });
        return !r.error;
    } catch (err) {
        return false;
    }
}

const fmtDate = (s) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const waitImages = (el) => Promise.all(Array.from(el.querySelectorAll('img')).map((i) => i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; })));

const C39 = { '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '*': 'nwnnwnwnn' };
function barcode(text) {
    const s = '*' + text + '*';
    let x = 0;
    let r = '';
    for (const ch of s) {
        const p = C39[ch];
        if (!p) continue;
        for (let i = 0; i < 9; i++) {
            const wd = p[i] === 'w' ? 5 : 2;
            if (i % 2 === 0) r += '<rect x="' + x + '" y="0" width="' + wd + '" height="40" fill="#031642"/>';
            x += wd;
        }
        x += 2;
    }
    return '<svg viewBox="0 0 ' + x + ' 40" preserveAspectRatio="none">' + r + '</svg>';
}
function rings(cx, cy, n, step, color, op) {
    let r = '';
    for (let i = 1; i <= n; i++) r += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (i * step) + '" fill="none" stroke="' + color + '" stroke-opacity="' + op + '"/>';
    return r;
}
function frontBg() {
    let dots = '';
    for (let i = 0; i < 6; i++) dots += '<rect x="' + (232 + (i % 3) * 14) + '" y="' + (52 + Math.floor(i / 3) * 14) + '" width="7" height="7" fill="#00d4ff" fill-opacity="' + (0.25 + i * 0.1) + '"/>';
    return '<svg class="gl" viewBox="0 0 320 510"><defs><linearGradient id="bm" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
        rings(320, 0, 26, 14, '#ffffff', 0.08) + rings(0, 510, 16, 18, '#00d4ff', 0.12) +
        '<polygon points="150,0 250,0 60,510 0,510" fill="url(#bm)"/>' + dots + '</svg>';
}
const fmtShort = (s) => new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const addYears = (s, n) => { const d = new Date(s); d.setFullYear(d.getFullYear() + n); return d; };


export function idMarkup(w, cfg, banner) {
    const e = escapeHtml;
    const active = w.status === 'active';
    const L = String(w.position || '').length;
    const pz = L <= 14 ? 17 : (L <= 19 ? 15 : (L <= 25 ? 13 : 11));
    return '<div class="idv">' + (banner || '') +
        '<div class="row">' +
        '<div class="card f" id="front">' + frontBg() +
        '<div class="tp"><img class="lgo" src="' + A.logo + '" crossorigin="anonymous"><div class="chip"><i></i><i></i><i></i></div></div>' +
        '<div class="pf"><span class="cb c1"></span><span class="cb c2"></span><span class="cb c3"></span><span class="cb c4"></span><div class="pfi"><img src="' + e(w.photo_url) + '" crossorigin="anonymous"></div></div>' +
        '<div class="seal"><b>A</b><small>VERIFIED</small></div>' +
        '<h2 class="nm">' + e(w.full_name) + '</h2><div class="ps" style="font-size:' + pz + 'px">' + e(w.position) + '</div>' +
        '<div class="cd"><small>WORKER ID NO.</small><b>' + e(w.code) + '</b></div>' +
        '<div class="vd"><div><small>ISSUED</small><b>' + fmtShort(w.created_at) + '</b></div><div><small>VALID UNTIL</small><b>' + fmtShort(addYears(w.created_at, 2)) + '</b></div><div><small>STATUS</small><b class="' + (active ? 'on' : 'off') + '">' + (active ? 'ACTIVE' : 'INACTIVE') + '</b></div></div>' +
        '<div class="mc">AMANDATA &bull; CLEAN DATA. PURE INSIGHT. &bull; CAC RC 9713385 &bull; VERIFIED WORKER</div></div>' +
        '<div class="card b" id="back"><div class="th"><img src="' + A.logo + '" crossorigin="anonymous"><span>OFFICIAL<br>WORKER ID</span></div>' +
        '<div class="tt"><h3>TERMS &amp; NOTICE</h3><ol><li>This card is the property of AmanData and must be returned on request.</li><li>It identifies the holder as an authorised AmanData worker.</li><li>It is not transferable and must be carried on official duties.</li><li>It gives the holder no authority beyond the assigned role.</li><li>Report loss immediately to AmanData.</li><li>Verify this worker by scanning the QR code below.</li></ol></div>' +
        '<div class="bc">' + barcode(w.code) + '</div><div class="bt">' + e(w.code) + '</div><div class="ln"></div>' +
        '<div class="qrb"><div class="qr" id="qr"></div>Scan to verify</div>' +
        '<div class="sgb"><div class="sw"><img src="' + FOUNDER.signUrl + '" crossorigin="anonymous"><img class="stp" src="' + e(cfg.stampUrl) + '" crossorigin="anonymous"></div><div class="sl"></div><b>' + FOUNDER.name + '</b><br>' + FOUNDER.title + '</div>' +
        '<div class="ft">amandataapp@gmail.com &bull; 0706 073 9494 &bull; www.amandata.com.ng<br>No 11 in front of 100 Housing Estate, Gusau, Zamfara State &bull; CAC RC 9713385</div></div>' +
        '</div>' +
        
'<div class="agrwrap"><div id="agr"><div class="ah"><img class="alg" src="' + A.logo + '" crossorigin="anonymous"><div class="ai"><b>AMANDATA</b>CAC RC 9713385<br>amandataapp@gmail.com<br>www.amandata.com.ng<br>0706 073 9494</div><div class="aph"><img src="' + e(w.photo_url) + '" crossorigin="anonymous"></div></div>' +
        '<h1>WORKER AGREEMENT</h1><div class="sub">Ref: ' + e(w.code) + '</div>' +
        '<div class="pt">This agreement is made on <b>' + fmtDate(w.created_at) + '</b> between <b>AmanData</b> (CAC RC 9713385), No 11 in front of 100 Housing Estate, Gusau, Zamfara State, Nigeria ("the Company"), and <b>' + e(w.full_name) + '</b> ("the Worker"), engaged as <b>' + e(w.position) + '</b>.</div>' +
        '<ol><li>This agreement takes effect from the date stated above and remains valid until terminated in writing by either party.</li>' +
        '<li>The Worker shall carry out assigned duties with honesty, diligence and professionalism, and follow all lawful instructions of the Company.</li>' +
        '<li>The Worker shall keep confidential all customer data, transactions, passwords, systems and business information of AmanData, during and after the engagement.</li>' +
        '<li>The Worker shall not handle, divert, alter or misuse any customer funds, data bundles, airtime, tokens or records, and shall not take part in any fraud.</li>' +
        '<li>The ID card issued remains the property of AmanData, is not transferable, and must be returned on request or at the end of the engagement.</li>' +
        '<li>The Worker shall use the Company name, logo and ID only for official work.</li>' +
        '<li>Breach of this agreement may lead to immediate termination and legal action under the laws of the Federal Republic of Nigeria.</li>' +
        '<li>The terms of remuneration and working hours are as communicated in writing by the Company.</li></ol>' +
        '<div class="sig"><div><div class="l"></div><b>' + e(w.full_name) + '</b><br>Worker &bull; ' + e(w.position) + '<br><small>Signature &amp; date</small></div>' +
        '<div><div class="l"><img src="' + e(cfg.signUrl) + '" crossorigin="anonymous"><img src="' + e(cfg.stampUrl) + '" crossorigin="anonymous"></div><b>' + e(cfg.signer) + '</b><br>' + e(cfg.title) + '</div></div>' +
        '<div class="ft">AmanData &bull; Clean Data. Pure Insight. &bull; amandataapp@gmail.com &bull; CAC RC 9713385</div></div></div>' + '</div>';
}

export async function idFinish(root, w) {
    const box = root.querySelector('#qr');
    if (box && window.QRCode) {
        box.innerHTML = '';
        new window.QRCode(box, { text: location.origin + '/id?code=' + w.code, width: 184, height: 184, colorDark: '#031642', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
    }
    await waitImages(root);
}

export function fitView(root) {
    const ag = root.querySelector('#agr');
    if (!ag) return;
    const z = Math.max(0.62, Math.min(1, (root.clientWidth - 8) / 794));
    ag.style.zoom = z < 1 ? String(z) : '';
}
