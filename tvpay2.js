import { supabase } from './supabase.js';
import { SESSION_KEY, sessionId, mountShell, showLoader, hideLoader, toast, pinBoxes, escapeHtml, money } from './ui.js';

const LOGOS = {
    dstv: 'https://i.imgur.com/YZoTk8t.png',
    gotv: 'https://i.imgur.com/eaTdFAU.png',
    startimes: 'https://i.imgur.com/3DbujW2.png',
    glo: 'https://i.imgur.com/JlSw9vx.png',
    '9mobile': 'https://i.imgur.com/EM2g22Z.png',
    airtel: 'https://i.imgur.com/aMgSbKX.png',
    mtn: 'https://i.imgur.com/U82jQBd.png',
    waec: 'https://i.imgur.com/jZXQymK.png',
    jamb: 'https://i.imgur.com/sVgzPfV.png',
    neco: 'https://i.imgur.com/YHwxsGM.png',
    nabteb: 'https://i.imgur.com/MU3qSXl.png'
};

(function () {
    const CATALOG_ENDPOINT = '/api/catalog?type=cable';
    const REQUEST_TIMEOUT_MS = 60000;
    const LOAD_TIMEOUT_MS = 12000;
    const OPEN_DELAY_MS = 1600;
    const OPEN_SAFETY_MS = 16000;
    const SOURCES = [
        { key: 'bilal', label: 'Plan 1', icon: 'fa-bolt', endpoint: '/api/tv' },
        { key: 'gsubz', label: 'Plan 3', icon: 'fa-cubes', endpoint: '/api/billpay' }
    ];
    const PROVIDERS = [
        { key: 'DSTV', name: 'DSTV', match: 'DSTV', logo: LOGOS.dstv },
        { key: 'GOTV', name: 'GOTV', match: 'GOTV', logo: LOGOS.gotv },
        { key: 'STARTIMES', name: 'STARTIMES', match: 'STARTIME', logo: LOGOS.startimes }
    ];
    const GSUBZ_COLUMNS = ['DSTV', 'GOTV', 'STARTIME'];

    const $ = (id) => document.getElementById(id);

    function guard(fn) {
        try {
            return fn();
        } catch (err) {
            console.error(err);
            return undefined;
        }
    }

    function withTimeout(promise, ms) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timeout')), ms);
            Promise.resolve(promise).then(
                (value) => { clearTimeout(timer); resolve(value); },
                (error) => { clearTimeout(timer); reject(error); }
            );
        });
    }

    function setText(id, value) {
        const el = $(id);
        if (el) el.textContent = value;
    }

    guard(() => { mountShell(); showLoader(); });

    const appContainer = $('appContainer');
    const provGrid = $('provGrid');
    const planList = $('planList');
    const buyForm = $('buyForm');
    const iucInput = $('iuc');
    const phoneInput = $('phone');
    const buyBtn = $('btnBuy');
    const pin = guard(() => pinBoxes($('pinRow'))) || { valid: () => false, value: () => '', clear: () => {} };
    const sourceTabs = resolveSourceTabs();

    if (iucInput) iucInput.maxLength = 11;

    let uuid = null;
    let balance = 0;
    let plans = { bilal: [], gsubz: [] };
    let loadFailed = false;
    let source = SOURCES[0];
    let provider = null;
    let selected = null;
    let attemptId = null;
    let busy = false;
    let opened = false;
    let catalogHas3 = false;

    function resolveSourceTabs() {
        let el = $('srcTabs');
        if (el) return el;
        el = document.createElement('section');
        el.className = 'filter-tabs';
        el.id = 'srcTabs';
        if (provGrid && provGrid.parentNode) provGrid.parentNode.insertBefore(el, provGrid);
        return el;
    }

    function availableSources() {
        return SOURCES.filter((s) => s.key === 'bilal' || plans[s.key].length > 0);
    }

    function renderSourceTabs() {
        sourceTabs.innerHTML = '';
        const list = availableSources();
        sourceTabs.hidden = list.length < 2;
        list.forEach((s) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tab-btn' + (s.key === source.key ? ' active' : '');
            btn.innerHTML = '<i class="fa-solid ' + s.icon + '"></i> ' + escapeHtml(s.label);
            btn.addEventListener('click', () => {
                source = s;
                provider = null;
                selected = null;
                attemptId = null;
                buyForm.classList.add('hidden');
                renderSourceTabs();
                renderProviders();
                renderPlans();
            });
            sourceTabs.appendChild(btn);
        });
    }

    function openPage() {
        if (opened) return;
        opened = true;
        guard(() => hideLoader(() => appContainer.classList.add('ready')));
        setTimeout(() => { if (appContainer) appContainer.classList.add('ready'); }, 1500);
    }

    function newToken() {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    }

    async function postJson(url, payload, timeoutMs) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            let data = null;
            try { data = await res.json(); } catch (err) { data = null; }
            if (!data || typeof data !== 'object') {
                return { success: false, unsure: true, message: 'The server did not answer properly (' + res.status + '). Please check your history before trying again.' };
            }
            return data;
        } catch (err) {
            return { success: false, unsure: true, message: 'Network problem. Please check your history before trying again.' };
        } finally {
            clearTimeout(timer);
        }
    }

    async function getJson(url, timeoutMs) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const res = await fetch(url, { cache: 'no-store', signal: controller.signal });
            return await res.json();
        } finally {
            clearTimeout(timer);
        }
    }

    function plansFor(p) {
        return plans[source.key].filter((x) => String(x.cable_name || '').toUpperCase().indexOf(p.match) === 0 && Number(x.price) > 0)
            .sort((a, b) => Number(a.price) - Number(b.price));
    }

    async function loadProfile() {
        try {
            const { data, error } = await withTimeout(
                supabase.from('user_profiles').select('user_data').eq('id', uuid),
                LOAD_TIMEOUT_MS
            );
            if (error) throw error;
            const ud = data && data[0] && data[0].user_data ? data[0].user_data : {};
            setText('userName', ud.full_name || 'User');
            balance = parseFloat(String(ud.user_balance || 0).replace(/,/g, '')) || 0;
        } catch (err) {
            toast('Unable to load your account details.', 'err');
        }
        setText('sumBalance', money(balance));
    }

    async function plansFromCatalog() {
        const data = await getJson(CATALOG_ENDPOINT, LOAD_TIMEOUT_MS);
        if (!data || !data.success || !data.cable) throw new Error('catalog');
        if (data.cable3 !== undefined) {
            catalogHas3 = true;
            const out = [];
            Object.keys(data.cable3 || {}).forEach((k) => {
                (data.cable3[k] || []).forEach((p) => out.push({ plan_id: String(p.plan_id), plan_name: p.plan_name, cable_name: k, price: Number(p.price) }));
            });
            plans.gsubz = out;
        }
        return [].concat.apply([], Object.keys(data.cable).map((k) => data.cable[k]));
    }

    async function plansFromTable() {
        const { data, error } = await withTimeout(
            supabase.from('cabletv').select('*').limit(1),
            LOAD_TIMEOUT_MS
        );
        if (error) throw error;
        let list = data && data[0] ? data[0].alltv_plan : [];
        if (typeof list === 'string') list = JSON.parse(list);
        return Array.isArray(list) ? list : [];
    }

    async function loadBilalPlans() {
        let list = [];
        let reached = false;
        try {
            list = await plansFromCatalog();
            reached = true;
        } catch (err) {
            list = [];
        }
        if (!list.length) {
            try {
                list = await plansFromTable();
                reached = true;
            } catch (err) {
                list = [];
            }
        }
        plans.bilal = list;
        return reached;
    }

    async function loadGsubzPlans() {
        try {
            const { data, error } = await withTimeout(
                supabase.from('cable3').select('*').limit(1),
                LOAD_TIMEOUT_MS
            );
            if (error) return;
            const row = data && data[0] ? data[0] : null;
            if (!row) return;
            const out = [];
            GSUBZ_COLUMNS.forEach((col) => {
                let list = row[col];
                if (typeof list === 'string') {
                    try { list = JSON.parse(list); } catch (err) { list = []; }
                }
                if (!Array.isArray(list)) return;
                list.forEach((p) => {
                    if (p && p.hidden !== true && p.plan_id && Number(p.price) > 0) {
                        out.push({ plan_id: String(p.plan_id), plan_name: p.plan_name, cable_name: col, price: Number(p.price) });
                    }
                });
            });
            plans.gsubz = out;
        } catch (err) {
            plans.gsubz = [];
        }
    }

    async function loadPlans() {
        const reached = await loadBilalPlans();
        if (!catalogHas3) await loadGsubzPlans();
        loadFailed = !reached && plans.gsubz.length === 0;
        if (loadFailed) toast('TV packages could not be loaded. Please check your connection.', 'err');
    }

    function renderEmpty(icon, title, desc) {
        planList.innerHTML = '<div class="empty-state"><i class="fa-solid ' + icon + ' empty-icon"></i><h3 class="empty-title">' + escapeHtml(title) + '</h3><p class="empty-desc">' + escapeHtml(desc) + '</p></div>';
    }

    function renderProviders() {
        provGrid.innerHTML = '';
        PROVIDERS.forEach((p) => {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'net-tile' + (provider && provider.key === p.key ? ' active' : '');
            tile.innerHTML = '<img src="' + p.logo + '" alt="' + p.name + '">' + p.name;
            tile.addEventListener('click', () => {
                provider = p;
                selected = null;
                attemptId = null;
                buyForm.classList.add('hidden');
                renderProviders();
                renderPlans();
            });
            provGrid.appendChild(tile);
        });
    }

    function renderPlans() {
        planList.innerHTML = '';
        if (!provider) return;
        const list = plansFor(provider);
        if (!list.length) {
            if (loadFailed) {
                renderEmpty('fa-triangle-exclamation', 'Packages not loaded', 'We could not load the TV packages. Please check your connection and refresh the page.');
            } else if (!plans[source.key].length) {
                renderEmpty('fa-box-open', 'No packages yet', 'No TV package is on sale right now. Please check again later.');
            } else {
                renderEmpty('fa-circle-xmark', 'Not Available', 'Packages for this provider are not available right now. Please try again later.');
            }
            return;
        }
        list.forEach((p) => {
            const card = document.createElement('div');
            card.className = 'transaction-card' + (selected && String(selected.plan_id) === String(p.plan_id) && selected.cable_name === p.cable_name ? ' selected' : '');
            card.innerHTML =
                '<div class="tx-left"><div class="tx-icon-frame"><img src="' + provider.logo + '" alt="' + provider.name + '"></div>' +
                '<div class="tx-meta"><span class="tx-title">' + escapeHtml(p.plan_name) + '</span>' +
                '<span class="tx-date">' + escapeHtml(provider.name) + '</span></div></div>' +
                '<div class="tx-right"><span class="tx-amount">₦' + escapeHtml(money(p.price)) + '</span></div>';
            card.addEventListener('click', () => {
                selected = p;
                attemptId = null;
                setText('fProvider', provider.name);
                setText('fPlan', p.plan_name);
                setText('fPrice', '₦' + money(p.price));
                buyForm.classList.remove('hidden');
                renderPlans();
                checkForm();
                buyForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
            planList.appendChild(card);
        });
    }

    function iucValid() { return /^\d{10,11}$/.test(iucInput.value); }
    function phoneValid() { return phoneInput.value === '' || /^(0\d{10}|234\d{10})$/.test(phoneInput.value); }

    function checkForm() {
        iucInput.classList.toggle('ok', iucValid());
        phoneInput.classList.toggle('ok', phoneInput.value !== '' && phoneValid());
        phoneInput.classList.toggle('bad', phoneInput.value.length >= 11 && !phoneValid());
        buyBtn.hidden = !(selected && iucValid() && phoneValid() && pin.valid());
    }

    async function submit() {
        if (busy || !selected) return;
        if (Number(selected.price) > balance) {
            toast('Your wallet balance is not enough. Please fund your wallet.', 'err');
            return;
        }
        busy = true;
        buyBtn.disabled = true;
        guard(() => showLoader());
        if (!attemptId) attemptId = newToken();

        const payload = {
            uuid: uuid,
            provider: provider.key,
            plan_id: String(selected.plan_id),
            iuc: iucInput.value,
            phone: phoneInput.value,
            pin: pin.value(),
            request_id: attemptId
        };
        if (source.key !== 'bilal') {
            payload.provider = source.key;
            payload.service = 'cable';
            payload.cable = provider.key;
        }

        let result;
        try {
            result = await postJson(source.endpoint, payload, REQUEST_TIMEOUT_MS);
        } finally {
            guard(() => hideLoader());
            busy = false;
            buyBtn.disabled = false;
        }

        if (!result.unsure && !result.pending) attemptId = null;

        if (result.balance !== undefined && result.balance !== null) {
            balance = Number(result.balance) || 0;
            setText('sumBalance', money(balance));
        }

        if (result.success) {
            toast(result.message || 'Subscription renewed successfully.', 'ok');
            iucInput.value = '';
            phoneInput.value = '';
            pin.clear();
            selected = null;
            attemptId = null;
            buyForm.classList.add('hidden');
            renderPlans();
            checkForm();
            return;
        }

        toast(result.message || 'Something went wrong. Please try again.', 'err');
    }

    async function initialize() {
        uuid = guard(() => sessionId());
        if (!uuid) {
            try { localStorage.removeItem(SESSION_KEY); } catch (err) {}
            window.location.replace('register.html');
            return;
        }
        renderSourceTabs();
        renderProviders();
        try {
            await Promise.allSettled([loadProfile(), loadPlans()]);
            renderSourceTabs();
            renderPlans();
        } catch (err) {
            console.error(err);
        } finally {
            setTimeout(openPage, OPEN_DELAY_MS);
        }
    }

    setTimeout(openPage, OPEN_SAFETY_MS);

    const back = $('btnBack');
    if (back) back.addEventListener('click', () => { if (window.history.length > 1) window.history.back(); else window.location.href = 'dashboard.html'; });
    if (iucInput) iucInput.addEventListener('input', () => { iucInput.value = iucInput.value.replace(/\D/g, ''); attemptId = null; checkForm(); });
    if (phoneInput) phoneInput.addEventListener('input', () => { phoneInput.value = phoneInput.value.replace(/\D/g, ''); attemptId = null; checkForm(); });
    const pinRow = $('pinRow');
    if (pinRow) pinRow.addEventListener('input', checkForm);
    if (buyBtn) buyBtn.addEventListener('click', submit);

    initialize().catch((err) => {
        console.error(err);
        openPage();
    });
})();

