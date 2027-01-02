(function () {
    var links = [
        ['data-api.html', 'fa-house', 'Home'],
        ['data-api.html#plans', 'fa-tags', "Today's Prices"],
        ['data-api.html#developers', 'fa-code', 'Developers'],
        ['docs.html', 'fa-book', 'API Docs'],
        ['data-api.html#about', 'fa-circle-info', 'About'],
        ['api.html', 'fa-right-to-bracket', 'Login / Register']
    ];
    var page = (location.pathname.split('/').pop() || 'data-api').replace('.html', '') + location.hash;
    var items = links.map(function (l) {
        var here = l[0].replace('.html', '') === page;
        return '<a href="' + l[0] + '"' + (here ? ' class="here" aria-current="page"' : '') + '><i class="fa-solid ' + l[1] + '"></i><span>' + l[2] + '</span><i class="fa-solid fa-chevron-right go"></i></a>';
    }).join('');
    var head = document.createElement('header');
    head.className = 'head';
    head.innerHTML =
        '<div class="wrap head-row"><a class="brand" href="data-api.html"><img src="' + AD.brand + '" alt="AmanData API"><span>Aman<b>Data</b></span></a>' +
        '<nav class="nav">' + items + '</nav>' +
        '<div class="tools"><button class="icon-btn" type="button" id="themeBtn" aria-label="Change design"><i class="fa-solid fa-palette"></i></button>' +
        '<button class="icon-btn menu-btn" type="button" id="menuBtn" aria-label="Menu" aria-expanded="false"><i class="fa-solid fa-bars"></i></button></div></div>' +
        '<nav class="menu" id="menu">' + items + '</nav>';
    document.body.prepend(head);

    var themeBtn = document.getElementById('themeBtn');
    var menu = document.getElementById('menu');
    var menuBtn = document.getElementById('menuBtn');
    function toggleMenu(open) {
        menu.classList.toggle('open', open);
        menuBtn.setAttribute('aria-expanded', String(open));
        menuBtn.innerHTML = '<i class="fa-solid ' + (open ? 'fa-xmark' : 'fa-bars') + '"></i>';
    }
    themeBtn.addEventListener('click', function () {
        var name = AD.nextTheme();
        if (AD.toast) AD.toast(name, 'info');
    });
    menuBtn.addEventListener('click', function () { toggleMenu(!menu.classList.contains('open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) toggleMenu(false); });
    document.addEventListener('click', function (e) { if (menu.classList.contains('open') && !head.contains(e.target)) toggleMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggleMenu(false); });
    window.addEventListener('hashchange', function () {
        var now = (location.pathname.split('/').pop() || 'data-api').replace('.html', '') + location.hash;
        head.querySelectorAll('.nav a, .menu a').forEach(function (a) {
            a.classList.toggle('here', a.getAttribute('href').replace('.html', '') === now);
        });
    });
})();
