(function () {
    var SHOW = 8;
    var LOGO = { mtn_plan: 'mtn', itel_data: 'airtel', glo_data: 'glo', '9mobile_data': '9mobile' };
    var list = document.getElementById('planList');
    var style = document.createElement('style');
    style.textContent = [
        '#planList .row{grid-template-columns:minmax(0,.86fr) minmax(0,.94fr) repeat(3,minmax(0,1.07fr));gap:3px;padding-left:6px;padding-right:6px}',
        '#planList .row>span{color:#0a1030;font-weight:800}',
        '#planList .row .days{white-space:normal;line-height:1.25}',
        '#planList .row .p-res{color:#8a4f00}',
        '#planList .row .p-api{color:#05662f}',
        '#planList .row-head>span{color:#000;font-weight:800;font-size:clamp(9.5px,2.75vw,12px)}',
        '@media(max-width:345px){#planList .row{padding-left:3px;padding-right:3px;gap:2px}#planList .row>span{font-size:10.5px}#planList .row b{font-size:11.5px}#planList .row-head>span{font-size:8.5px}#planList .row .days{overflow-wrap:anywhere}}'
    ].join('');
    document.head.appendChild(style);
    var money = function (n) {
        return n === null ? '—' : '₦' + Number(n).toLocaleString('en-NG', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    };

    function days(v) {
        var found = /(\d+)\s?(day|week|month)/i.exec(v || '');
        if (!found) return v || '—';
        var unit = found[2].charAt(0).toUpperCase() + found[2].slice(1).toLowerCase();
        return found[1] + ' ' + unit + (found[1] === '1' ? '' : 's');
    }

    function row(p) {
        return '<div class="row"><span><b>' + AD.esc(p.size) + '</b></span><span class="days">' + AD.esc(days(p.validity)) + '</span>' +
            '<span>' + money(p.customer) + '</span><span class="p-res">' + money(p.reseller) + '</span><span class="p-api">' + money(p.api) + '</span></div>';
    }

    function card(net, date) {
        var el = document.createElement('article');
        el.className = 'net';
        el.dataset.net = net.key;
        var types = ['All'].concat(net.plans.map(function (p) { return p.type; }).filter(function (t, i, a) { return t && a.indexOf(t) === i; }));
        el.innerHTML =
            '<div class="net-head"><div class="net-logo"><img src="' + AD.logos[LOGO[net.key]] + '" alt="' + AD.esc(net.name) + '"></div>' +
            '<h3>' + AD.esc(net.name) + ' Data Plans</h3><small>Today\'s prices · ' + AD.esc(date) + '</small></div>' +
            '<div class="net-tools"></div><div class="row row-head"><span>PLAN</span><span>DAYS</span><span>CUSTOMER</span><span>RESELLER</span><span>API</span></div>' +
            '<div class="body"></div><button type="button" class="more"></button>';
        var tools = el.querySelector('.net-tools');
        var body = el.querySelector('.body');
        var more = el.querySelector('.more');
        var active = 'All';
        var open = false;

        function draw() {
            var rows = net.plans.filter(function (p) { return active === 'All' || p.type === active; });
            body.innerHTML = rows.length ? (open ? rows : rows.slice(0, SHOW)).map(row).join('') : '<p class="empty">No plans available right now.</p>';
            more.hidden = rows.length <= SHOW;
            more.textContent = open ? 'Show less' : 'Show all ' + rows.length + ' plans';
        }

        if (types.length > 2) {
            types.forEach(function (t) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'chip' + (t === active ? ' on' : '');
                b.textContent = t;
                b.addEventListener('click', function () {
                    active = t;
                    open = false;
                    tools.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('on', c === b); });
                    draw();
                });
                tools.appendChild(b);
            });
        }
        more.addEventListener('click', function () { open = !open; draw(); });
        draw();
        return el;
    }

    async function load() {
        list.innerHTML = '<p class="empty"><i class="fa-solid fa-spinner fa-spin"></i> Getting today\'s prices</p>';
        try {
            var res = await fetch('/api/plans', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
            var data = await res.json();
            if (!res.ok || !data.success) throw new Error('failed');
            var date = new Date(data.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
            list.innerHTML = '';
            data.networks.forEach(function (n) { list.appendChild(card(n, date)); });
            if (location.hash === '#developers' || location.hash === '#about') document.querySelector(location.hash).scrollIntoView();
        } catch (e) {
            list.innerHTML = '<p class="empty">Prices could not be loaded.<br><button type="button" class="btn btn-line" id="retry">Try again</button></p>';
            document.getElementById('retry').addEventListener('click', load);
            AD.toast('Could not load prices. Check your network.', 'err');
        }
    }

    document.getElementById('copyUrl').addEventListener('click', function () {
        AD.copy('https://amandata.com.ng/api/v3');
    });
    load();
})();
