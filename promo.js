(function () {
    var SOURCE = 'https://amandata.pages.dev/api/plans';
    var NETS = {
        mtn_plan: { logo: 'https://i.imgur.com/U82jQBd.png', a: '#ffd200', b: '#ffad00', ink: '#1c1200' },
        itel_data: { logo: 'https://i.imgur.com/fEWKTML.png', a: '#e5252a', b: '#a80f17', ink: '#ffffff' },
        glo_data: { logo: 'https://i.imgur.com/gEvagGA.png', a: '#138a36', b: '#0a5e24', ink: '#ffffff' },
        '9mobile_data': { logo: 'https://i.imgur.com/bMOx9Q3.png', a: '#0b6b4f', b: '#053b2c', ink: '#ffffff' }
    };
    var SIZES = ['500MB', '1GB', '2GB', '5GB'];
    var box = document.getElementById('promoSlider');
    if (!box) return;

    function esc(v) {
        return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function money(n) {
        return typeof n === 'number' ? '₦' + n.toLocaleString('en-NG', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 }) : '—';
    }

    function pick(plans) {
        var chosen = [];
        SIZES.forEach(function (size) {
            var found = plans.filter(function (p) { return p.size === size; }).sort(function (x, y) { return x.customer - y.customer; })[0];
            if (found) chosen.push(found);
        });
        plans.forEach(function (p) {
            if (chosen.length < 4 && chosen.indexOf(p) === -1) chosen.push(p);
        });
        return chosen.sort(function (x, y) { return x.customer - y.customer; });
    }

    function card(net, date) {
        var look = NETS[net.key];
        var rows = pick(net.plans).map(function (p) {
            return '<div class="promo-row"><span>' + esc(p.size) + '<small>' + esc(p.validity) + '</small></span><span>' + money(p.customer) + '</span><span>' + money(p.reseller) + '</span><span>' + money(p.api) + '</span></div>';
        }).join('');
        return '<article class="promo-card" style="--n1:' + look.a + ';--n2:' + look.b + ';--ink:' + look.ink + '">' +
            '<div class="promo-head"><span class="promo-logo"><img src="' + look.logo + '" alt="' + esc(net.name) + '"></span><div><b>' + esc(net.name) + ' Data</b><small>Today\'s price · ' + esc(date) + '</small></div></div>' +
            '<div class="promo-row title"><span>PLAN</span><span>CUSTOMER</span><span>RESELLER</span><span>API</span></div>' + rows + '</article>';
    }

    function slider(nets, date) {
        box.innerHTML = '<div class="promo-view">' + nets.map(function (n) { return card(n, date); }).join('') + '</div><div class="promo-dots"></div>';
        var view = box.querySelector('.promo-view');
        var cards = box.querySelectorAll('.promo-card');
        var dots = box.querySelector('.promo-dots');
        var at = 0;
        var timer = null;
        var startX = null;

        function show(i) {
            at = (i + cards.length) % cards.length;
            cards.forEach(function (c, n) { c.classList.toggle('on', n === at); });
            dots.querySelectorAll('button').forEach(function (d, n) { d.classList.toggle('on', n === at); });
        }

        function play() {
            clearInterval(timer);
            if (cards.length > 1) timer = setInterval(function () { show(at + 1); }, 4500);
        }

        nets.forEach(function (n, i) {
            var dot = document.createElement('button');
            dot.type = 'button';
            dot.setAttribute('aria-label', n.name);
            dot.addEventListener('click', function () { show(i); play(); });
            dots.appendChild(dot);
        });

        view.addEventListener('touchstart', function (e) { startX = e.touches[0].clientX; clearInterval(timer); }, { passive: true });
        view.addEventListener('touchend', function (e) {
            var moved = startX === null ? 0 : e.changedTouches[0].clientX - startX;
            if (Math.abs(moved) > 40) show(at + (moved < 0 ? 1 : -1));
            startX = null;
            play();
        });
        view.addEventListener('touchcancel', play);

        show(0);
        play();
    }

    async function load() {
        box.innerHTML = '<p class="promo-note">Getting today\'s prices...</p>';
        try {
            var res = await fetch(SOURCE, { cache: 'no-store' });
            var data = await res.json();
            var nets = data.success ? data.networks.filter(function (n) { return NETS[n.key] && n.plans.length; }) : [];
            if (!nets.length) throw new Error('empty');
            var date = new Date(data.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });
            slider(nets, date);
        } catch (e) {
            box.innerHTML = '<p class="promo-note">Today\'s prices are not available right now.</p>';
        }
    }

    load();
})();
