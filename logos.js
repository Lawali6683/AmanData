window.AD = window.AD || {};
AD.brand = 'https://i.imgur.com/whxemOg.png';
AD.logos = {
    dstv: 'https://i.imgur.com/XBe4eRi.png',
    gotv: 'https://i.imgur.com/eaTdFAU.png',
    startimes: 'https://i.imgur.com/756Scuc.png',
    glo: 'https://i.imgur.com/gEvagGA.png',
    '9mobile': 'https://i.imgur.com/bMOx9Q3.png',
    airtel: 'https://i.imgur.com/fEWKTML.png',
    mtn: 'https://i.imgur.com/U82jQBd.png',
    waec: 'https://i.imgur.com/jZXQymK.png',
    jamb: 'https://i.imgur.com/aZ5zttY.png',
    neco: 'https://i.imgur.com/qDOjXow.png',
    nabteb: 'https://i.imgur.com/MU3qSXl.png',
    nepa: 'https://i.imgur.com/5BlVKuy.png'
};
document.querySelectorAll('[data-logos]').forEach(function (box) {
    box.dataset.logos.split(',').forEach(function (name) {
        var img = new Image();
        img.src = AD.logos[name];
        img.alt = name.toUpperCase();
        img.loading = 'lazy';
        box.appendChild(img);
    });
});
