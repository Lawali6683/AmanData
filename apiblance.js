import { mountShell, showLoader, reveal } from './uix.js';
import { requireSession } from './auth.js';

(function () {
    mountShell();
    showLoader();

    document.getElementById('btnBack').addEventListener('click', () => {
        window.location.href = 'admin.html';
    });

    (async function () {
        if (await requireSession()) reveal(document.getElementById('appContainer'), 600);
    })();
})();

