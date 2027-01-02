(function () {
    var links = [
        ['data-api.html', 'fa-house', 'Home', 'Main page', '#0a52ff', '#00a8e8'],
        ['data-api.html#plans', 'fa-tags', "Today's Prices", 'Customer, reseller and API', '#ff7a00', '#ffb000'],
        ['data-api.html#developers', 'fa-code', 'Developers', 'Connect your app to the API', '#0089c7', '#00c8ff'],
        ['docs.html', 'fa-book', 'API Documentation', 'Guides and code examples', '#0a1560', '#2f4bd6'],
        ['about.html', 'fa-circle-info', 'About', 'What AmanData does', '#0b8f55', '#19c37d'],
        ['api.html#login', 'fa-right-to-bracket', 'Login', '', '#0a1560', '#0a52ff'],
        ['api.html#register', 'fa-user-plus', 'Register', '', '#d65f00', '#ff9d00']
    ];
    var page = (location.pathname.split('/').pop() || 'data-api').replace('.html', '') + location.hash;
    function link(l) {
        var here = l[0].replace('.html', '') === page;
        return '<a href="' + l[0] + '" style="--a:' + l[4] + ';--b:' + l[5] + '"' + (here ? ' class="here" aria-current="page"' : '') + '><i class="fa-solid ' + l[1] + '"></i><span>' + l[2] + (l[3] ? '<small>' + l[3] + '</small>' : '') + '</span>' + (l[3] ? '<i class="fa-solid fa-chevron-right go"></i>' : '') + '</a>';
    }
    var items = links.map(link).join('');
    var menuItems = links.slice(0, -2).map(link).join('') + '<div class="auth">' + links.slice(-2).map(link).join('') + '</div>';
    var style = document.createElement('style');
    style.textContent = [
        '.head .icon-btn i{pointer-events:none}',
        '.head .icon-btn{touch-action:manipulation}',
        '.head .menu{display:none;position:absolute;left:10px;right:10px;top:calc(100% + 8px);flex-direction:column;gap:9px;padding:12px;max-height:calc(100vh - 90px);overflow-y:auto;background:var(--card);border:1px solid var(--line);border-radius:26px;box-shadow:0 24px 55px rgba(10,21,96,.28)}',
        '.head .menu.open{display:flex;animation:adMenu .28s cubic-bezier(.16,1,.3,1)}',
        '.head .menu a{display:flex;flex:none;align-items:center;gap:14px;padding:10px 14px 10px 10px;border-radius:20px;color:var(--text);background:var(--card);background:linear-gradient(90deg,color-mix(in srgb,var(--a) 13%,var(--card)),var(--card) 85%);border:1px solid color-mix(in srgb,var(--a) 28%,transparent);transition:transform .15s,box-shadow .2s;animation:adItem .32s both}',
        '.head .menu a:nth-child(2){animation-delay:.04s}.head .menu a:nth-child(3){animation-delay:.08s}.head .menu a:nth-child(4){animation-delay:.12s}.head .menu a:nth-child(5){animation-delay:.16s}.head .menu a:nth-child(6){animation-delay:.2s}',
        '.head .menu a span{flex:1;min-width:0;font-weight:700;font-size:16px;line-height:1.25}',
        '.head .menu a small{display:block;font-weight:500;font-size:12px;color:var(--muted)}',
        '.head .menu a i:first-child{flex:none;width:44px;height:44px;border-radius:15px;display:grid;place-items:center;font-size:17px;color:#fff;background:linear-gradient(135deg,var(--a),var(--b));box-shadow:0 7px 15px color-mix(in srgb,var(--a) 35%,transparent)}',
        '.head .menu a i.go{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:11px;color:var(--a);background:color-mix(in srgb,var(--a) 13%,transparent);transition:transform .2s}',
        '.head .menu a:active{transform:scale(.96);box-shadow:0 0 18px color-mix(in srgb,var(--a) 45%,transparent)}',
        '.head .menu a:active i.go,.head .menu a:hover i.go{transform:translateX(4px)}',
        '.head .menu a.here{color:#fff;border-color:transparent;background:var(--a);background:linear-gradient(120deg,var(--a),var(--b));box-shadow:0 12px 24px color-mix(in srgb,var(--a) 35%,transparent)}',
        '.head .menu a.here small,.head .menu a.here i.go{color:#fff}',
        '.head .menu a.here i:first-child,.head .menu a.here i.go{background:rgba(255,255,255,.22);box-shadow:none}',
        '.head .nav a i,.head .nav a small{display:none}',
        '.head .nav a.here{color:var(--blue)}',
        '.head .menu .auth{display:grid;flex:none;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding-top:4px}',
        '.head .menu .auth a{justify-content:center;gap:10px;min-height:54px;padding:10px;border:0;color:#fff;background:linear-gradient(135deg,var(--a),var(--b));box-shadow:0 10px 20px color-mix(in srgb,var(--a) 32%,transparent)}',
        '.head .menu .auth a span{flex:none}',
        '.head .menu .auth a i:first-child{width:30px;height:30px;border-radius:10px;font-size:13px;background:rgba(255,255,255,.22);box-shadow:none}',
        '@keyframes adMenu{from{opacity:0;transform:translateY(-10px) scale(.98)}}',
        '@keyframes adItem{from{opacity:0;transform:translateX(-16px)}}',
        '@media(min-width:940px){.head .menu.open{display:none}}'
    ].join('');
    document.head.appendChild(style);
    var head = document.createElement('header');
    head.className = 'head';
    head.innerHTML =
        '<div class="wrap head-row"><a class="brand" href="data-api.html"><img src="' + AD.brand + '" alt="AmanData API"><span>Aman<b>Data</b></span></a>' +
        '<nav class="nav">' + items + '</nav>' +
        '<div class="tools"><button class="icon-btn" type="button" id="themeBtn" aria-label="Change design"><i class="fa-solid fa-palette"></i></button>' +
        '<button class="icon-btn menu-btn" type="button" id="menuBtn" aria-label="Menu" aria-expanded="false"><i class="fa-solid fa-bars"></i></button></div></div>' +
        '<nav class="menu" id="menu">' + menuItems + '</nav>';
    document.body.prepend(head);

    var themeBtn = document.getElementById('themeBtn');
    var menu = document.getElementById('menu');
    var menuBtn = document.getElementById('menuBtn');
    function toggleMenu(open) {
        menu.classList.toggle('open', open);
        menuBtn.setAttribute('aria-expanded', String(open));
        menuBtn.firstElementChild.className = 'fa-solid ' + (open ? 'fa-xmark' : 'fa-bars');
    }
    themeBtn.addEventListener('click', function () {
        var name = AD.nextTheme();
        if (AD.toast) AD.toast(name, 'info');
    });
    menuBtn.addEventListener('click', function () { toggleMenu(!menu.classList.contains('open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) toggleMenu(false); });
    document.addEventListener('click', function (e) { if (menu.classList.contains('open') && !e.composedPath().includes(head)) toggleMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggleMenu(false); });
    window.addEventListener('hashchange', function () {
        var now = (location.pathname.split('/').pop() || 'data-api').replace('.html', '') + location.hash;
        head.querySelectorAll('.nav a, .menu a').forEach(function (a) {
            a.classList.toggle('here', a.getAttribute('href').replace('.html', '') === now);
        });
    });
})();
