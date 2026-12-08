/*! data.savin.js v1.1
 * Data fetching template for Savin: fetch, parse, cache, poll, stream, share ONE source between many elements, bind values, repeat templates.
 * Works with graft.savin.js (charts: src="@name"), animate.jss.savin.js (sv-count counters), component.savin.js (anything inside slides).
 * Load order: data.savin.js BEFORE graft.savin.js (graft calls Savin.data.load when it exists, plain fetch otherwise).
 * CSS pair: animate.jss.savin.css (sv-loading / sv-error / sv-flash feedback, sv-source { display: none }).
 *
 * 1. DECLARE A SOURCE (HTML)
 *    <sv-source name="sales" src="/api/sales.json" path="result.rows" poll="5000" cache="2000" timeout="10000" retry="2"></sv-source>
 *      type="json|csv|tsv|ndjson|text" (default: sniffed)   method  headers-json='{"X-Key":"1"}'  params='{"year":2026}'  body='{"q":1}'
 *      credentials="include"  transform="name" (Savin.data.transforms.name)  manual (do not fetch on load)  stream="sse|ws"  max="5000" (stream buffer)
 *      static data:  <sv-source name="rows" data='[{"x":1,"y":2}]'></sv-source>   or   <sv-source name="rows"><script type="application/json">[...]</script></sv-source>
 *      src may be a data: URL, a relative URL, or any URL your server allows (CORS applies).
 *
 * 2. USE IT
 *    charts      <sv-line-chart src="@sales" path="series" poll="0"></sv-line-chart>          (src="@name.deep.path" also works)
 *    values      <b sv-bind="@sales.totals.revenue" sv-format="compact" sv-prefix="$" sv-count></b>
 *                <span sv-bind="@sales.status" sv-bind-to="class:is-live"></span>
 *                sv-bind-to = text (default) | value | json | hidden | attr:NAME | class:NAME | style:PROP | chart | count
 *                sv-format sv-decimals sv-locale sv-prefix sv-suffix sv-empty="-" sv-bind-flash="off" sv-bind-mode="append" (live charts)
 *    lists       <template sv-each="@sales.rows" sv-into="#tbody" sv-empty="#none">  <tr><td>{{name}}</td><td>{{value|compact}}</td></tr> </template>
 *                {{path|filter:arg|filter}}  {{$i}} index  {{$}} the item.  filters: compact percent pct currency[:USD] number[:2] upper lower date time datetime ago json default:text
 *    buttons     <button sv-refresh="@sales">Reload</button>      sv-refresh="all"
 *
 *    settings    <sv-source name="sales" settings="{ src:'/api/sales.json', path:'result.rows', poll:5000, params:{year:2026}, }"></sv-source>
 *                one relaxed-JSON attribute instead of many (single quotes, unquoted keys, trailing commas are fine). A real attribute wins over settings.
 *    forms       <form sv-post="/api/contact" sv-success="Thanks!" sv-redirect="/thanks.html">  ...  <button>Send</button></form>
 *                sv-post|sv-put|sv-patch|sv-delete|sv-get  sv-into="@name"  sv-error  sv-message="#box"  sv-reset="false"  sv-headers  (see the FORMS block below)
 *
 * 3. JAVASCRIPT
 *    var s = Savin.data.source('sales', { url: '/api/sales.json', path: 'rows', poll: 5000, transform: function (rows) { return rows; } });
 *    var s2 = Savin.data.source('live', { fn: function (src) { return fetch(...).then(r => r.json()); } });     // any promise-returning function
 *    s.refresh()  s.set(data)  s.push(item)  s.get()  s.subscribe(function (ev) { ev.type, ev.data })  s.start() s.stop()  s.state ('idle'|'loading'|'ready'|'error')  s.error
 *    Savin.data.get('sales')  Savin.data.refresh('all' | '@sales' | ['a','b'])  Savin.data.load(url | '@name', opts)  Savin.data.parse(text, type)
 *    Savin.data.formatters.myFilter = function (v, arg) { return ...; }       Savin.data.transforms.myName = function (data, source) { return ...; }
 * EVENTS (document, bubble)  sv-data-loading  sv-data-update  sv-data-push  sv-data-error    detail: { name, data, source, error }
 */
(function (w, d) {
  'use strict';
  var S = w.Savin = w.Savin || {};
  if (S.data && S.data.v) return;

  /* ---- shared helpers (same in every Savin js file) ---- */
  S.fmt = S.fmt || function (v, spec, dec, loc, fixed) {
    var n = +v, o;
    spec = spec || '';
    if (spec === 'compact') o = { notation: 'compact', maximumFractionDigits: dec == null ? 1 : dec };
    else if (spec === 'percent') o = { style: 'percent', maximumFractionDigits: dec == null ? 0 : dec, minimumFractionDigits: fixed ? dec : 0 };
    else if (spec === 'pct') { return S.fmt(n, '', dec, loc, fixed) + '%'; }
    else if (spec.indexOf('currency') === 0) o = { style: 'currency', currency: spec.split(':')[1] || 'USD', maximumFractionDigits: dec == null ? 0 : dec, minimumFractionDigits: dec == null ? 0 : dec };
    else o = { maximumFractionDigits: dec == null ? 2 : dec, minimumFractionDigits: fixed && dec != null ? dec : 0 };
    try { return new Intl.NumberFormat(loc || undefined, o).format(n); } catch (e) { return String(n); }
  };
  S.path = S.path || function (o, p) {
    if (p == null || p === '') return o;
    var k = String(p).replace(/\[(\w+)\]/g, '.$1').split('.').filter(Boolean);
    for (var i = 0; i < k.length; i++) { if (o == null) return undefined; o = o[k[i]]; }
    return o;
  };
  S.csv = S.csv || function (text, delim) {
    text = String(text).replace(/^\uFEFF/, '');
    if (!delim) {
      var l = text.split('\n', 1)[0];
      delim = l.split('\t').length > l.split(',').length ? '\t' : (l.split(';').length > l.split(',').length ? ';' : ',');
    }
    var rows = [], row = [], f = '', q = false, i = 0, ch;
    for (; i < text.length; i++) {
      ch = text.charAt(i);
      if (q) { if (ch === '"') { if (text.charAt(i + 1) === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(f); f = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else f += ch;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    if (!rows.length) return [];
    var head = rows[0].map(function (h) { return h.trim(); });
    return rows.slice(1).map(function (r) {
      var o = {};
      head.forEach(function (h, k) {
        var v = r[k] == null ? '' : r[k], t = v.trim();
        o[h] = (t !== '' && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) ? parseFloat(t) : v;
      });
      return o;
    });
  };

  /* ---- small utilities ---- */
  function A(el, n) { var v = el.getAttribute('sv-' + n); return v !== null ? v : el.getAttribute(n); }
  function num(v, def) { var n = parseFloat(v); return isNaN(n) ? def : n; }
  function bool(v, def) { if (v == null) return def; v = String(v).toLowerCase(); return !(v === 'false' || v === 'off' || v === '0' || v === 'no'); }
  function noop() { /* nothing */ }
  function jparse(v, def, loose) {   /* strict JSON first, then the relaxed parser ({a:1,} / single quotes). A plain string stays def unless loose */
    if (v == null || v === '') return def;
    try { return JSON.parse(v); } catch (e) { /* relaxed below */ }
    if (!loose && !/^\s*[\[{]/.test(v)) return def;
    var r = S.parseCfg(v);
    return r == null ? def : r;
  }
  function isObj(v) { return v !== null && typeof v === 'object'; }
  function fire(name, detail, el) { (el || d).dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail })); }
  function reduced(el) { return w.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && !(el.closest && el.closest('[data-motion="always"]')); }
  function safeUrl(v) {   /* control chars / spaces inside the scheme are ignored by browsers ("java\nscript:"), so strip them before testing */
    var t = String(v == null ? '' : v).replace(/[\u0000-\u0020\u00a0\u1680\u2000-\u200d\u2028\u2029\u202f\u205f\u3000\ufeff]+/g, '').toLowerCase();
    return !/^(javascript|vbscript|data:text\/html|data:application\/xhtml)/.test(t);
  }
  var URL_ATTR = /^(href|src|action|formaction|xlink:href|poster|data|background|ping)$/i;

  /* relaxed JSON for settings="{ ... }": accepts single quotes, unquoted keys, trailing commas, // and block comments,
     bare values (palette: ocean, color: #0af) and a missing outer { } . Returns an object / array, or null. */
  S.parseCfg = S.parseCfg || function (src) {
    if (src && typeof src === 'object') return src;
    var s = String(src == null ? '' : src).replace(/^\uFEFF/, ''), n, i = 0;
    if (!s.trim()) return null;
    try { var j = JSON.parse(s); if (j && typeof j === 'object') return j; } catch (e0) { /* relaxed parser below */ }
    s = s.trim().replace(/[,;\s]+$/, '');
    if (s.charAt(0) !== '{' && s.charAt(0) !== '[') s = '{' + s + '}';
    n = s.length;
    function skip() {
      var c, e;
      while (i < n) {
        c = s.charAt(i);
        if (c === ' ' || c === '\n' || c === '\t' || c === '\r') i++;
        else if (c === '/' && s.charAt(i + 1) === '/') { while (i < n && s.charAt(i) !== '\n') i++; }
        else if (c === '/' && s.charAt(i + 1) === '*') { e = s.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; }
        else break;
      }
    }
    function str(q) {
      var out = '', c;
      i++;
      while (i < n && (c = s.charAt(i)) !== q) {
        if (c === '\\' && i + 1 < n) { c = s.charAt(++i); out += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c; } else out += c;
        i++;
      }
      i++;
      return out;
    }
    function bare(stops) {
      var st = i, c;
      while (i < n && stops.indexOf((c = s.charAt(i))) < 0) {
        if (c === '/' && (s.charAt(i + 1) === '/' || s.charAt(i + 1) === '*') && (i === st || /\s/.test(s.charAt(i - 1)))) break;   /* trailing comment, but not http:// */
        i++;
      }
      return s.slice(st, i).trim();
    }
    function val() {
      skip();
      var c = s.charAt(i), t;
      if (c === '{') return obj();
      if (c === '[') return arr();
      if (c === '"' || c === "'" || c === '`') return str(c);
      t = bare(',}]\n;');
      if (t === 'true') return true;
      if (t === 'false') return false;
      if (t === 'null' || t === 'undefined') return null;
      if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return parseFloat(t);
      return t;
    }
    function obj() {
      var o = {}, k, p, c;
      i++;
      for (;;) {
        skip();
        while (s.charAt(i) === ',' || s.charAt(i) === ';') { i++; skip(); }
        if (i >= n) break;
        if (s.charAt(i) === '}') { i++; break; }
        p = i; c = s.charAt(i);
        k = (c === '"' || c === "'") ? str(c) : bare(':,}\n;');
        skip();
        if (s.charAt(i) === ':') { i++; if (k !== '') o[k] = val(); else val(); } else if (k !== '') o[k] = true;
        if (i === p) i++;
      }
      return o;
    }
    function arr() {
      var a = [], p;
      i++;
      for (;;) {
        skip();
        while (s.charAt(i) === ',') { i++; skip(); }
        if (i >= n) break;
        if (s.charAt(i) === ']') { i++; break; }
        p = i; a.push(val());
        if (i === p) i++;
      }
      return a;
    }
    try { return s.charAt(0) === '[' ? arr() : obj(); } catch (e1) { return null; }
  };

  /* ================================================================== requests + parsing */
  function withParams(url, params) {
    if (!params) return url;
    var q = [], k, v;
    for (k in params) { v = params[k]; if (v == null) continue; q.push(encodeURIComponent(k) + '=' + encodeURIComponent(isObj(v) ? JSON.stringify(v) : v)); }
    if (!q.length) return url;
    return url + (url.indexOf('?') < 0 ? '?' : '&') + q.join('&');
  }

  /* request(url, {method, headers, params, body, timeout, retry, retryDelay, signal, credentials}) -> Promise<{text, contentType, status}> */
  function request(url, o) {
    o = o || {};
    var method = String(o.method || 'GET').toUpperCase(), retry = o.retry != null ? o.retry : (method === 'GET' ? 1 : 0),
      delay = o.retryDelay || 400, timeout = o.timeout != null ? o.timeout : 15000, tries = 0;
    function once() {
      var ctrl = w.AbortController ? new AbortController() : null, timedOut = false, tm = 0, onAbort = null;
      if (ctrl && o.signal) {
        if (o.signal.aborted) ctrl.abort(); else { onAbort = function () { ctrl.abort(); }; o.signal.addEventListener('abort', onAbort); }
      }
      if (ctrl && timeout > 0) tm = setTimeout(function () { timedOut = true; ctrl.abort(); }, timeout);
      var init = { method: method, headers: Object.assign({}, o.headers || {}), signal: ctrl ? ctrl.signal : undefined };
      if (o.credentials) init.credentials = o.credentials;
      if (o.body != null && method !== 'GET' && method !== 'HEAD') {
        if (isObj(o.body) && !(w.FormData && o.body instanceof FormData) && !(w.Blob && o.body instanceof Blob)) {
          init.body = JSON.stringify(o.body);
          if (!init.headers['Content-Type'] && !init.headers['content-type']) init.headers['Content-Type'] = 'application/json';
        } else init.body = o.body;
      }
      function done() { clearTimeout(tm); if (onAbort && o.signal) o.signal.removeEventListener('abort', onAbort); }
      return fetch(withParams(url, o.params), init).then(function (r) {
        if (!r.ok) {
          return r.text().then(function (bt) { var e = new Error('HTTP ' + r.status + ' ' + (r.statusText || '') + ' for ' + url); e.status = r.status; e.body = String(bt || '').slice(0, 4000); throw e; }, function () { var e2 = new Error('HTTP ' + r.status + ' for ' + url); e2.status = r.status; throw e2; });
        }
        return r.text().then(function (t) { done(); return { text: t, contentType: r.headers.get('content-type') || '', status: r.status }; });
      }).catch(function (err) {
        done();
        if (timedOut) { var te = new Error('Timeout after ' + timeout + 'ms for ' + url); te.name = 'TimeoutError'; throw te; }
        throw err;
      });
    }
    function attempt() {
      return once().catch(function (err) {
        var aborted = err && err.name === 'AbortError', fatal = err && err.status && err.status < 500 && err.status !== 429 && err.status !== 408;
        if (aborted || fatal || tries >= retry || (o.signal && o.signal.aborted)) throw err;
        var wait = delay * Math.pow(2, tries++) + Math.random() * 100;
        return new Promise(function (res) { setTimeout(res, wait); }).then(attempt);
      });
    }
    return attempt();
  }

  /* parse(text, type, contentType, url) -> data. type: json | csv | tsv | ndjson | text (default: sniffed) */
  function parse(text, type, contentType, url) {
    var s = String(text == null ? '' : text), t = (type || '').toLowerCase(), u = String(url || '').split(/[?#]/)[0].toLowerCase(), ct = String(contentType || '').toLowerCase();
    if (!t) {
      if (/\.ndjson$|\.jsonl$/.test(u) || ct.indexOf('ndjson') >= 0) t = 'ndjson';
      else if (/\.csv$/.test(u) || ct.indexOf('csv') >= 0) t = 'csv';
      else if (/\.tsv$/.test(u) || ct.indexOf('tab-separated') >= 0) t = 'tsv';
      else if (/\.json$/.test(u) || ct.indexOf('json') >= 0) t = 'json';
    }
    var st = s.replace(/^\uFEFF/, '').trim();
    if (t === 'text') return s;
    if (t === 'csv') return S.csv(st, ',');
    if (t === 'tsv') return S.csv(st, '\t');
    if (t === 'ndjson') return st.split('\n').filter(function (l) { return l.trim(); }).map(function (l) { return JSON.parse(l); });
    if (t === 'json') return st === '' ? null : JSON.parse(st);
    /* sniff */
    if (st === '') return null;
    try { return JSON.parse(st); } catch (e) {
      if (st.charAt(0) === '{' && st.indexOf('\n') > 0) { try { return parse(st, 'ndjson'); } catch (e2) { /* fall through */ } }
      if (st.indexOf('\n') > 0 || st.indexOf(',') > 0) return S.csv(st);
      return s;
    }
  }

  /* ================================================================== sources */
  var sources = {}, links = {};              /* links[name] = Set of bound elements waiting for / using a source */
  var transforms = {}, formatters = {};

  function Source(name, cfg) {
    this.name = name; this.cfg = {}; this.data = undefined; this.state = 'idle'; this.error = null; this.updated = 0;
    this.subs = []; this.inflight = null; this.polling = false; this.pt = 0; this.waiting = false; this.stream = null;
    this.configure(cfg);
  }
  Source.prototype = {
    configure: function (cfg) {
      var k; cfg = cfg || {};
      for (k in cfg) this.cfg[k] = cfg[k];
      if (typeof this.cfg.transform === 'string') this.cfg.transform = transforms[this.cfg.transform] || null;
      if (cfg.data !== undefined && !this.cfg.url && !this.cfg.fn) this.set(cfg.data);
      return this;
    },
    get: function () { return this.data; },
    subscribe: function (fn) {
      var s = this; s.subs.push(fn);
      if (s.state === 'ready') { try { fn({ type: 'update', data: s.data, source: s }); } catch (e) { /* ignore */ } }
      return function () { var i = s.subs.indexOf(fn); if (i >= 0) s.subs.splice(i, 1); };
    },
    _emit: function (type, extra) {
      var s = this, ev = { type: type, name: s.name, data: s.data, source: s, error: s.error, item: extra && extra.item }, i;
      for (i = 0; i < s.subs.length; i++) { try { s.subs[i](ev); } catch (e) { if (w.console) console.error('[data.savin] subscriber', e); } }
      react(s, ev);
      fire('sv-data-' + type, { name: s.name, data: s.data, source: s, error: s.error, item: ev.item });
    },
    set: function (data) {
      this.data = data; this.state = 'ready'; this.error = null; this.updated = Date.now();
      this._emit('update');
      return this;
    },
    push: function (item) {
      var s = this, max = s.cfg.max || 5000;
      if (!Array.isArray(s.data)) s.data = s.data == null ? [] : [s.data];
      (Array.isArray(item) ? item : [item]).forEach(function (it) { s.data.push(it); });
      if (s.data.length > max) s.data.splice(0, s.data.length - max);
      s.state = 'ready'; s.updated = Date.now();
      s._emit('push', { item: Array.isArray(item) ? item[item.length - 1] : item });
      return s;
    },
    fresh: function () { var c = this.cfg.cache; return this.state === 'ready' && (!c || Date.now() - this.updated < c); },
    refresh: function () {
      var s = this, cfg = s.cfg;
      if (s.inflight) return s.inflight;
      if (cfg.stream || (!cfg.url && typeof cfg.fn !== 'function')) return Promise.resolve(s.data);
      var ctrl = w.AbortController ? new AbortController() : null;
      s.ctrl = ctrl; s.state = 'loading'; s.error = null; s._emit('loading');
      var p = Promise.resolve().then(function () {
        if (typeof cfg.fn === 'function') return cfg.fn(s, { signal: ctrl && ctrl.signal });
        return request(cfg.url, { method: cfg.method, headers: cfg.headers, params: cfg.params, body: cfg.body, timeout: cfg.timeout, retry: cfg.retry, credentials: cfg.credentials, signal: ctrl && ctrl.signal })
          .then(function (r) { return parse(r.text, cfg.type, r.contentType, cfg.url); });
      }).then(function (raw) {
        if (cfg.path) raw = S.path(raw, cfg.path);
        if (typeof cfg.transform === 'function') raw = cfg.transform(raw, s);
        s.inflight = null; s.set(raw); return s.data;
      }, function (err) {
        s.inflight = null;
        if (err && err.name === 'AbortError') { if (s.state === 'loading') s.state = s.data === undefined ? 'idle' : 'ready'; return s.data; }
        s.state = 'error'; s.error = err; s._emit('error'); throw err;
      });
      s.inflight = p;
      return p;
    },
    abort: function () { if (this.ctrl) { try { this.ctrl.abort(); } catch (e) { /* ignore */ } } return this; },
    start: function () {
      var s = this, ms = num(s.cfg.poll, 0);
      if (ms >= 200 && !s.polling) { s.polling = true; s._tick(); }
      if (s.cfg.stream && !s.stream) connect(s);
      return s;
    },
    stop: function () {
      var s = this; s.polling = false; s.wantStream = false; clearTimeout(s.pt);
      if (s.stream) { try { s.stream.close(); } catch (e) { /* ignore */ } s.stream = null; }
      return s;
    },
    _tick: function () {
      var s = this; clearTimeout(s.pt);
      if (!s.polling) return;
      s.pt = setTimeout(function () {
        if (d.hidden) { s.waiting = true; return; }
        s.refresh().catch(noop).then(function () { s._tick(); });
      }, Math.max(200, num(s.cfg.poll, 0)));
    },
    destroy: function () { this.stop(); this.abort(); this.subs = []; delete sources[this.name]; }
  };
  d.addEventListener('visibilitychange', function () {
    if (d.hidden) return;
    Object.keys(sources).forEach(function (k) { var s = sources[k]; if (s.polling && s.waiting) { s.waiting = false; s.refresh().catch(noop).then(function () { s._tick(); }); } });
  });

  function connect(s) {
    var cfg = s.cfg, kind = String(cfg.stream).toLowerCase(), tries = 0;
    function onMsg(text) {
      var v; try { v = JSON.parse(text); } catch (e) { v = text; }
      if (cfg.path && isObj(v)) v = S.path(v, cfg.path);
      if (typeof cfg.transform === 'function') v = cfg.transform(v, s);
      if (cfg.append === false) s.set(v); else s.push(v);
    }
    function open() {
      if (!s.polling && !s.wantStream) return;
      try {
        if (kind === 'ws') {
          var ws = new WebSocket(cfg.url); s.stream = ws;
          ws.onmessage = function (e) { onMsg(e.data); };
          ws.onopen = function () { tries = 0; };
          ws.onclose = function () { if (s.stream === ws) { s.stream = null; setTimeout(open, Math.min(15000, 500 * Math.pow(2, tries++))); } };
        } else {
          var es = new EventSource(cfg.url, cfg.credentials === 'include' ? { withCredentials: true } : undefined); s.stream = es;
          es.onmessage = function (e) { onMsg(e.data); };
          es.onerror = function () { s.error = new Error('stream error for ' + cfg.url); s._emit('error'); };
        }
      } catch (err) { s.error = err; s._emit('error'); }
    }
    s.wantStream = true;
    open();
  }

  function parseSpec(spec) {
    spec = String(spec || '').trim();
    if (spec.charAt(0) === '@') spec = spec.slice(1);
    var m = /^([\w-]+)(?:\.|(?=\[))?(.*)$/.exec(spec);
    return m ? { name: m[1], path: m[2] || '' } : { name: spec, path: '' };
  }

  function source(name, cfg) {
    var s = sources[name];
    if (!s) {
      s = sources[name] = new Source(name, cfg);
      if (links[name]) links[name].forEach(function (el) {
        if (el.localName === 'template') { if (s.state === 'ready') renderTemplate(el, s); }   /* v1.1: applyBinding wrote "—" into the <template> */
        else applyBinding(el, s, { type: 'update' });
      });
      if (!cfg || cfg.auto !== false) {
        Promise.resolve().then(function () {
          if (!s.cfg.stream && (s.cfg.url || typeof s.cfg.fn === 'function')) s.refresh().catch(noop);
          s.start();
        });
      }
    } else if (cfg) {
      var had = s.cfg.url, had2 = s.cfg.poll;
      s.configure(cfg);
      if (cfg.auto !== false && (cfg.url && cfg.url !== had)) s.refresh().catch(noop);
      if (cfg.poll !== undefined && cfg.poll !== had2) { s.stop(); s.start(); }
    }
    return s;
  }

  /* load(src, opts): the entry point graft.savin.js uses. src = URL or '@name[.path]' */
  function load(src, o) {
    o = o || {};
    src = String(src);
    if (src.charAt(0) === '@') {
      var sp = parseSpec(src), s = sources[sp.name];
      if (!s) return Promise.reject(new Error('Unknown data source @' + sp.name));
      var pick = function (v) { var p = [sp.path, o.path].filter(Boolean).join('.'); return p ? S.path(v, p) : v; };
      if (!o.force && s.inflight) return s.inflight.then(pick);
      if (!o.force && s.fresh()) return Promise.resolve(pick(s.data));
      if (!o.force && s.state === 'ready' && !s.cfg.cache) return Promise.resolve(pick(s.data));
      return s.refresh().then(pick);
    }
    return request(src, { method: o.method, headers: o.headers, params: o.params, body: o.body, timeout: o.timeout, retry: o.retry, credentials: o.credentials, signal: o.signal })
      .then(function (r) { var v = parse(r.text, o.type, r.contentType, src); return o.path ? S.path(v, o.path) : v; });
  }

  function refresh(spec) {
    var names = spec === 'all' || spec == null ? Object.keys(sources) : [].concat(spec).map(function (x) { return parseSpec(x).name; });
    return Promise.all(names.map(function (n) { var s = sources[n]; return s ? s.refresh().catch(noop) : null; }));
  }

  /* ================================================================== formatting + bindings */
  formatters.compact = function (v) { return S.fmt(v, 'compact'); };
  formatters.percent = function (v, a) { return S.fmt(v, 'percent', a != null ? +a : null); };
  formatters.pct = function (v, a) { return S.fmt(v, 'pct', a != null ? +a : null); };
  formatters.currency = function (v, a) { return S.fmt(v, 'currency' + (a ? ':' + a : '')); };
  formatters.number = function (v, a) { return S.fmt(v, '', a != null ? +a : null, undefined, a != null); };
  formatters.upper = function (v) { return String(v).toUpperCase(); };
  formatters.lower = function (v) { return String(v).toLowerCase(); };
  formatters.json = function (v) { return JSON.stringify(v); };
  formatters.date = function (v) { var t = new Date(v); return isNaN(t) ? String(v) : t.toLocaleDateString(); };
  formatters.time = function (v) { var t = new Date(v); return isNaN(t) ? String(v) : t.toLocaleTimeString(); };
  formatters.datetime = function (v) { var t = new Date(v); return isNaN(t) ? String(v) : t.toLocaleString(); };
  formatters.ago = function (v) {
    var t = new Date(v).getTime(); if (isNaN(t)) return String(v);
    var s = Math.round((Date.now() - t) / 1000), u = [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]], i;
    if (s < 1) return 'now';
    for (i = 0; i < u.length; i++) if (s >= u[i][1]) return Math.floor(s / u[i][1]) + u[i][0] + ' ago';
    return 'now';
  };
  formatters['default'] = function (v, a) { return v == null || v === '' ? a : v; };

  function applyFilters(v, chain) {
    for (var i = 0; i < chain.length; i++) {
      var p = chain[i].trim(), k = p.indexOf(':'), name = k < 0 ? p : p.slice(0, k), arg = k < 0 ? undefined : p.slice(k + 1);
      if (formatters[name]) v = formatters[name](v, arg);
    }
    return v;
  }

  function show(el, v) {
    if (v === undefined || v === null || (typeof v === 'number' && isNaN(v))) return A(el, 'empty') != null ? A(el, 'empty') : '\u2014';
    var spec = A(el, 'format'), dec = num(A(el, 'decimals'), null), loc = A(el, 'locale'), pre = A(el, 'prefix') || '', suf = A(el, 'suffix') || '', out;
    if (spec && formatters[spec.split(':')[0]] && !/^(compact|percent|pct|currency)/.test(spec)) out = applyFilters(v, [spec]);
    else if (typeof v === 'number' || (spec && isFinite(+v) && v !== '' && v !== true && v !== false)) out = S.fmt(+v, spec || '', dec, loc, dec != null);
    else out = isObj(v) ? JSON.stringify(v) : String(v);
    return pre + out + suf;
  }

  function mode(el) {
    var m = A(el, 'bind-to');
    if (m) return m;
    if (typeof el.setData === 'function') return 'chart';
    if (el.hasAttribute('sv-count')) return 'count';
    var t = el.localName;
    return (t === 'input' || t === 'select' || t === 'textarea') ? 'value' : 'text';
  }

  function applyBinding(el, s, ev) {
    if (!el.isConnected) { var set = links[s.name]; if (set) set['delete'](el); return; }
    var spec = parseSpec(el.getAttribute('sv-bind')), m = mode(el), flash = bool(A(el, 'bind-flash'), true);
    if (ev && ev.type === 'loading') { el.classList.add('sv-loading'); el.classList.remove('sv-error'); return; }
    if (ev && ev.type === 'error') { el.classList.remove('sv-loading'); el.classList.add('sv-error'); el.setAttribute('data-error', s.error ? s.error.message : 'error'); return; }
    el.classList.remove('sv-loading', 'sv-error'); el.removeAttribute('data-error');
    var val = spec.path ? S.path(s.data, spec.path) : s.data, key = m === 'chart' ? s.updated : JSON.stringify(val === undefined ? null : val).slice(0, 4000);
    if (ev && ev.type === 'push' && m === 'chart' && A(el, 'bind-mode') === 'append' && typeof el.addPoint === 'function') {
      var it = ev.item, vp = A(el, 'bind-value'), lp = A(el, 'bind-label');
      var y = vp ? S.path(it, vp) : (isObj(it) ? (it.value != null ? it.value : it.y) : it);
      var lb = lp ? S.path(it, lp) : (isObj(it) ? (it.label != null ? it.label : it.x) : undefined);
      el.addPoint(y, lb); return;
    }
    if (el._svLast === key && m !== 'chart') return;
    el._svLast = key;
    var j;
    switch (m.split(':')[0]) {
      case 'chart': el.setData(val); break;
      case 'count':
        if (S.anim && typeof val === 'number' && isFinite(val)) S.anim.count(el, val); else el.textContent = show(el, val);
        break;
      case 'value': el.value = val == null ? '' : val; break;
      case 'json': el.textContent = JSON.stringify(val, null, 2); break;
      case 'hidden': el.hidden = !val; break;
      case 'class': j = m.slice(6); if (j) el.classList.toggle(j, !!val); break;
      case 'style': j = m.slice(6); if (j) el.style.setProperty(j, (A(el, 'prefix') || '') + (val == null ? '' : val) + (A(el, 'suffix') || '')); break;
      case 'attr':
        j = m.slice(5);
        if (j && !/^on/i.test(j) && !(URL_ATTR.test(j) && !safeUrl(val))) { if (val == null || val === false) el.removeAttribute(j); else el.setAttribute(j, val === true ? '' : String(val)); }
        break;
      default: el.textContent = show(el, val);
    }
    if (flash && !reduced(el) && !el._svFirst) { el.classList.remove('sv-flash'); void el.offsetWidth; el.classList.add('sv-flash'); setTimeout(function () { el.classList.remove('sv-flash'); }, 950); }
    el._svFirst = false;
  }

  /* ---- templates:  <template sv-each="@name.path" sv-into="#target"> ---- */
  function interpolate(root, item, i) {
    var re = /\{\{\s*([^}|]+?)\s*((?:\|[^}]*)?)\}\}/g;
    function sub(str) {
      return str.replace(re, function (all, p, f) {
        var v = p === '$i' ? i : (p === '$' ? item : S.path(item, p));
        if (f) v = applyFilters(v, f.slice(1).split('|'));
        return v == null ? '' : (isObj(v) ? JSON.stringify(v) : String(v));
      });
    }
    var walker = d.createTreeWalker(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */), n, list = [];
    while ((n = walker.nextNode())) list.push(n);
    list.forEach(function (n2) {
      if (n2.nodeType === 3) { if (n2.nodeValue.indexOf('{{') >= 0) n2.nodeValue = sub(n2.nodeValue); return; }
      Array.prototype.slice.call(n2.attributes).forEach(function (at) {
        if (at.value.indexOf('{{') < 0) return;
        if (/^on/i.test(at.name)) { n2.removeAttribute(at.name); return; }
        var nv = sub(at.value);
        if (URL_ATTR.test(at.name) && !safeUrl(nv)) { n2.removeAttribute(at.name); return; }
        n2.setAttribute(at.name, nv);
      });
    });
  }
  function renderTemplate(t, s) {
    var spec = parseSpec(t.getAttribute('sv-each')), data = spec.path ? S.path(s.data, spec.path) : s.data, host, ref, i, frag, rows;
    if (data == null) data = [];
    if (!Array.isArray(data)) data = isObj(data) ? Object.keys(data).map(function (k) { return { key: k, value: data[k] }; }) : [data];
    var max = num(t.getAttribute('sv-max'), 0);
    if (max > 0) data = data.slice(0, max);
    var into = t.getAttribute('sv-into');
    host = into ? d.querySelector(into) : t.parentNode;
    if (!host) return;
    ref = into ? null : t.nextSibling;
    (t._gen || []).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    t._gen = [];
    frag = d.createDocumentFragment();
    for (i = 0; i < data.length; i++) {
      rows = t.content.cloneNode(true);
      interpolate(rows, data[i], i);
      Array.prototype.forEach.call(rows.childNodes, function (n) { t._gen.push(n); });
      frag.appendChild(rows);
    }
    host.insertBefore(frag, into ? null : (ref && ref.parentNode === host ? ref : null));
    var emptySel = t.getAttribute('sv-empty'), em = emptySel ? d.querySelector(emptySel) : null;
    if (em) em.hidden = data.length > 0;
    t.dispatchEvent(new CustomEvent('sv-data-render', { bubbles: true, detail: { count: data.length, name: s.name } }));
  }

  /* react to a source event: bound elements, templates, charts that point at it with src="@name" */
  function react(s, ev) {
    var set = links[s.name];
    if (set) set.forEach(function (el) {
      if (el.localName === 'template') { if (ev.type === 'update' || ev.type === 'push') renderTemplate(el, s); }
      else applyBinding(el, s, ev);
    });
    if (ev.type === 'update' || ev.type === 'push') {
      Array.prototype.forEach.call(d.querySelectorAll('[src^="@' + s.name + '"],[sv-src^="@' + s.name + '"]'), function (el) {
        if (typeof el.setData !== 'function' || el.hasAttribute('sv-bind')) return;
        var sp = parseSpec(el.getAttribute('src') || el.getAttribute('sv-src'));
        if (sp.name !== s.name) return;
        var p = [sp.path, el.getAttribute('path')].filter(Boolean).join('.');
        el.setData(p ? S.path(s.data, p) : s.data);
      });
    }
  }

  function link(el, spec) {
    var n = parseSpec(spec).name;
    if (!n || (el._svLink === n)) return;
    el._svLink = n; el._svFirst = true;
    (links[n] = links[n] || new Set()).add(el);
    var s = sources[n];
    if (s) {
      if (el.localName === 'template') { if (s.state === 'ready') renderTemplate(el, s); }
      else applyBinding(el, s, { type: s.state === 'loading' ? 'loading' : 'update' });
    }
  }

  /* ================================================================== <sv-source> element */
  var SRC_ATTRS = ['src', 'url', 'path', 'poll', 'type', 'method', 'headers-json', 'params', 'body', 'cache', 'timeout', 'retry', 'transform', 'stream', 'data', 'credentials', 'max', 'manual', 'settings', 'setting', 'options', 'config'];
  /* settings="{ src:'/api/x', path:'rows', poll:5000, params:{year:2026}, headers:{...}, }" : the same options as the attributes, one relaxed-JSON attribute.
     A real attribute on the tag wins over settings. */
  function settingsOf(el) {
    var names = ['settings', 'setting', 'options', 'config'], i, a = null, o, c = {}, k, v, key;
    for (i = 0; i < names.length; i++) { a = el.getAttribute(names[i]); if (a != null && a.trim() !== '') break; a = null; }
    if (a == null) return c;
    o = S.parseCfg(a);
    if (!o || typeof o !== 'object' || Array.isArray(o)) { if (w.console) console.warn('[data.savin] settings could not be read:', a.slice(0, 80)); return c; }
    for (k in o) {
      v = o[k]; key = String(k).replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
      switch (key) {
        case 'src': case 'url': c.url = String(v); break;
        case 'headers': case 'headers-json': c.headers = v; break;
        case 'retry-delay': c.retryDelay = num(v, 400); break;
        case 'manual': if (v) c.auto = false; break;
        case 'auto': if (v === false) c.auto = false; break;
        case 'poll': case 'cache': case 'timeout': case 'retry': case 'max': c[key] = num(v, 0); break;
        default: c[key] = v;
      }
    }
    return c;
  }
  function cfgFrom(el) {
    var c = settingsOf(el), v;
    if ((v = el.getAttribute('src') || el.getAttribute('url'))) c.url = v;
    if ((v = el.getAttribute('path'))) c.path = v;
    if ((v = el.getAttribute('poll'))) c.poll = num(v, 0);
    if ((v = el.getAttribute('type'))) c.type = v;
    if ((v = el.getAttribute('method'))) c.method = v;
    if ((v = el.getAttribute('headers-json'))) c.headers = jparse(v, {}, true);
    if ((v = el.getAttribute('params'))) c.params = jparse(v, {}, true);
    if ((v = el.getAttribute('body'))) c.body = jparse(v, v);
    if ((v = el.getAttribute('cache'))) c.cache = num(v, 0);
    if ((v = el.getAttribute('timeout'))) c.timeout = num(v, 15000);
    if ((v = el.getAttribute('retry'))) c.retry = num(v, 1);
    if ((v = el.getAttribute('max'))) c.max = num(v, 5000);
    if ((v = el.getAttribute('transform'))) c.transform = v;
    if ((v = el.getAttribute('stream'))) c.stream = v;
    if ((v = el.getAttribute('credentials'))) c.credentials = v;
    if (el.hasAttribute('manual')) c.auto = false;
    var inline = el.getAttribute('data');
    if (inline == null) { var sc = el.querySelector('script[type="application/json"],script[type="text/csv"]'); if (sc) inline = sc.textContent; }
    if (inline != null && !c.url) c.data = parse(inline, el.getAttribute('type') || c.type || '');
    return c;
  }
  function mountSource(el) {
    var name = el.getAttribute('name');
    if (!name || el._svSrc) return;
    el._svSrc = true;
    el.hidden = true;
    var s = source(name, cfgFrom(el));
    el.source = s;
  }
  var defined = false;
  function define() {
    if (!w.customElements || !w.HTMLElement || customElements.get('sv-source')) return;
    var Cls = class extends HTMLElement {
      static get observedAttributes() { return SRC_ATTRS; }
      connectedCallback() { var el = this; if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', function () { mountSource(el); }, { once: true }); else mountSource(el); }
      disconnectedCallback() { var el = this; Promise.resolve().then(function () { if (!el.isConnected && el.source && bool(el.getAttribute('keep'), false) === false) { el.source.destroy(); el._svSrc = false; el.source = null; } }); }
      attributeChangedCallback(n, o, v) {
        if (o === v || !this.source) return;
        var src = this.source, sig = function () { var k = src.cfg; return [k.url, k.path, k.method, JSON.stringify(k.params), JSON.stringify(k.body)].join('|'); }, before = sig(), c = cfgFrom(this);
        src.configure(c);
        if (sig() !== before && (src.cfg.url || typeof src.cfg.fn === 'function')) { src.abort(); src.inflight = null; src.refresh().catch(noop); }
        if (c.poll !== undefined) { src.stop(); src.start(); }
      }
      refresh() { return this.source ? this.source.refresh() : Promise.resolve(); }
      get data() { return this.source ? this.source.data : undefined; }
    };
    customElements.define('sv-source', Cls);
    defined = true;
  }

  /* ================================================================== scan / start */
  function scan(root) {
    root = root || d;
    var q = root.querySelectorAll ? root.querySelectorAll('[sv-bind],template[sv-each],sv-source') : [], i, el;
    if (root.nodeType === 1 && root.matches && root.matches('[sv-bind],template[sv-each],sv-source')) q = [root].concat(Array.prototype.slice.call(q));
    for (i = 0; i < q.length; i++) {
      el = q[i];
      if (el.localName === 'sv-source') { if (!defined) mountSource(el); }
      else if (el.localName === 'template') link(el, el.getAttribute('sv-each'));
      else link(el, el.getAttribute('sv-bind'));
    }
  }
  function unlink(el) {
    var old = el._svLink;
    if (old && links[old]) links[old]['delete'](el);
    el._svLink = null;
    if (el._gen) { el._gen.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); }); el._gen = []; }
  }
  d.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[sv-refresh]');
    if (!b) return;
    var spec = b.getAttribute('sv-refresh') || 'all';
    b.classList.add('sv-loading');
    refresh(spec.indexOf(',') >= 0 ? spec.split(',').map(function (x) { return x.trim(); }) : spec).then(function () { b.classList.remove('sv-loading'); }, function () { b.classList.remove('sv-loading'); });
  });

  S.data = {
    v: '1.1', parseCfg: S.parseCfg, source: source, get: function (n) { return sources[parseSpec(n).name]; }, sources: function () { return Object.keys(sources); },
    load: load, request: request, parse: parse, refresh: refresh, scan: scan, formatters: formatters, transforms: transforms,
    render: function (t) { var s = sources[parseSpec(t.getAttribute('sv-each')).name]; if (s) renderTemplate(t, s); }
  };

  /* ================================================================== forms:  <form sv-post="/api/contact"> */
  /*   sv-post | sv-put | sv-patch | sv-delete | sv-get = URL      sv-into="@name" (put the response into a source: a search form can feed a list / chart)
       sv-path="data.item"  sv-success="Thanks!"  sv-error="Try again"  sv-message="#box" (or an element with sv-form-message inside the form)
       sv-redirect="/thanks.html"  sv-reset="false"  sv-headers='{"X-Key":"1"}'  sv-timeout="15000"  sv-credentials="include"
       JSON is sent unless the form has a chosen file (then multipart).  A <meta name="csrf-token"> is sent as X-CSRF-Token.
       Server 4xx/5xx JSON { message | error | errors: { field: ["text"] } } is shown next to the fields.
       events: sv-form-submit (cancelable), sv-form-invalid, sv-form-success, sv-form-error      JS: Savin.data.submit(form) */
  function formMsg(f, text, kind) {
    var sel = f.getAttribute('sv-message'), box = sel ? d.querySelector(sel) : f.querySelector('[sv-form-message]');
    f.setAttribute('data-state', kind);
    if (!box && S.ui && S.ui.toast) { S.ui.toast(text, { cls: kind === 'error' ? 'bg-red-700 text-white' : 'bg-emerald-600 text-white', ms: 4000 }); return; }
    if (!box) { box = d.createElement('div'); box.setAttribute('sv-form-message', ''); f.appendChild(box); }
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status'); box.setAttribute('data-kind', kind); box.hidden = !text;
    box.textContent = text || '';
  }
  function clearFieldErrors(f) {
    Array.prototype.forEach.call(f.querySelectorAll('[data-sv-err]'), function (n) { n.parentNode.removeChild(n); });
    Array.prototype.forEach.call(f.querySelectorAll('[aria-invalid="true"]'), function (n) { n.removeAttribute('aria-invalid'); n.classList.remove('input-error'); if (n.setCustomValidity) n.setCustomValidity(''); });
  }
  function fieldErrors(f, errs) {
    var any = false;
    Object.keys(errs || {}).forEach(function (k) {
      var inp = f.elements[k], msg = [].concat(errs[k]).join(' ');
      if (!inp || !msg) return;
      if (inp.length && !inp.localName) inp = inp[0];
      any = true;
      inp.setAttribute('aria-invalid', 'true'); inp.classList.add('input-error');
      var t = d.createElement('div'); t.className = 'error-text'; t.setAttribute('data-sv-err', ''); t.textContent = msg;
      if (inp.parentNode) inp.parentNode.insertBefore(t, inp.nextSibling);
      inp.addEventListener('input', function once() { inp.removeEventListener('input', once); if (t.parentNode) t.parentNode.removeChild(t); inp.removeAttribute('aria-invalid'); inp.classList.remove('input-error'); });
    });
    return any;
  }
  function submit(f, btn) {
    var methods = { 'sv-post': 'POST', 'sv-put': 'PUT', 'sv-patch': 'PATCH', 'sv-delete': 'DELETE', 'sv-get': 'GET' }, an, url, method, fd, hasFile = false, data = {}, body, params, headers, meta, sub, ev;
    if (f._svBusy) return Promise.resolve();
    for (an in methods) { if (f.getAttribute(an)) { url = f.getAttribute(an); method = methods[an]; break; } }
    if (btn && btn.getAttribute && btn.getAttribute('formaction')) url = btn.getAttribute('formaction');
    if (!url) return Promise.resolve();
    if (!safeUrl(url)) { formMsg(f, 'Blocked URL', 'error'); return Promise.resolve(); }
    if (f.checkValidity && !f.checkValidity()) { if (f.reportValidity) f.reportValidity(); fire('sv-form-invalid', { form: f }, f); return Promise.resolve(); }
    clearFieldErrors(f);
    fd = w.FormData ? new FormData(f) : null;
    if (fd) fd.forEach(function (v, k) {
      if (typeof v !== 'string') { if (v && (v.size > 0 || v.name)) hasFile = true; return; }
      if (Object.prototype.hasOwnProperty.call(data, k)) { data[k] = [].concat(data[k]); data[k].push(v); } else data[k] = v;
    });
    if (btn && btn.name && !Object.prototype.hasOwnProperty.call(data, btn.name)) data[btn.name] = btn.value;
    headers = jparse(f.getAttribute('sv-headers'), {}, true) || {};
    meta = d.querySelector('meta[name="csrf-token"]');
    if (meta && !headers['X-CSRF-Token'] && method !== 'GET') headers['X-CSRF-Token'] = meta.getAttribute('content');
    if (method === 'GET') params = data; else body = hasFile ? fd : data;
    ev = new CustomEvent('sv-form-submit', { bubbles: true, cancelable: true, detail: { form: f, url: url, method: method, data: data } });
    if (!f.dispatchEvent(ev)) return Promise.resolve();
    f._svBusy = true; f.classList.add('sv-loading'); f.setAttribute('aria-busy', 'true');
    sub = Array.prototype.filter.call(f.querySelectorAll('button,input[type="submit"]'), function (b) { return (b.type === 'submit' || !b.getAttribute('type')) && !b.disabled; });
    sub.forEach(function (b) { b.disabled = true; });
    function done() { f._svBusy = false; f.classList.remove('sv-loading'); f.removeAttribute('aria-busy'); sub.forEach(function (b) { b.disabled = false; }); }
    return request(url, { method: method, headers: headers, params: params, body: body, timeout: num(f.getAttribute('sv-timeout'), 15000), retry: 0, credentials: f.getAttribute('sv-credentials') || undefined })
      .then(function (r) {
        var out, into, text, to;
        try { out = parse(r.text, f.getAttribute('sv-type') || '', r.contentType, url); } catch (e) { out = r.text; }
        if (f.getAttribute('sv-path')) out = S.path(out, f.getAttribute('sv-path'));
        if ((into = f.getAttribute('sv-into'))) source(parseSpec(into).name, { auto: false }).set(out);
        text = f.getAttribute('sv-success');
        if (text === null) text = out && typeof out === 'object' && out.message ? String(out.message) : (method === 'GET' ? '' : 'Sent');
        if (text) formMsg(f, text, 'success'); else f.setAttribute('data-state', 'success');
        if (bool(f.getAttribute('sv-reset'), method !== 'GET')) f.reset();
        fire('sv-form-success', { form: f, data: out, status: r.status }, f);
        to = f.getAttribute('sv-redirect');
        if (to && safeUrl(to)) w.location.href = to;
        done();
      }, function (err) {
        var j = null, text;
        if (err && err.body) { try { j = JSON.parse(err.body); } catch (e) { j = null; } }
        if (j && j.errors && typeof j.errors === 'object') fieldErrors(f, j.errors);
        text = f.getAttribute('sv-error') || (j && (j.message || (typeof j.error === 'string' && j.error))) || (err && err.name === 'TimeoutError' ? 'Timed out, please try again' : 'Something went wrong');
        formMsg(f, text, 'error');
        fire('sv-form-error', { form: f, error: err, data: j }, f);
        done();
      });
  }
  d.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.localName !== 'form' || e.defaultPrevented ) return;
    if (!(f.hasAttribute('sv-post') || f.hasAttribute('sv-put') || f.hasAttribute('sv-patch') || f.hasAttribute('sv-delete') || f.hasAttribute('sv-get'))) return;
    e.preventDefault();
    submit(f, e.submitter);
  });
  S.data.submit = submit;

  define();
  function start() {
    scan(d);
    new MutationObserver(function (list) {
      list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
    }).observe(d.documentElement, { childList: true, subtree: true });
    new MutationObserver(function (list) {   /* sv-bind / sv-each changed at runtime */
      list.forEach(function (m) {
        var el = m.target, v = el.getAttribute(m.attributeName);
        unlink(el);
        if (v) link(el, v);
      });
    }).observe(d.documentElement, { attributes: true, subtree: true, attributeFilter: ['sv-bind', 'sv-each'] });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
