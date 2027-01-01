(function () {
    var URLS = { test: 'https://amandata.com.ng/api/sambox', live: 'https://amandata.com.ng/api/v3' };
    var env = 'test';

    var ok = function (message, extra) {
        return Object.assign({ success: true, code: 200, status: 'success', message: message }, extra);
    };
    var no = function (code, message, extra) {
        return Object.assign({ success: false, code: code, status: 'failed', message: message }, extra);
    };

    var endpoints = [
        {
            id: 'balance', icon: 'fa-wallet', title: 'Wallet balance', text: 'Your current wallet balance in Naira.',
            body: { service: 'balance' }, fields: [],
            success: ok('Balance loaded.', { balance: 15250.5 }),
            error: no(401, 'Invalid API key.')
        },
        {
            id: 'plans', icon: 'fa-list', title: 'Plans and prices', text: 'Your live API prices. Get plan_id, exam_id and disco from here before buying.',
            body: { service: 'plans', of: 'data' },
            fields: [['of', 'data, tv, exam or electricity']],
            success: ok('Plans loaded.', { plans: { mtn: [{ plan_id: '1', name: '1GB', price: 230 }], airtel: [], glo: [], '9mobile': [] } }),
            error: no(400, 'Set "of" to data, tv, exam or electricity.')
        },
        {
            id: 'data', icon: 'fa-wifi', title: 'Buy data', text: 'Send a data bundle to any number.',
            body: { service: 'data', network: 'mtn', plan_id: '1', phone: '08012345678', reference: 'order-000001' },
            fields: [['network', 'mtn, airtel, glo or 9mobile'], ['plan_id', 'From plans'], ['phone', '11 digits, or 13 starting with 234'], ['reference', 'Your unique order ID']],
            success: ok('1GB has been sent to 08012345678.', { balance: 15020.5, reference: 'order-000001' }),
            error: no(402, 'Your wallet balance is not enough. Please fund your wallet.', { reference: 'order-000001' })
        },
        {
            id: 'airtime', icon: 'fa-phone', title: 'Buy airtime', text: 'VTU airtime. You pay the face value.',
            body: { service: 'airtime', network: 'mtn', amount: 100, phone: '08012345678', reference: 'order-000002' },
            fields: [['network', 'mtn, airtel, glo or 9mobile'], ['amount', 'Whole number, 50 to 50000'], ['phone', '11 digits, or 13 starting with 234'], ['reference', 'Your unique order ID']],
            success: ok('Airtime of 100 NGN sent to 08012345678.', { balance: 14920.5, reference: 'order-000002' }),
            error: no(422, 'The purchase could not be completed. You have not been charged.', { reference: 'order-000002' })
        },
        {
            id: 'tv', icon: 'fa-tv', title: 'TV subscription', text: 'Renew DSTV, GOTV or StarTimes. Confirm the IUC number with your customer before sending.',
            body: { service: 'tv', provider: 'GOTV', plan_id: '1', iuc: '1234567890', reference: 'order-000003' },
            fields: [['provider', 'DSTV, GOTV or STARTIMES'], ['plan_id', 'From plans'], ['iuc', '10 digits'], ['phone', 'Optional'], ['reference', 'Your unique order ID']],
            success: ok('GOtv Jinja has been renewed for 1234567890.', { balance: 11020.5, reference: 'order-000003' }),
            error: no(404, 'This package is not available.')
        },
        {
            id: 'exam', icon: 'fa-graduation-cap', title: 'Exam pins', text: 'WAEC, NECO, NABTEB and JAMB. Pins come back in the response, so save them.',
            body: { service: 'exam', exam: 'waec', exam_id: '1', quantity: 1, reference: 'order-000004' },
            fields: [['exam', 'waec, neco, nabteb or jamb'], ['exam_id', 'From plans'], ['quantity', '1 to 10, default 1'], ['profile_code', '10 digits, only when the plan has "profile": true'], ['phone', 'Optional'], ['reference', 'Your unique order ID']],
            success: ok('WAEC Result Checker purchased successfully.', { balance: 7620.5, pins: [{ pin: '123456789012', serial: 'WRN123456789' }], reference: 'order-000004' }),
            error: no(400, 'Send a 10 digit profile_code.')
        },
        {
            id: 'electricity', icon: 'fa-bolt', title: 'Electricity', text: 'Prepaid and postpaid bills. A service charge may be added to the amount. Confirm the meter number before sending.',
            body: { service: 'electricity', disco: '1', meter: '45012345678', meter_type: 'prepaid', amount: 1000, reference: 'order-000005' },
            fields: [['disco', 'From plans'], ['meter', '6 to 20 digits'], ['meter_type', 'prepaid or postpaid'], ['amount', 'Whole number, 500 to 500000'], ['phone', 'Optional'], ['reference', 'Your unique order ID']],
            success: ok('Electricity payment successful.', { balance: 6620.5, token: '1234-5678-9012-3456-7890', units: '14.2', reference: 'order-000005' }),
            error: no(503, 'This item is temporarily unavailable.')
        },
        {
            id: 'status', icon: 'fa-magnifying-glass', title: 'Check status', text: 'The request worked when code is 200. The status field then tells you the result of the order.',
            body: { service: 'status', reference: 'order-000001' },
            fields: [['reference', 'The reference you sent with the order']],
            success: ok('Transaction is success.', { reference: 'order-000001', amount: 230 }),
            error: no(404, 'No transaction with this reference.')
        }
    ];

    var good = [
        ['200', 'OK', 'The request worked. For a purchase it means delivered. For status, read the status field.'],
        ['202', 'Pending', 'Accepted but not confirmed. Do not send a new order. Check status with the same reference.']
    ];
    var errors = [
        ['400', 'Bad request', 'A field is missing or wrong. The message names it. Fix it and send again.'],
        ['401', 'Unauthorized', 'The key is missing, wrong, deleted or used on the wrong URL.'],
        ['402', 'Insufficient balance', 'Fund your wallet. You were not charged.'],
        ['403', 'Forbidden', 'API access is not active on this account.'],
        ['404', 'Not found', 'Unknown plan, package, exam, disco or reference.'],
        ['422', 'Failed', 'The purchase could not be completed. You were not charged.'],
        ['500', 'Server error', 'Read status. If it is pending, check the order before you retry.'],
        ['503', 'Unavailable', 'The item or service is temporarily off. Try again later.']
    ];

    function literal(value) {
        return typeof value === 'number' ? String(value) : "'" + value + "'";
    }

    function pairs(body, join) {
        return Object.keys(body).map(function (k) { return join(k, literal(body[k])); });
    }

    var languages = {
        js: function (body) {
            return "const response = await fetch('" + URLS[env] + "', {\n" +
                "  method: 'POST',\n" +
                "  headers: {\n" +
                "    Authorization: 'Bearer YOUR_KEY',\n" +
                "    'Content-Type': 'application/json'\n" +
                "  },\n" +
                "  body: JSON.stringify({\n" +
                pairs(body, function (k, v) { return '    ' + k + ': ' + v; }).join(',\n') + "\n" +
                "  })\n" +
                "});\n" +
                "const result = await response.json();\n" +
                "console.log(result.status, result.message);";
        },
        php: function (body) {
            return "<?php\n" +
                "$ch = curl_init('" + URLS[env] + "');\n" +
                "curl_setopt_array($ch, [\n" +
                "    CURLOPT_POST => true,\n" +
                "    CURLOPT_RETURNTRANSFER => true,\n" +
                "    CURLOPT_TIMEOUT => 60,\n" +
                "    CURLOPT_HTTPHEADER => [\n" +
                "        'Authorization: Bearer YOUR_KEY',\n" +
                "        'Content-Type: application/json'\n" +
                "    ],\n" +
                "    CURLOPT_POSTFIELDS => json_encode([\n" +
                pairs(body, function (k, v) { return "        '" + k + "' => " + v; }).join(',\n') + "\n" +
                "    ])\n" +
                "]);\n" +
                "$result = json_decode(curl_exec($ch), true);\n" +
                "curl_close($ch);\n" +
                "echo $result ? $result['status'] . ': ' . $result['message'] : 'pending';";
        },
        node: function (body) {
            return "const https = require('https');\n\n" +
                "const data = JSON.stringify({\n" +
                pairs(body, function (k, v) { return '  ' + k + ': ' + v; }).join(',\n') + "\n" +
                "});\n\n" +
                "const req = https.request('" + URLS[env] + "', {\n" +
                "  method: 'POST',\n" +
                "  timeout: 60000,\n" +
                "  headers: {\n" +
                "    Authorization: 'Bearer YOUR_KEY',\n" +
                "    'Content-Type': 'application/json',\n" +
                "    'Content-Length': Buffer.byteLength(data)\n" +
                "  }\n" +
                "}, (res) => {\n" +
                "  let text = '';\n" +
                "  res.on('data', (part) => (text += part));\n" +
                "  res.on('end', () => console.log(JSON.parse(text)));\n" +
                "});\n\n" +
                "req.on('timeout', () => req.destroy(new Error('timeout')));\n" +
                "req.on('error', () => console.log('pending: check status'));\n" +
                "req.end(data);";
        }
    };

    function esc(text) {
        return AD.esc(text);
    }

    function terminal(title, code, extra) {
        return '<div class="term ' + extra + '"><div class="term-bar"><b>' + title + '</b>' +
            '<button type="button" data-copy aria-label="Copy"><i class="fa-regular fa-copy"></i></button></div><pre>' + esc(code) + '</pre></div>';
    }

    function card(e) {
        var table = e.fields.length
            ? '<div class="scroll"><table><tbody>' + e.fields.map(function (f) { return '<tr><th>' + f[0] + '</th><td>' + esc(f[1]) + '</td></tr>'; }).join('') + '</tbody></table></div>'
            : '';
        return '<section class="doc glow" id="' + e.id + '"><div class="head-line"><i class="fa-solid ' + e.icon + '"></i><h2>' + e.title + '</h2></div>' +
            '<p>' + e.text + '</p>' +
            '<div class="url"><span class="method">POST</span><span data-url></span><button type="button" data-copyurl aria-label="Copy URL"><i class="fa-regular fa-copy"></i></button></div>' +
            table +
            '<div class="term" data-endpoint="' + e.id + '"><div class="term-bar"><b>Request</b>' +
            '<button type="button" data-lang="js" class="on">JS</button><button type="button" data-lang="php">PHP</button><button type="button" data-lang="node">Node.js</button>' +
            '<button type="button" data-copy aria-label="Copy"><i class="fa-regular fa-copy"></i></button></div><pre></pre></div>' +
            terminal('Success response', JSON.stringify(e.success, null, 2), 'good') +
            terminal('Error response', JSON.stringify(e.error, null, 2), 'fail') +
            '</section>';
    }

    function codes(list, tone) {
        return list.map(function (c) {
            var color = c[0] === '202' ? 'wait' : tone;
            return '<div><strong class="' + color + '">' + c[0] + '</strong><p><b>' + c[1] + '</b><span>' + c[2] + '</span></p></div>';
        }).join('');
    }

    function byId(id) {
        return document.getElementById(id);
    }

    function render() {
        document.querySelectorAll('[data-url]').forEach(function (el) { el.textContent = URLS[env]; });
        document.querySelectorAll('[data-endpoint]').forEach(function (box) {
            var found = endpoints.filter(function (e) { return e.id === box.dataset.endpoint; })[0];
            box.querySelector('pre').textContent = languages[box.querySelector('[data-lang].on').dataset.lang](found.body);
        });
    }

    byId('endpoints').style.display = 'contents';
    byId('endpoints').innerHTML = endpoints.map(card).join('');
    byId('good').innerHTML = codes(good, 'ok');
    byId('errors').innerHTML = codes(errors, 'bad');
    byId('toc').innerHTML = [['start', 'Quick start'], ['auth', 'Request'], ['retry', 'Retries']]
        .concat(endpoints.map(function (e) { return [e.id, e.title]; }))
        .concat([['prices', 'Price lists'], ['webhooks', 'Webhook'], ['codes', 'Codes'], ['sandbox', 'Sandbox'], ['support', 'Support']])
        .map(function (l) { return '<a href="#' + l[0] + '">' + l[1] + '</a>'; }).join('');
    render();

    document.addEventListener('click', function (event) {
        var button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.env) {
            env = button.dataset.env;
            document.querySelectorAll('[data-env]').forEach(function (b) { b.classList.toggle('on', b === button); });
            render();
        } else if (button.dataset.lang) {
            button.parentNode.querySelectorAll('[data-lang]').forEach(function (b) { b.classList.toggle('on', b === button); });
            render();
        } else if (button.hasAttribute('data-copyurl')) {
            AD.copy(URLS[env]);
        } else if (button.hasAttribute('data-copy')) {
            AD.copy(button.closest('.term').querySelector('pre').textContent);
        }
    });

    if (location.hash) {
        var target = document.getElementById(location.hash.slice(1));
        if (target) target.scrollIntoView();
    }
})();
