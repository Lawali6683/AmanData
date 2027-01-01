(function () {
    var TOKENS = [
        ['com', /\/\/[^\n]*/y],
        ['str', /"(?:\\.|[^"\\\n])*"(?=\s*(?::|=>))/y, 'key'],
        ['str', /'(?:\\.|[^'\\\n])*'(?=\s*=>)/y, 'key'],
        ['str', /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/y],
        ['str', /https?:\/\/[^\s'"]+/y],
        ['tag', /<\?php/y],
        ['var', /\$[A-Za-z_]\w*/y],
        ['key', /[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+(?=:)/y],
        ['ctl', /\b(?:await|return|if|else|new|require|import|from|echo)\b/y],
        ['kw', /\b(?:const|let|var|function|async|true|false|null)\b/y],
        ['fn', /\b(?:POST|GET|curl)\b/y],
        ['num', /\b\d+(?:\.\d+)?\b/y],
        ['fn', /[A-Za-z_]\w*(?=\()/y],
        ['key', /[A-Za-z_]\w*(?=\s*:)/y],
        ['var', /[A-Za-z_]\w*/y]
    ];
    var TARGET = '.term pre, .code:not(#keyText):not(#hookSecret):not(#urlText)';
    var done = new WeakSet();

    function paint(node) {
        var text = node.nodeValue;
        if (!text.trim() || text.length > 20000) return;
        var out = document.createDocumentFragment();
        var plain = '';
        var at = 0;
        function flush() {
            if (!plain) return;
            var piece = document.createTextNode(plain);
            done.add(piece);
            out.appendChild(piece);
            plain = '';
        }
        while (at < text.length) {
            var hit = null;
            for (var i = 0; i < TOKENS.length && !hit; i++) {
                var rule = TOKENS[i][1];
                rule.lastIndex = at;
                var found = rule.exec(text);
                if (found) hit = { kind: TOKENS[i][2] || TOKENS[i][0], value: found[0] };
            }
            if (!hit) {
                plain += text[at];
                at += 1;
                continue;
            }
            flush();
            var span = document.createElement('span');
            span.className = 'tk-' + hit.kind;
            var inner = document.createTextNode(hit.value);
            done.add(inner);
            span.appendChild(inner);
            out.appendChild(span);
            at += hit.value.length;
        }
        flush();
        node.parentNode.replaceChild(out, node);
    }

    function run() {
        document.querySelectorAll(TARGET).forEach(function (box) {
            Array.prototype.slice.call(box.childNodes).forEach(function (node) {
                if (node.nodeType === 3 && !done.has(node)) paint(node);
            });
        });
    }

    run();
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
})();
