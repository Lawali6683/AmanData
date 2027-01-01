(function () {
    var host = document.createElement('div');
    host.className = 'toasts';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
    var icons = { ok: 'fa-circle-check', err: 'fa-circle-exclamation', info: 'fa-circle-info' };

    AD.toast = function (message, kind) {
        var type = icons[kind] ? kind : 'info';
        var el = document.createElement('div');
        el.className = 'toast ' + type;
        el.innerHTML = '<i class="fa-solid ' + icons[type] + '"></i><span></span><button type="button" aria-label="Close">❌</button>';
        el.querySelector('span').textContent = message;
        el.querySelector('button').addEventListener('click', function () { el.remove(); });
        host.appendChild(el);
        setTimeout(function () { el.remove(); }, 5000);
    };

    AD.esc = function (value) {
        return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    };

    AD.copy = function (text) {
        navigator.clipboard.writeText(text).then(
            function () { AD.toast('Copied', 'ok'); },
            function () { AD.toast('Could not copy. Select the text and copy it.', 'err'); }
        );
    };

    var wa = document.createElement('a');
    wa.className = 'wa';
    wa.href = 'https://wa.me/2347033963960?text=Hello%2C%20I%20need%20help%20with%20the%20AmanData%20API';
    wa.target = '_blank';
    wa.rel = 'noopener';
    wa.setAttribute('aria-label', 'WhatsApp developer support');
    wa.innerHTML = '<i class="fa-brands fa-whatsapp"></i><img src="image/whatsapp.png" alt="">';
    wa.querySelector('img').addEventListener('error', function () { this.remove(); });
    document.body.appendChild(wa);
})();
