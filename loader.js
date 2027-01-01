(function () {
    window.AD = window.AD || {};
    var THEMES = [
        { id: 'ocean', name: 'Ocean Blue', bar: '#0a52ff' },
        { id: 'sunset', name: 'Sunset Orange', bar: '#d65f00' },
        { id: 'sky', name: 'Sky Pixel', bar: '#0077c2' },
        { id: 'royal', name: 'Royal Navy', bar: '#0a1560' }
    ];
    var now = new Date();
    var hour = now.getHours();
    var night = hour >= 18 || hour < 6;
    var period = now.toDateString() + (night ? 'n' : 'd');
    var theme = night ? 'royal' : 'ocean';
    var find = function (id) { return THEMES.filter(function (t) { return t.id === id; })[0]; };
    try {
        var saved = JSON.parse(localStorage.getItem('ad_theme') || 'null');
        if (saved && saved.period === period && find(saved.theme)) theme = saved.theme;
    } catch (e) {}
    function apply(id) {
        document.documentElement.dataset.theme = id;
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', find(id).bar);
    }
    apply(theme);
    AD.nextTheme = function () {
        var at = THEMES.indexOf(find(document.documentElement.dataset.theme));
        var next = THEMES[(at + 1) % THEMES.length];
        apply(next.id);
        try { localStorage.setItem('ad_theme', JSON.stringify({ theme: next.id, period: period })); } catch (e) {}
        return next.name;
    };

    var box = document.createElement('div');
    box.className = 'loader';
    box.setAttribute('role', 'status');
    box.innerHTML = '<div class="orbit"><i></i><i></i><img src="https://i.imgur.com/whxemOg.png" alt=""></div><div class="bits"><b></b><b></b><b></b><b></b></div><p></p>';
    document.body.appendChild(box);
    var label = box.querySelector('p');
    var timer;
    AD.loader = {
        show: function (text) {
            label.textContent = text || 'Please wait';
            box.classList.remove('done');
            clearTimeout(timer);
            timer = setTimeout(AD.loader.hide, 45000);
        },
        hide: function () {
            clearTimeout(timer);
            box.classList.add('done');
        }
    };
    AD.loader.show('Loading AmanData API');
    var finish = function () { setTimeout(AD.loader.hide, 250); };
    if (document.readyState === 'complete') finish();
    else window.addEventListener('load', finish);
    document.addEventListener('DOMContentLoaded', function () { setTimeout(AD.loader.hide, 5000); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) AD.loader.hide(); });
})();
