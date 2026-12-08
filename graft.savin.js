/*! graft.savin.js v1.1
 * SVG charts as custom tags. REQUIRED PAIR: graft.savin.css + graft.savin.js (one without the other does nothing useful).
 * Optional: data.savin.js (fetch / poll / bind named sources). Optional: animate.jss.savin.js (nothing here depends on it).
 *
 * TAGS      sv-chart (type="...")  sv-bar-chart  sv-hbar-chart  sv-line-chart  sv-area-chart
 *           sv-scatter-chart  sv-pie-chart  sv-donut-chart  sv-sparkline  sv-gauge
 *           or any element:  <div sv-chart="line"> ... </div>
 *
 * DATA (first match wins)
 *   1. JS            el.data = [...]   el.setData(rows, {replay:true})   el.addPoint(v, label)
 *   2. attribute     data='[{"label":"Jan","value":12}]'   data="Jan:12, Feb:19"   data="3,5,9"
 *                    labels="Jan,Feb,Mar" values="1,2,3"   (several series:  values="1,2,3|4,5,6" names="A,B")
 *   3. src           src="https://.../sales.json"  src="@name"  path="data.rows"  poll="5000"   (json | csv | ndjson)
 *   4. children      <sv-item label="Jan" value="12" color="#f00">          single series / pie slices
 *                    <sv-series name="A" values="1,2,3" color="#0af"></sv-series>   labels="Jan,Feb,Mar" on the chart
 *                    <sv-series name="B"><sv-point x="1" y="4"></sv-point>...</sv-series>
 *                    <sv-point x="3" y="9" label="p1"></sv-point>
 *                    <script type="application/json">[...]</script>
 *   Row objects:     fields are picked with label-field / value-field (comma list = several series) / x-field / y-field /
 *                    series-field (long format) / fields. Without them common names (label, name, x, value, y ...) are used.
 *
 * ATTRIBUTES (also accepted with an sv- prefix, e.g. sv-title)
 *   type  chart-title  subtitle  min  max  ticks  format (compact | percent | pct | currency:USD)  decimals  locale
 *   prefix  suffix  x-title  y-title  stacked  smooth  grid (dash | dot | none | x | y)  legend (top|bottom|left|right|none)
 *   zoom-y (auto | fixed)  x-type (time | number | category)  max-slices  max-points  center-label  center-value
 *   sweep  thresholds="60:#10b981,85:#f59e0b,100:#ef4444"  poll  refresh  headers-json  method
 *   data-state="loading|empty|error"  data-zoomable  data-dense  animate="off"  theme="dark|light"
 * SETTINGS settings="{ ... }"  one attribute for source + options + look (also: setting, options, config, sv-settings). Relaxed JSON:
 *           single quotes, unquoted keys, trailing commas and comments are all fine.   A real attribute on the tag always wins over settings.
 *             <sv-bar-chart settings="{ src:'/api/sales.json', path:'rows', labelField:'month', valueField:'total', poll:5000,
 *                                      title:'Sales', format:'compact', legend:false, height:320, palette:'ocean', radius:6, card:true }">
 *           fetch keys: src path poll method params body headers credentials timeout retry srcType(json|csv|tsv|ndjson)
 *           data keys:  data labels values names (arrays are fine: values:[[1,2,3],[4,5,6]])  thresholds:[[60,'#0a0'],[100,'#f00']]
 *           look keys:  height width ratio fontSize font stroke dot pointSize areaOpacity gap radius sliceGap hole start padding duration delay stagger ease
 *                       palette:'ocean' | colors:['#f00',...]  theme:'dark'  background color muted gridColor axisColor  card flat shadow rounded pad
 *                       class style vars  and any "--sv-name".  They set the same CSS variables the g-* classes set (inline, so they override classes).
 *           JS: el.settings = {...}   el.configure({height: 400})   Savin.graft.configure(el, {...})
 * STYLE   everything visual is a CSS class (g-h-300, g-pal-ocean, g-radius-6 ...) that sets --sv-* variables.
 *
 * EVENTS (bubble)  sv-chart-ready  sv-chart-render  sv-chart-hover  sv-chart-click  sv-chart-zoom  sv-chart-legend  sv-chart-error
 * JS API  el.data  el.model  el.setData()  el.addPoint()  el.clear()  el.render()  el.replay()  el.refresh()  el.load(url)
 *         el.resetZoom()  el.zoomTo(a,b)  el.toggleSeries(i,force)  el.highlight(i)  el.setState(state,msg)  el.toSVG()
 *         Savin.graft.mount(el)  Savin.graft.scan(root)  Savin.graft.get(el)
 */
(function (w, d) {
  'use strict';
  var S = w.Savin = w.Savin || {};
  if (S.graft && S.graft.v) return;
  var NS = 'http://www.w3.org/2000/svg';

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

  /* ---- small utilities ---- */
  var TAGS = { 'sv-chart': '', 'sv-bar-chart': 'bar', 'sv-hbar-chart': 'hbar', 'sv-line-chart': 'line', 'sv-area-chart': 'area', 'sv-scatter-chart': 'scatter', 'sv-pie-chart': 'pie', 'sv-donut-chart': 'donut', 'sv-sparkline': 'spark', 'sv-gauge': 'gauge' };
  var ALIAS = { bar: 'bar', column: 'bar', hbar: 'hbar', 'horizontal-bar': 'hbar', line: 'line', area: 'area', scatter: 'scatter', pie: 'pie', donut: 'donut', doughnut: 'donut', sparkline: 'spark', spark: 'spark', gauge: 'gauge' };
  var ATTRS = ['type', 'chart-title', 'sv-chart-title', 'sv-title', 'subtitle', 'sv-subtitle', 'src', 'sv-src', 'path', 'sv-path', 'data', 'sv-data', 'labels', 'values', 'names', 'min', 'max', 'ticks', 'format', 'decimals', 'locale', 'prefix', 'suffix', 'x-title', 'y-title', 'stacked', 'smooth', 'grid', 'legend', 'zoom-y', 'x-type', 'max-slices', 'max-points', 'center-label', 'center-value', 'sweep', 'thresholds', 'fields', 'x-field', 'y-field', 'label-field', 'value-field', 'series-field', 'data-zoomable', 'data-dense', 'animate', 'unit', 'zero', 'sv-chart', 'settings', 'setting', 'options', 'config', 'params', 'body', 'timeout', 'retry', 'credentials', 'src-type'];
  var SELF = '.sv-wrap';

  function num(v, def) { var n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : def; }
  function toNum(v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return v;
    var n = Number(v);
    if (isNaN(n)) n = parseFloat(String(v).replace(/[, ]/g, ''));
    return n;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function r1(n) { return Math.round(n * 10) / 10; }
  function bool(v, def) { if (v == null) return def; v = String(v).toLowerCase(); return !(v === 'false' || v === 'off' || v === '0' || v === 'no'); }
  function A(el, n) {
    var v = el.getAttribute('sv-' + n);
    if (v === null) v = el.getAttribute(n);
    if (v === null && el._cf) { v = el._cf.opt[n]; if (v === undefined) v = null; }   /* settings="{...}" is the fallback; a real attribute always wins */
    return v;
  }
  function cvar(cs, name, def) { var v = parseFloat(cs.getPropertyValue(name)); return isFinite(v) ? v : def; }
  function cdur(cs, name, def) {
    var s = cs.getPropertyValue(name).trim(), n = parseFloat(s);
    if (!isFinite(n)) return def;
    return /[^m]s$/.test(s) ? n * 1000 : n;
  }
  function slot(i) { return 'sv-s' + ((i % 12) + 1); }
  function isDateStr(v) { return typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(v.trim()); }
  function tms(v) { return typeof v === 'number' ? v : Date.parse(String(v).trim().replace(' ', 'T')); }
  function split(s, sep) { if (Array.isArray(s)) return s.map(function (x) { return String(x); }); return String(s).split(sep || ',').map(function (x) { return x.trim(); }); }

  /* ---- nice linear scale ---- */
  function niceNum(x, round) {
    var e = Math.floor(Math.log(x) / Math.LN10), f = x / Math.pow(10, e), nf;
    if (round) nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10; else nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return nf * Math.pow(10, e);
  }
  function niceScale(min, max, count) {
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) { if (min === 0) max = 1; else { var p = Math.abs(min) * 0.1; min -= p; max += p; } }
    var step = niceNum(niceNum(max - min, false) / Math.max(1, count - 1), true);
    var nmin = Math.floor(min / step + 1e-9) * step, nmax = Math.ceil(max / step - 1e-9) * step, ticks = [];
    for (var v = nmin; v <= nmax + step * 0.5; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return { min: nmin, max: nmax, step: step, ticks: ticks };
  }

  /* ================================================================== settings="{...}"
     ONE attribute for everything: data source, options and look.  Real attributes and classes still work and attributes win.
       <sv-line-chart settings="{ src:'/api/sales.json', path:'rows', poll:5000, title:'Sales', height:300, palette:'ocean', smooth:true, }">
     keys that are CSS look (height width ratio fontSize stroke dot radius gap hole start padding duration delay stagger ease palette colors
     theme background color muted gridColor axisColor card flat shadow rounded pad class style vars  or any "--sv-x") become the same CSS
     variables / classes the g-* utility classes set (inline, so they override classes).  Every other key is the attribute of the same
     name (camelCase is fine: xTitle -> x-title).  Arrays are fine: labels:[...]  values:[[1,2],[3,4]]  thresholds:[[60,'#0a0'],[100,'#f00']] */
  var SETTINGS_ATTRS = ['settings', 'setting', 'options', 'config', 'sv-settings', 'sv-setting', 'sv-options', 'sv-config'];
  var EASES = { linear: 'linear', ease: 'ease', 'in': 'ease-in', 'ease-in': 'ease-in', out: 'ease-out', 'ease-out': 'ease-out', 'in-out': 'ease-in-out', 'ease-in-out': 'ease-in-out',
    'out-expo': 'cubic-bezier(.16,1,.3,1)', 'out-back': 'cubic-bezier(.34,1.56,.64,1)', 'in-out-quad': 'cubic-bezier(.45,0,.55,1)', 'out-quart': 'cubic-bezier(.25,1,.5,1)',
    'in-out-cubic': 'cubic-bezier(.65,0,.35,1)', 'out-circ': 'cubic-bezier(0,.55,.45,1)', spring: 'cubic-bezier(.5,1.6,.4,.9)' };
  var OPT_ALIAS = { title: 'chart-title', zoomable: 'data-zoomable', dense: 'data-dense', headers: 'headers-json', 'sv-title': 'chart-title', 'source': 'src', url: 'src', 'response-type': 'src-type' };
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function kebab(k) { return String(k).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase(); }
  function px(v) { return typeof v === 'number' ? v + 'px' : String(v); }
  function msv(v) { return typeof v === 'number' || /^[\d.]+$/.test(String(v)) ? v + 'ms' : String(v); }
  var VARS = { height: ['--sv-h', px], h: ['--sv-h', px], 'font-size': ['--sv-fs', px], fs: ['--sv-fs', px], font: ['--sv-font', String], 'font-family': ['--sv-font', String],
    stroke: ['--sv-stroke', String], 'point-size': ['--sv-point-size', String], 'area-opacity': ['--sv-area-op', String], gap: ['--sv-gap', String], radius: ['--sv-radius', String],
    'slice-gap': ['--sv-slice-gap', String], hole: ['--sv-hole', String], start: ['--sv-start', String], duration: ['--sv-dur', msv], dur: ['--sv-dur', msv], delay: ['--sv-delay', msv],
    stagger: ['--sv-stagger', msv], 'stagger-max': ['--sv-stagger-max', msv], 'padding-top': ['--sv-pad-top', String], 'padding-right': ['--sv-pad-right', String],
    'padding-bottom': ['--sv-pad-bottom', String], 'padding-left': ['--sv-pad-left', String], pt: ['--sv-pad-top', String], pr: ['--sv-pad-right', String], pb: ['--sv-pad-bottom', String],
    pl: ['--sv-pad-left', String], color: ['--sv-fg', String], fg: ['--sv-fg', String], muted: ['--sv-muted', String], 'grid-color': ['--sv-grid', String], 'axis-color': ['--sv-axis', String] };
  function optStr(key, v) {
    if (v == null) return null;
    if (typeof v === 'boolean') {
      if (key === 'animate') return v ? 'on' : 'off';
      if (key === 'legend') return v ? 'bottom' : 'none';
      if (key === 'grid') return v ? 'dash' : 'none';
      return String(v);
    }
    if (key === 'thresholds') {
      var parts = [];
      if (Array.isArray(v)) v.forEach(function (t) { parts.push(Array.isArray(t) ? t[0] + ':' + t[1] : (t.limit != null ? t.limit : t.max != null ? t.max : t.value) + ':' + (t.color || t.c)); });
      else if (typeof v === 'object') Object.keys(v).forEach(function (k) { parts.push(k + ':' + v[k]); });
      else return String(v);
      return parts.join(',');
    }
    if (key === 'labels' && Array.isArray(v)) return v;
    if (Array.isArray(v)) {
      if (key === 'values' && Array.isArray(v[0])) return v.map(function (g) { return g.join(','); }).join('|');
      if (key === 'data') return JSON.stringify(v);
      return v.join(',');
    }
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }
  function applySettings(el) {
    var old = el._cf, cf, raw = null, cfg, a, i, k, v, key, h, set;
    if (old) {
      old.vars.concat(old.css).forEach(function (n) { el.style.removeProperty(n); });
      old.cls.forEach(function (n) { el.classList.remove(n); });
    }
    for (i = 0; i < SETTINGS_ATTRS.length; i++) { a = el.getAttribute(SETTINGS_ATTRS[i]); if (a != null && a.trim() !== '') { raw = a; break; } }
    cfg = raw ? S.parseCfg(raw) : null;
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      el._cf = null;
      if (raw && w.console) console.warn('[graft.savin] settings could not be read:', raw.slice(0, 80));
      return null;
    }
    cf = { cfg: cfg, opt: {}, raw: {}, data: undefined, vars: [], css: [], cls: [] };
    function sv(n, val) { el.style.setProperty(n, val); if (cf.vars.indexOf(n) < 0) cf.vars.push(n); }
    function sc(n, val) { el.style.setProperty(n, val); if (cf.css.indexOf(n) < 0) cf.css.push(n); }
    function ac(n) { if (!/^[\w-]+$/.test(n) || el.classList.contains(n)) return; el.classList.add(n); cf.cls.push(n); }
    function pad(val) {
      var t, r, b, l;
      if (Array.isArray(val)) { t = val[0]; r = val.length > 1 ? val[1] : t; b = val.length > 2 ? val[2] : t; l = val.length > 3 ? val[3] : r; }
      else if (val && typeof val === 'object') { t = val.top; r = val.right; b = val.bottom; l = val.left; }
      else t = r = b = l = val;
      if (t != null) sv('--sv-pad-top', String(t)); if (r != null) sv('--sv-pad-right', String(r));
      if (b != null) sv('--sv-pad-bottom', String(b)); if (l != null) sv('--sv-pad-left', String(l));
    }
    for (k in cfg) {
      v = cfg[k]; key = kebab(k);
      if (key.indexOf('--') === 0 || k.indexOf('--') === 0) { if (v != null) sv(k.indexOf('--') === 0 ? k : key, String(v)); continue; }
      if (own(VARS, key)) { if (v != null) sv(VARS[key][0], VARS[key][1](v)); continue; }
      switch (key) {
        case 'width': case 'w': if (v != null) { sv('--sv-w', px(v)); sc('width', px(v)); sc('max-width', '100%'); } continue;
        case 'ratio': if (v != null) { sc('height', 'auto'); sc('aspect-ratio', String(v).replace(/\s*[\/:x]\s*/, ' / ')); } continue;
        case 'dot': case 'dot-size': if (v != null) { sv('--sv-dot', String(v)); sv('--sv-point-size', String(+v * 2 || 0)); } continue;
        case 'padding': if (v != null) pad(v); continue;
        case 'ease': if (v != null) sv('--sv-ease', own(EASES, v) ? EASES[v] : String(v)); continue;
        case 'palette': case 'colors': case 'colours': case 'series-colors':
          if (Array.isArray(v)) v.forEach(function (c, n) { if (c && n < 12) sv('--sv-c' + (n + 1), String(c)); });
          else if (v && typeof v === 'object') Object.keys(v).forEach(function (n) { if (+n >= 1 && +n <= 12) sv('--sv-c' + (+n), String(v[n])); });
          else if (v) ac('g-pal-' + String(v).toLowerCase());
          continue;
        case 'theme': if (v === 'dark' || v === 'light') ac('g-theme-' + v); continue;
        case 'background': case 'bg': if (v != null) { sv('--sv-bg', String(v)); sc('background', String(v)); } continue;
        case 'card': if (v) ac('g-card'); continue;
        case 'flat': if (v) ac('g-flat'); continue;
        case 'shadow': if (v != null && v !== false) ac('g-shadow-' + (v === true ? 2 : v)); continue;
        case 'rounded': if (v != null) sc('border-radius', px(v)); continue;
        case 'pad': if (v != null) sc('padding', px(v)); continue;
        case 'class': case 'classes': String(Array.isArray(v) ? v.join(' ') : v).split(/\s+/).forEach(function (c) { if (c) ac(c); }); continue;
        case 'style':
          if (v && typeof v === 'object') Object.keys(v).forEach(function (p) { sc(kebab(p), String(v[p])); });
          else if (v) String(v).split(';').forEach(function (d) { var j = d.indexOf(':'); if (j > 0) sc(d.slice(0, j).trim(), d.slice(j + 1).trim()); });
          continue;
        case 'vars': if (v && typeof v === 'object') Object.keys(v).forEach(function (p) { sv(p.indexOf('--') === 0 ? p : '--' + kebab(p), String(v[p])); }); continue;
      }
      h = own(OPT_ALIAS, key) ? OPT_ALIAS[key] : key;
      if (key === 'value' && !own(cfg, 'data')) h = 'data';   /* gauge: settings="{ value: 72 }" */
      set = optStr(h, v);
      if (set != null) cf.opt[h] = set;
      cf.raw[h] = v;
      if (h === 'data') cf.data = v;
    }
    el._cf = cf;
    return cf;
  }
  function J(el, name) {   /* a JSON option (params, body, headers-json): object from settings, or JSON text in the attribute */
    var rw = el._cf && el._cf.raw[name], v;
    if (rw && typeof rw === 'object' && !el.hasAttribute(name) && !el.hasAttribute('sv-' + name)) return rw;
    v = A(el, name);
    if (v == null || v === '' || typeof v === 'object') return undefined;
    return S.parseCfg(v) || undefined;
  }

  /* ---- DATA: read from the element ---- */
  function readChildren(el) {
    var kids = [], i, c, js;
    for (i = 0; i < el.children.length; i++) { c = el.children[i]; if (/^sv-(item|series|point)$/.test(c.localName)) kids.push(c); }
    js = el.querySelector(':scope > script[type="application/json"]');
    if (js) { try { return JSON.parse(js.textContent); } catch (e) { return null; } }
    if (!kids.length) return null;
    var series = kids.filter(function (k) { return k.localName === 'sv-series'; });
    var labels = A(el, 'labels');
    if (series.length) {
      return {
        labels: labels ? split(labels) : null,
        series: series.map(function (s, k) {
          var o = { name: s.getAttribute('name') || ('Series ' + (k + 1)), color: s.getAttribute('color') };
          var pts = [].filter.call(s.children, function (p) { return p.localName === 'sv-point'; });
          if (pts.length) o.values = pts.map(pointOf);
          else o.values = split(s.getAttribute('values') || s.textContent || '').filter(function (x) { return x !== ''; }).map(toNum);
          return o;
        })
      };
    }
    var items = kids.filter(function (k) { return k.localName === 'sv-item'; });
    if (items.length) return items.map(function (it) {
      var o = { label: it.getAttribute('label') != null ? it.getAttribute('label') : it.textContent.trim(), value: toNum(it.getAttribute('value')), color: it.getAttribute('color') };
      if (it.hasAttribute('x')) o.x = it.getAttribute('x');
      if (it.hasAttribute('y')) o.y = it.getAttribute('y');
      return o;
    });
    return kids.filter(function (k) { return k.localName === 'sv-point'; }).map(pointOf);
  }
  function pointOf(p) {
    var o = { label: p.getAttribute('label') };
    if (p.hasAttribute('x')) o.x = isNaN(Number(p.getAttribute('x'))) ? p.getAttribute('x') : Number(p.getAttribute('x'));
    var y = p.hasAttribute('y') ? p.getAttribute('y') : p.getAttribute('value');
    o.y = toNum(y);
    return o;
  }
  function parseShort(str) {
    str = String(str).trim();
    if (!str) return null;
    if (str.charAt(0) === '[' || str.charAt(0) === '{') { try { return JSON.parse(str); } catch (e) { return null; } }
    var parts = str.split(/[,;\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.some(function (p) { return p.indexOf(':') > 0; })) {
      return parts.map(function (p) { var k = p.lastIndexOf(':'); return { label: p.slice(0, k).trim(), value: toNum(p.slice(k + 1)) }; });
    }
    return parts.map(toNum);
  }
  function readRaw(el) {
    if (el._data !== undefined && el._data !== null) return el._data;
    if (el._cf && el._cf.data != null && typeof el._cf.data === 'object' && !el.hasAttribute('data') && !el.hasAttribute('sv-data')) return el._cf.data;
    var a = A(el, 'data');
    if (a != null && a.trim() !== '') { var p = parseShort(a); if (p != null) return p; }
    var v = A(el, 'values');
    if (v != null && v.trim() !== '') {
      var names = A(el, 'names') || A(el, 'series-names'), nl = names ? split(names) : [];
      var groups = v.split('|');
      return { labels: A(el, 'labels') ? split(A(el, 'labels')) : null, series: groups.map(function (g, k) { return { name: nl[k] || (groups.length > 1 ? 'Series ' + (k + 1) : 'Value'), values: split(g).filter(function (x) { return x !== ''; }).map(toNum) }; }) };
    }
    return readChildren(el);
  }

  /* ---- DATA: normalise anything to one model ---- */
  function unwrap(raw) {
    var guard = 0;
    while (raw && typeof raw === 'object' && !Array.isArray(raw) && guard++ < 4) {
      if (raw.series || raw.datasets || raw.values || raw.labels || raw.categories) break;
      var k = ['data', 'rows', 'items', 'results', 'records', 'points'].filter(function (n) { return Array.isArray(raw[n]); })[0];
      if (!k) break;
      raw = raw[k];
    }
    return raw;
  }
  function seriesFrom(arr) {
    var vals = [], xs = null, labs = null, i, e, y;
    for (i = 0; i < arr.length; i++) {
      e = arr[i];
      if (e !== null && typeof e === 'object') {
        if (Array.isArray(e)) { (xs = xs || []).push(e[0]); vals.push(toNum(e[1])); }
        else {
          y = e.y != null ? e.y : (e.value != null ? e.value : e.v);
          if (e.x != null) (xs = xs || []).push(e.x);
          if (e.label != null || e.name != null) (labs = labs || [])[i] = e.label != null ? e.label : e.name;
          vals.push(toNum(y));
        }
      } else vals.push(toNum(e));
    }
    return { vals: vals, xs: xs, labs: labs };
  }
  function pick(o, names) { for (var i = 0; i < names.length; i++) if (o[names[i]] !== undefined) return names[i]; return null; }
  function fromRows(rows, el, M) {
    var keys = {}, i, k, first = rows[0];
    for (i = 0; i < Math.min(rows.length, 20); i++) for (k in rows[i]) keys[k] = 1;
    var lf = A(el, 'label-field') || A(el, 'x-field') || pick(first, ['label', 'name', 'category', 'x', 'key', 'month', 'date', 'time', 'day', 'year', 'id']);
    if (!lf) for (k in first) if (typeof first[k] === 'string') { lf = k; break; }
    var xf = A(el, 'x-field'), sf = A(el, 'series-field'), vfAttr = A(el, 'value-field') || A(el, 'y-field') || A(el, 'fields');
    var vf = vfAttr ? split(vfAttr) : (first.value !== undefined ? ['value'] : first.y !== undefined ? ['y'] : Object.keys(keys).filter(function (n) { return n !== lf && n !== 'x' && n !== 'id' && n !== 'color' && typeof first[n] !== 'string'; }));
    if (!vf.length) vf = Object.keys(keys).filter(function (n) { return n !== lf; }).slice(0, 1);
    var xnum = (xf || (first.x !== undefined && lf !== 'x' ? 'x' : null));
    if (sf) {
      var order = [], map = {}, labs = [], li = {};
      rows.forEach(function (r) {
        var s = String(r[sf]), l = String(r[lf]);
        if (!(s in map)) { map[s] = { name: s, vals: [] }; order.push(s); }
        if (!(l in li)) { li[l] = labs.length; labs.push(l); }
        map[s].vals[li[l]] = toNum(r[vf[0]]);
      });
      M.labels = labs;
      M.series = order.map(function (s) { var v = map[s].vals; for (var j = 0; j < labs.length; j++) if (v[j] === undefined) v[j] = NaN; return { name: s, vals: v }; });
      return;
    }
    if (xnum && !lf) lf = xnum;
    M.labels = rows.map(function (r) { return r[lf] == null ? '' : String(r[lf]); });
    var colors = rows.map(function (r) { return r.color || null; });
    M.series = vf.map(function (n) { return { name: n, vals: rows.map(function (r) { return toNum(r[n]); }) }; });
    if (colors.some(Boolean)) M.series[0].cols = colors;
    if (xnum && xnum !== lf || (xf && vf.indexOf(xf) < 0)) {
      var xfld = xf || xnum;
      M.series.forEach(function (s) { s.xs = rows.map(function (r) { return r[xfld]; }); });
    } else if (lf && rows.length && (typeof first[lf] === 'number' || isDateStr(first[lf])) && !xf) {
      M.series.forEach(function (s) { s.xs = rows.map(function (r) { return r[lf]; }); });
    }
  }
  function buildModel(raw, el, type) {
    var M = { mode: 'cat', labels: [], series: [], n: 0 }, i, s;
    raw = unwrap(raw);
    if (raw == null) return M;
    var defName = A(el, 'names') || 'Value';
    if (Array.isArray(raw)) {
      if (!raw.length) return M;
      var f = raw[0];
      if (f !== null && typeof f === 'object' && !Array.isArray(f)) {
        if (f.y !== undefined && f.x !== undefined && f.label === undefined && !A(el, 'label-field')) {
          var sx = seriesFrom(raw);
          M.series = [{ name: defName, vals: sx.vals, xs: sx.xs }];
        } else fromRows(raw, el, M);
      } else if (Array.isArray(f)) {
        var sp = seriesFrom(raw);
        var fx = sp.xs[0];
        if (typeof fx === 'string' && !isDateStr(fx) && isNaN(Number(fx))) { M.labels = sp.xs.map(String); M.series = [{ name: defName, vals: sp.vals }]; }
        else M.series = [{ name: defName, vals: sp.vals, xs: sp.xs }];
      } else {
        M.series = [{ name: defName, vals: raw.map(toNum) }];
      }
    } else if (typeof raw === 'object') {
      var ser = raw.series || raw.datasets;
      if (!ser) {
        if (raw.values || raw.data) ser = [{ name: raw.name || defName, values: raw.values || raw.data, color: raw.color }];
        else {
          M.labels = Object.keys(raw);
          M.series = [{ name: defName, vals: M.labels.map(function (k) { return toNum(raw[k]); }) }];
        }
      }
      if (ser) {
        M.labels = (raw.labels || raw.categories || []).map(String);
        M.series = ser.map(function (sr, k) {
          var sf2 = seriesFrom(sr.values || sr.data || sr.points || sr.y || []);
          if (sf2.labs && !M.labels.length) M.labels = sf2.labs.map(String);
          return { name: sr.name || sr.label || ('Series ' + (k + 1)), color: sr.color || sr.borderColor || sr.backgroundColor && typeof sr.backgroundColor === 'string' ? (sr.color || sr.borderColor || sr.backgroundColor) : null, vals: sf2.vals, xs: sf2.xs, cols: Array.isArray(sr.colors) ? sr.colors : null };
        });
      }
    }
    if (!M.series.length) return M;
    /* explicit label list on the chart (labels="a,b,c") fills missing labels */
    if (!M.labels.length && A(el, 'labels')) M.labels = split(A(el, 'labels'));
    /* decide x mode */
    var wantXY = type === 'scatter' || M.series.some(function (q) { return q.xs; });
    var xt = A(el, 'x-type');
    if (!wantXY && (type === 'line' || type === 'area') && M.labels.length > 2 && (xt === 'time' || (xt == null && M.labels.every(isDateStr)))) {
      M.series.forEach(function (q) { q.xs = M.labels.slice(); });
      wantXY = true;
    }
    if (wantXY) {
      var timeLike = xt === 'time' || (xt == null && M.series[0].xs && isDateStr(M.series[0].xs[0]));
      M.series.forEach(function (q) {
        if (!q.xs) q.xs = q.vals.map(function (_, j) { return j; });
        var xs = new Array(q.xs.length), j;
        for (j = 0; j < xs.length; j++) xs[j] = timeLike ? tms(q.xs[j]) : toNum(q.xs[j]);
        q.xs = xs;
      });
      M.mode = timeLike ? 'time' : 'num';
      if (type !== 'scatter') M.series.forEach(function (q) {
        var sorted = true, j;
        for (j = 1; j < q.xs.length; j++) if (q.xs[j] < q.xs[j - 1]) { sorted = false; break; }
        if (!sorted) {
          var idx = q.vals.map(function (_, jj) { return jj; }).sort(function (a, b) { return q.xs[a] - q.xs[b]; });
          q.xs = idx.map(function (jj) { return q.xs[jj]; }); q.vals = idx.map(function (jj) { return q.vals[jj]; });
        }
      });
      M.n = Math.max.apply(null, M.series.map(function (q) { return q.vals.length; }));
    } else {
      var n = Math.max(M.labels.length, Math.max.apply(null, M.series.map(function (q) { return q.vals.length; })));
      if (!isFinite(n)) n = 0;
      for (i = M.labels.length; i < n; i++) M.labels.push(String(i + 1));
      M.series.forEach(function (q) { for (var j = q.vals.length; j < n; j++) q.vals.push(NaN); });
      M.n = n;
    }
    var mp = num(A(el, 'max-points'), 0);
    if (mp > 0 && M.n > mp) {
      var cut = M.n - mp;
      M.labels = M.labels.slice(cut);
      M.series.forEach(function (q) { q.vals = q.vals.slice(cut); if (q.xs) q.xs = q.xs.slice(cut); if (q.cols) q.cols = q.cols.slice(cut); });
      M.n = mp;
    }
    for (i = 0; i < M.series.length; i++) { s = M.series[i]; s.i = i; if (s.off === undefined) s.off = false; }
    return M;
  }

  /* ---- value formatting ---- */
  function valFmt(c) {
    var el = c.el, spec = A(el, 'format') || '', dec = A(el, 'decimals'), loc = A(el, 'locale') || undefined, pre = A(el, 'prefix') || '', suf = A(el, 'suffix') || A(el, 'unit') || '';
    dec = dec == null || dec === '' ? null : parseInt(dec, 10);
    return function (v, axis) {
      if (v == null || !isFinite(v)) return '–';
      var sp = spec;
      if (!sp && axis && Math.abs(v) >= 10000) sp = 'compact';
      return pre + S.fmt(v, sp, dec, loc, dec != null && !axis) + suf;
    };
  }
  function lower(xs, v) { var lo = 0, hi = xs.length; while (lo < hi) { var m = (lo + hi) >> 1; if (xs[m] < v) lo = m + 1; else hi = m; } return lo; }
  function nearest(xs, v) { var i = lower(xs, v); if (i > 0 && (i >= xs.length || v - xs[i - 1] <= xs[i] - v)) i--; return Math.max(0, Math.min(xs.length - 1, i)); }

  /* ---- time axis ---- */
  var T = { s: 1e3, m: 6e4, h: 36e5, d: 864e5 };
  var T_STEPS = [T.s, 5 * T.s, 15 * T.s, 30 * T.s, T.m, 5 * T.m, 15 * T.m, 30 * T.m, T.h, 3 * T.h, 6 * T.h, 12 * T.h, T.d, 2 * T.d, 7 * T.d, 14 * T.d, 30.4375 * T.d, 91.3 * T.d, 182.6 * T.d, 365.25 * T.d, 2 * 365.25 * T.d, 5 * 365.25 * T.d, 10 * 365.25 * T.d, 25 * 365.25 * T.d];
  function timeTicks(min, max, count) {
    var span = max - min, step = T_STEPS[T_STEPS.length - 1], i, out = [], t;
    for (i = 0; i < T_STEPS.length; i++) if (span / T_STEPS[i] <= count) { step = T_STEPS[i]; break; }
    if (step >= 30 * T.d) {
      var months = Math.round(step / (30.4375 * T.d)), dt = new Date(min);
      var y = dt.getUTCFullYear(), mo = dt.getUTCMonth();
      if (months >= 12) { var ys = Math.round(months / 12); y = Math.floor(y / ys) * ys; mo = 0; months = ys * 12; } else mo = Math.floor(mo / months) * months;
      for (t = Date.UTC(y, mo, 1); t <= max + 1; t = Date.UTC(y, mo += months, 1)) if (t >= min - 1) out.push(t);
    } else {
      for (t = Math.ceil(min / step) * step; t <= max + 1; t += step) out.push(t);
    }
    return out;
  }
  function timeFmt(span, loc) {
    var o = span >= 3 * 365 * T.d ? { year: 'numeric' } : span >= 120 * T.d ? { month: 'short', year: '2-digit' } : span >= 3 * T.d ? { month: 'short', day: 'numeric' } : span >= 2 * T.m * 60 ? { hour: '2-digit', minute: '2-digit', hour12: false } : { minute: '2-digit', second: '2-digit', hour12: false };
    o.timeZone = 'UTC';
    try { var f = new Intl.DateTimeFormat(loc || undefined, o); return function (t) { return f.format(t); }; } catch (e) { return function (t) { return new Date(t).toISOString().slice(0, 16); }; }
  }
  function fullTime(t, span) {
    var o = span < 3 * T.d ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' } : { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' };
    try { return new Intl.DateTimeFormat(undefined, o).format(t); } catch (e) { return new Date(t).toISOString(); }
  }

  /* ---- cartesian layout: domains, scales, paddings ---- */
  function layoutCart(c, kind) {
    var M = c.M, W = c.W, H = c.H, fs = c.fs, P = c.pad, el = c.el, hb = kind === 'hbar', spark = kind === 'spark';
    var vis = M.series.filter(function (s) { return !s.off; });
    var g = { kind: kind, hb: hb, vis: vis, mode: M.mode, fv: valFmt(c) };
    var dmin, dmax, i;
    if (M.mode === 'cat') {
      if (kind === 'bar' || hb) { dmin = -0.5; dmax = M.n - 0.5; }
      else { dmin = M.n > 1 ? 0 : -0.5; dmax = M.n > 1 ? M.n - 1 : 0.5; }
    } else {
      dmin = Infinity; dmax = -Infinity;
      M.series.forEach(function (s) { var a = s.xs[0], b = s.xs[s.xs.length - 1]; if (kind === 'scatter') { for (var j = 0; j < s.xs.length; j++) { if (s.xs[j] < dmin) dmin = s.xs[j]; if (s.xs[j] > dmax) dmax = s.xs[j]; } } else { if (a < dmin) dmin = a; if (b > dmax) dmax = b; } });
      if (!isFinite(dmin) || !isFinite(dmax)) { dmin = 0; dmax = 1; }
      if (dmin === dmax) { dmin -= 1; dmax += 1; }
      if (kind === 'scatter' && M.mode === 'num') { var nx = niceScale(dmin, dmax, 7), pdx = (nx.max - nx.min) * 0.03; dmin = nx.min - pdx; dmax = nx.max + pdx; }
    }
    g.full = [dmin, dmax];
    if (c.view) { dmin = c.view[0]; dmax = c.view[1]; }
    g.dmin = dmin; g.dmax = dmax;
    /* visible slice of every series */
    g.rng = M.series.map(function (s) {
      if (M.mode === 'cat') return [Math.max(0, Math.ceil(dmin) - 1), Math.min(M.n - 1, Math.floor(dmax) + 1)];
      return [Math.max(0, lower(s.xs, dmin) - 1), Math.min(s.xs.length - 1, lower(s.xs, dmax))];
    });
    /* y domain */
    var stacked = bool(A(el, 'stacked'), false) && M.mode === 'cat' && (kind === 'bar' || hb || kind === 'area');
    g.stacked = stacked;
    var lo = Infinity, hi = -Infinity;
    if (stacked) {
      var i0 = g.rng[0][0], i1 = g.rng[0][1];
      for (i = i0; i <= i1; i++) {
        var pos = 0, neg = 0;
        vis.forEach(function (s) { var v = s.vals[i]; if (isFinite(v)) { if (v >= 0) pos += v; else neg += v; } });
        if (pos > hi) hi = pos; if (neg < lo) lo = neg;
      }
      if (lo > 0) lo = 0; if (hi < 0) hi = 0;
    } else {
      vis.forEach(function (s) {
        var r = g.rng[s.i];
        for (var j = r[0]; j <= r[1]; j++) {
          var v = s.vals[j];
          if (!isFinite(v)) continue;
          if (M.mode !== 'cat' && c.view && (s.xs[j] < dmin || s.xs[j] > dmax)) continue;
          if (v < lo) lo = v; if (v > hi) hi = v;
        }
      });
    }
    if (c.view && c.fixedY) { lo = c.fixedY[0]; hi = c.fixedY[1]; }
    if (!isFinite(lo)) { lo = 0; hi = 1; }
    if (kind === 'bar' || hb || kind === 'area' || bool(A(el, 'zero'), false)) { if (lo > 0) lo = 0; if (hi < 0) hi = 0; }
    var mn = num(A(el, 'min'), NaN), mx = num(A(el, 'max'), NaN);
    if (isFinite(mn)) lo = mn;
    if (isFinite(mx)) hi = mx;
    /* paddings */
    var xt = A(el, 'x-title'), yt = A(el, 'y-title');
    var plotLenGuess = hb ? W : H;
    var tickN = num(A(el, 'ticks'), Math.max(3, Math.min(9, Math.round((plotLenGuess - 40) / (fs * 3.6)))));
    var ys;
    if (spark) { ys = { min: lo === hi ? lo - 1 : lo, max: lo === hi ? hi + 1 : hi, ticks: [] }; }
    else {
      ys = niceScale(lo, hi, tickN);
      if (isFinite(mn)) ys.min = mn; if (isFinite(mx)) ys.max = mx;
      ys.ticks = ys.ticks.filter(function (t) { return t >= ys.min - 1e-9 && t <= ys.max + 1e-9; });
    }
    g.ylo = ys.min; g.yhi = ys.max; g.yticks = ys.ticks;
    var padT = isFinite(P.t) ? P.t : (spark ? 3 : 10);
    var padR = isFinite(P.r) ? P.r : (spark ? 3 : 14);
    var padB = isFinite(P.b) ? P.b : (spark ? 3 : fs * 2 + 6 + (xt ? fs * 1.6 : 0));
    var padL = P.l;
    if (!isFinite(padL)) {
      if (spark) padL = 3;
      else {
        var wl = 0;
        if (hb) {
          M.labels.forEach(function (l) { if (l.length > wl) wl = l.length; });
          padL = Math.min(W * 0.38, Math.min(wl, 22) * fs * 0.58 + 18);
        } else {
          ys.ticks.forEach(function (t) { var l = g.fv(t, true).length; if (l > wl) wl = l; });
          padL = wl * fs * 0.58 + 12;
        }
        padL += yt ? fs * 1.7 : 0;
      }
    }
    g.x0 = padL; g.x1 = Math.max(padL + 20, W - padR); g.y0 = padT; g.y1 = Math.max(padT + 20, H - padB);
    g.pw = g.x1 - g.x0; g.ph = g.y1 - g.y0;
    var span = dmax - dmin || 1;
    g.sx = function (v) { return g.x0 + (v - dmin) / span * g.pw; };
    g.sy = function (v) { return g.y1 - (v - g.ylo) / ((g.yhi - g.ylo) || 1) * g.ph; };
    g.cy = function (v) { return g.y0 + (v - dmin) / span * g.ph; };
    g.vx = function (v) { return g.x0 + (v - g.ylo) / ((g.yhi - g.ylo) || 1) * g.pw; };
    g.tickN = tickN;
    return g;
  }

  /* ---- axes / grid / ticks markup ---- */
  function axesMarkup(c, g, gridX, gridY) {
    var fs = c.fs, el = c.el, s = '', gm = A(el, 'grid'), x0 = g.x0, x1 = g.x1, y0 = g.y0, y1 = g.y1, i, t, p;
    var xticks = [], yticks = [];
    if (g.hb) {
      /* categories on the y axis, values on x */
      var maxCh = Math.max(3, Math.floor((x0 - 10) / (fs * 0.58)));
      var step = Math.max(1, Math.ceil((fs * 1.5) / Math.max(1, g.ph / (g.dmax - g.dmin))));
      for (i = Math.max(0, Math.ceil(g.dmin)); i <= Math.min(c.M.n - 1, Math.floor(g.dmax)); i++) if (i % step === 0) yticks.push({ p: g.cy(i), l: clip(c.M.labels[i], maxCh) });
      g.yticks.forEach(function (v) { xticks.push({ p: g.vx(v), l: g.fv(v, true) }); });
    } else {
      g.yticks.forEach(function (v) { yticks.push({ p: g.sy(v), l: g.fv(v, true) }); });
      if (g.mode === 'cat') {
        var maxLen = 1;
        c.M.labels.forEach(function (l) { if (l.length > maxLen) maxLen = l.length; });
        var slotW = g.pw / Math.max(1, (g.dmax - g.dmin) + (g.kind === 'bar' ? 0 : 1)), k = Math.max(1, Math.ceil((Math.min(maxLen, 14) * fs * 0.58 + 10) / slotW));
        for (i = Math.max(0, Math.ceil(g.dmin)); i <= Math.min(c.M.n - 1, Math.floor(g.dmax)); i++) if (i % k === 0) xticks.push({ p: g.sx(i), l: clip(c.M.labels[i], 14) });
      } else if (g.mode === 'time') {
        var span = g.dmax - g.dmin, tf = timeFmt(span, A(el, 'locale'));
        timeTicks(g.dmin, g.dmax, Math.max(2, Math.floor(g.pw / (fs * 7)))).forEach(function (v) { xticks.push({ p: g.sx(v), l: tf(v) }); });
      } else {
        var xs2 = niceScale(g.dmin, g.dmax, Math.max(3, Math.min(10, Math.floor(g.pw / (fs * 5)))));
        xs2.ticks.forEach(function (v) { if (v >= g.dmin - 1e-9 && v <= g.dmax + 1e-9) xticks.push({ p: g.sx(v), l: S.fmt(v, A(el, 'x-format') || (Math.abs(v) >= 10000 ? 'compact' : ''), null) }); });
      }
    }
    g.xticks = xticks; g.yticksPx = yticks;
    if (gm !== 'none') {
      s += '<g class="sv-grid' + (gm === 'dash' ? ' dash' : gm === 'dot' ? ' dot' : '') + '">';
      if (gridY !== false) yticks.forEach(function (t) { s += '<line class="gy" x1="' + r1(x0) + '" x2="' + r1(x1) + '" y1="' + r1(t.p) + '" y2="' + r1(t.p) + '"/>'; });
      if (gridX) xticks.forEach(function (t) { s += '<line class="gx" x1="' + r1(t.p) + '" x2="' + r1(t.p) + '" y1="' + r1(y0) + '" y2="' + r1(y1) + '"/>'; });
      s += '</g>';
    }
    s += '<g class="sv-axis"><line x1="' + r1(x0) + '" x2="' + r1(x1) + '" y1="' + r1(y1) + '" y2="' + r1(y1) + '"/><line x1="' + r1(x0) + '" x2="' + r1(x0) + '" y1="' + r1(y0) + '" y2="' + r1(y1) + '"/></g>';
    s += '<g class="sv-tick tx">';
    xticks.forEach(function (t) { s += '<text x="' + r1(t.p) + '" y="' + r1(y1 + 6 + fs * 0.85) + '" text-anchor="middle">' + esc(t.l) + '</text>'; });
    s += '</g><g class="sv-tick ty">';
    yticks.forEach(function (t) { s += '<text x="' + r1(x0 - 8) + '" y="' + r1(t.p) + '" dy=".32em" text-anchor="end">' + esc(t.l) + '</text>'; });
    s += '</g>';
    var xt = A(el, 'x-title'), yt = A(el, 'y-title');
    if (xt) s += '<text class="sv-axis-title" x="' + r1((x0 + x1) / 2) + '" y="' + r1(c.H - 4) + '" text-anchor="middle">' + esc(xt) + '</text>';
    if (yt) s += '<text class="sv-axis-title" transform="translate(' + r1(fs) + ' ' + r1((y0 + y1) / 2) + ') rotate(-90)" text-anchor="middle">' + esc(yt) + '</text>';
    return s;
  }
  function clip(str, n) { str = String(str == null ? '' : str); return str.length > n ? str.slice(0, Math.max(1, n - 1)) + '…' : str; }

  /* ---- bars (vertical + horizontal, grouped or stacked, 2,000+ items) ---- */
  function barPath(x, y, w, h, r, dir) {
    r = Math.min(r, dir === 'up' || dir === 'down' ? w / 2 : h / 2, dir === 'up' || dir === 'down' ? h : w);
    x = r1(x); y = r1(y); w = r1(w); h = r1(h); r = r1(r);
    if (r < 0.6) return null;
    switch (dir) {
      case 'up': return 'M' + x + ' ' + (y + h) + 'V' + (y + r) + 'A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y + 'H' + r1(x + w - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + r1(x + w) + ' ' + (y + r) + 'V' + r1(y + h) + 'Z';
      case 'down': return 'M' + x + ' ' + y + 'V' + r1(y + h - r) + 'A' + r + ' ' + r + ' 0 0 0 ' + (x + r) + ' ' + r1(y + h) + 'H' + r1(x + w - r) + 'A' + r + ' ' + r + ' 0 0 0 ' + r1(x + w) + ' ' + r1(y + h - r) + 'V' + y + 'Z';
      case 'right': return 'M' + x + ' ' + y + 'H' + r1(x + w - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + r1(x + w) + ' ' + (y + r) + 'V' + r1(y + h - r) + 'A' + r + ' ' + r + ' 0 0 1 ' + r1(x + w - r) + ' ' + r1(y + h) + 'H' + x + 'Z';
      default: return 'M' + r1(x + w) + ' ' + y + 'H' + (x + r) + 'A' + r + ' ' + r + ' 0 0 0 ' + x + ' ' + (y + r) + 'V' + r1(y + h - r) + 'A' + r + ' ' + r + ' 0 0 0 ' + (x + r) + ' ' + r1(y + h) + 'H' + r1(x + w) + 'Z';
    }
  }
  function sstyle(s, extra) { var st = (s.color ? '--sv-sc:' + esc(s.color) + ';' : '') + (extra || ''); return st ? ' style="' + st + '"' : ''; }

  function drawBars(c, hb) {
    var M = c.M, g = layoutCart(c, hb ? 'hbar' : 'bar'), vis = g.vis, S_ = Math.max(1, vis.length), out = '', i, k;
    c.geo = g;
    out += axesMarkup(c, g, hb, !hb);
    var i0 = Math.max(0, Math.ceil(g.dmin) - 1), i1 = Math.min(M.n - 1, Math.floor(g.dmax) + 1);
    var catLen = (hb ? g.ph : g.pw) / (g.dmax - g.dmin);
    var gap = Math.max(0, Math.min(0.9, cvar(c.cs, '--sv-gap', 24) / 100));
    var groupW = catLen * (1 - gap), barW = g.stacked ? groupW : groupW / S_;
    var radius = c.radius, count = (i1 - i0 + 1) * (g.stacked ? vis.length : S_);
    var dense = A(c.el, 'data-dense') != null ? bool(A(c.el, 'data-dense'), true) : (count > c.denseAt || barW < 1.4);
    if (dense) c.el.setAttribute('data-dense', ''); else if (c.autoDense) c.el.removeAttribute('data-dense');
    c.autoDense = A(c.el, 'data-dense') === '' ? c.autoDense : false;
    var baseV = Math.max(g.ylo, Math.min(g.yhi, 0));
    var basePx = hb ? g.vx(baseV) : g.sy(baseV);
    var cpx = hb ? g.cy : g.sx;
    var vpx = hb ? g.vx : g.sy;
    function rect(ci, kk, v0, v1) {
      var a = vpx(v0), b = vpx(v1), c0 = cpx(ci) - groupW / 2 + (g.stacked ? 0 : kk * barW), lo = Math.min(a, b), len = Math.abs(a - b);
      return hb ? { x: lo, y: c0, w: len, h: barW } : { x: c0, y: lo, w: barW, h: len };
    }
    if (!dense) {
      var pos = [], neg = [];
      out += '<g>';
      for (i = i0; i <= i1; i++) {
        var up = 0, dn = 0;
        for (k = 0; k < vis.length; k++) {
          var s = vis[k], v = s.vals[i];
          if (!isFinite(v)) continue;
          var v0 = 0, v1 = v, kk = k;
          if (g.stacked) { if (v >= 0) { v0 = up; up += v; v1 = up; } else { v0 = dn; dn += v; v1 = dn; } kk = 0; }
          v0 = Math.max(g.ylo, Math.min(g.yhi, v0)); v1 = Math.max(g.ylo, Math.min(g.yhi, v1));
          var r = rect(i, kk, v0, v1), dir = hb ? (v >= 0 ? 'right' : 'left') : (v >= 0 ? 'up' : 'down');
          var rad = g.stacked && k < vis.length - 1 ? 0 : radius;
          var col = s.cols && s.cols[i] ? s.cols[i] : s.color;
          var st = ' style="' + (col ? '--sv-sc:' + esc(col) + ';' : '') + '--i:' + (i - i0) + (v < 0 && !hb ? ';transform-origin:50% 0' : '') + (v < 0 && hb ? ';transform-origin:100% 50%' : '') + '"';
          var cls = 'sv-bar' + (hb ? ' sv-bar-h' : '') + ' ' + slot(s.i);
          var pd = rad >= 0.6 ? barPath(r.x, r.y, Math.max(r.w, 0.5), Math.max(r.h, 0.5), rad, dir) : null;
          if (pd) out += '<path class="' + cls + '" data-i="' + i + '" d="' + pd + '"' + st + '/>';
          else out += '<rect class="' + cls + '" data-i="' + i + '" x="' + r1(r.x) + '" y="' + r1(r.y) + '" width="' + r1(Math.max(r.w, 0.5)) + '" height="' + r1(Math.max(r.h, 0.5)) + '"' + st + '/>';
        }
      }
      out += '</g>';
    } else {
      /* dense: one <path> per series, aggregated per pixel column when bars are thinner than a pixel */
      var minW = Math.max(1, barW), thin = catLen < 1.2;
      vis.forEach(function (s, kk0) {
        var d = [], kk = g.stacked ? 0 : kk0, cols = null, j;
        if (thin) cols = {};
        for (j = i0; j <= i1; j++) {
          var v = s.vals[j];
          if (!isFinite(v)) continue;
          var v0 = 0, v1 = v;
          if (g.stacked) { v0 = 0; v1 = v; for (var q = 0; q < kk0; q++) { var pv = vis[q].vals[j]; if (isFinite(pv) && (pv >= 0) === (v >= 0)) { v0 += pv; v1 += pv; } } }
          if (thin) {
            var key = Math.floor(cpx(j));
            if (cols[key] === undefined || Math.abs(v) > Math.abs(cols[key].v)) cols[key] = { v: v, v0: v0, v1: v1, p: cpx(j) };
          } else {
            var r = rect(j, kk, Math.max(g.ylo, Math.min(g.yhi, v0)), Math.max(g.ylo, Math.min(g.yhi, v1)));
            d.push('M' + r1(r.x) + ' ' + r1(r.y) + (hb ? 'h' + r1(Math.max(r.w, 0.5)) + 'v' + r1(r.h) + 'h-' + r1(Math.max(r.w, 0.5)) : 'h' + r1(r.w) + 'v' + r1(Math.max(r.h, 0.5)) + 'h-' + r1(r.w)) + 'z');
          }
        }
        if (thin) for (var key2 in cols) {
          var cc = cols[key2], a = vpx(Math.max(g.ylo, Math.min(g.yhi, cc.v0))), b = vpx(Math.max(g.ylo, Math.min(g.yhi, cc.v1))), lo2 = Math.min(a, b), ln = Math.max(0.5, Math.abs(a - b));
          d.push(hb ? 'M' + r1(lo2) + ' ' + r1(cc.p - minW / 2) + 'h' + r1(ln) + 'v' + r1(minW) + 'h-' + r1(ln) + 'z' : 'M' + r1(cc.p - minW / 2) + ' ' + r1(lo2) + 'h' + r1(minW) + 'v' + r1(ln) + 'h-' + r1(minW) + 'z');
        }
        out += '<path class="sv-bars ' + slot(s.i) + '" d="' + d.join('') + '"' + sstyle(s, 'transform-box:view-box;transform-origin:' + (hb ? r1(basePx) + 'px 0' : '0 ' + r1(basePx) + 'px')) + '/>';
      });
      if (hb) out = out.replace(/class="sv-bars /g, 'class="sv-bars sv-bars-h ');
    }
    g.groupW = groupW; g.barW = barW; g.dense = dense; g.i0 = i0; g.i1 = i1; g.catLen = catLen;
    return out;
  }

  /* ---- lines / areas / sparkline ---- */
  function segments(i0, i1, xf, yf, dense) {
    var segs = [], cur = null, i, x, y;
    if (!dense) {
      for (i = i0; i <= i1; i++) {
        y = yf(i);
        if (!isFinite(y)) { cur = null; continue; }
        if (!cur) { cur = []; segs.push(cur); }
        cur.push(xf(i), y);
      }
      return segs;
    }
    var bk = NaN, f, mn, mx, la;
    function flush() {
      if (!cur || f === undefined) { f = undefined; return; }
      var pts = [f, mn, mx, la].sort(function (a, b) { return a.i - b.i; }), prev = -1;
      for (var q = 0; q < 4; q++) if (pts[q].i !== prev) { cur.push(pts[q].x, pts[q].y); prev = pts[q].i; }
      f = undefined;
    }
    for (i = i0; i <= i1; i++) {
      y = yf(i);
      if (!isFinite(y)) { flush(); cur = null; bk = NaN; continue; }
      x = xf(i);
      if (!cur) { cur = []; segs.push(cur); bk = NaN; }
      var b = Math.floor(x), pt = { x: x, y: y, i: i };
      if (b !== bk) { flush(); bk = b; f = mn = mx = la = pt; }
      else { if (y < mn.y) mn = pt; if (y > mx.y) mx = pt; la = pt; }
    }
    flush();
    return segs;
  }
  function linearD(seg) {
    var d = 'M' + r1(seg[0]) + ' ' + r1(seg[1]);
    for (var i = 2; i < seg.length; i += 2) d += 'L' + r1(seg[i]) + ' ' + r1(seg[i + 1]);
    return d;
  }
  function monotoneD(seg) {
    var n = seg.length / 2;
    if (n < 3) return linearD(seg);
    var xs = [], ys = [], sl = [], m = [], i;
    for (i = 0; i < n; i++) { xs[i] = seg[2 * i]; ys[i] = seg[2 * i + 1]; }
    for (i = 0; i < n - 1; i++) sl[i] = xs[i + 1] === xs[i] ? 0 : (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
    m[0] = sl[0]; m[n - 1] = sl[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (sl[i - 1] * sl[i] <= 0) m[i] = 0;
      else { var av = (sl[i - 1] + sl[i]) / 2; m[i] = (av < 0 ? -1 : 1) * Math.min(Math.abs(av), 3 * Math.min(Math.abs(sl[i - 1]), Math.abs(sl[i]))); }
    }
    var d = 'M' + r1(xs[0]) + ' ' + r1(ys[0]);
    for (i = 0; i < n - 1; i++) { var dx = (xs[i + 1] - xs[i]) / 3; d += 'C' + r1(xs[i] + dx) + ' ' + r1(ys[i] + m[i] * dx) + ' ' + r1(xs[i + 1] - dx) + ' ' + r1(ys[i + 1] - m[i + 1] * dx) + ' ' + r1(xs[i + 1]) + ' ' + r1(ys[i + 1]); }
    return d;
  }

  function drawLines(c, kind) {
    var M = c.M, spark = kind === 'spark', g = layoutCart(c, spark ? 'spark' : kind), vis = g.vis, out = '', area = kind === 'area' || (spark && bool(A(c.el, 'area'), false));
    c.geo = g;
    if (!spark) out += axesMarkup(c, g, M.mode !== 'cat' || kind !== 'bar', true);
    var smooth = bool(A(c.el, 'smooth'), false), baseV = Math.max(g.ylo, Math.min(g.yhi, 0)), basePx = g.sy(area && !g.stacked ? baseV : g.ylo);
    var cum = null, total = 0;
    if (g.stacked) { cum = []; }
    var dotR = c.dotR, anyDots = 0;
    var tops = {}; /* stacked tops per series index */
    vis.forEach(function (s, k) {
      var r = g.rng[s.i], xf, yf;
      if (M.mode === 'cat') xf = function (i) { return g.sx(i); }; else xf = function (i) { return g.sx(s.xs[i]); };
      if (g.stacked) {
        yf = function (i) { var t = 0; for (var q = 0; q <= k; q++) { var v = vis[q].vals[i]; if (isFinite(v)) t += v; } return g.sy(t); };
      } else yf = function (i) { var v = s.vals[i]; return isFinite(v) ? g.sy(v) : NaN; };
      var n = r[1] - r[0] + 1, dense = n > g.pw * 1.6;
      var segs = segments(r[0], r[1], xf, yf, dense);
      var dL = '', dA = '';
      segs.forEach(function (sg) {
        if (sg.length < 4) { if (sg.length === 2 && !area) dL += 'M' + r1(sg[0]) + ' ' + r1(sg[1]) + 'h0'; return; }
        var ld = smooth && sg.length <= 1200 ? monotoneD(sg) : linearD(sg);
        dL += ld;
        if (area) {
          if (g.stacked && k > 0) {
            var up = ld, back = '';
            for (var q = sg.length - 2; q >= 0; q -= 2) { var i = Math.round(M.mode === 'cat' ? g.dmin + (sg[q] - g.x0) / g.pw * (g.dmax - g.dmin) : 0); var t = 0; for (var z = 0; z < k; z++) { var vv = vis[z].vals[M.mode === 'cat' ? Math.max(0, Math.min(M.n - 1, i)) : 0]; if (isFinite(vv)) t += vv; } back += 'L' + r1(sg[q]) + ' ' + r1(g.sy(t)); }
            dA += up + back + 'Z';
          } else dA += ld + 'L' + r1(sg[sg.length - 2]) + ' ' + r1(basePx) + 'L' + r1(sg[0]) + ' ' + r1(basePx) + 'Z';
        }
      });
      if (!dL) return;
      if (area) out += '<path class="sv-area ' + slot(s.i) + '" d="' + dA + '"' + sstyle(s) + '/>';
      out += '<path class="sv-line ' + slot(s.i) + '" pathLength="1" d="' + dL + '"' + sstyle(s) + '/>';
      if (dotR > 0 && n <= 80 && !dense) {
        var dots = '';
        for (var j = r[0]; j <= r[1]; j++) { var yy = yf(j); if (!isFinite(yy)) continue; var xx = xf(j); if (xx < g.x0 - 1 || xx > g.x1 + 1) continue; dots += '<circle class="sv-dot ' + slot(s.i) + '" cx="' + r1(xx) + '" cy="' + r1(yy) + '" r="' + dotR + '" style="--i:' + (j - r[0]) + (s.color ? ';--sv-sc:' + esc(s.color) : '') + '"/>'; }
        out += dots;
      } else if (spark && n > 0) {
        var lastI = r[1], ly = yf(lastI);
        if (isFinite(ly)) out += '<circle class="sv-dot ' + slot(s.i) + '" cx="' + r1(xf(lastI)) + '" cy="' + r1(ly) + '" r="' + Math.max(2, dotR) + '"/>';
      }
    });
    return out;
  }

  /* ---- scatter ---- */
  function drawScatter(c) {
    var M = c.M, g = layoutCart(c, 'scatter'), out = axesMarkup(c, g, true, true), size = c.pointSize, grid = {}, CELL = 24, total = 0;
    c.geo = g;
    g.vis.forEach(function (s) { total += s.vals.length; });
    var dense = total > 700 || A(c.el, 'data-dense') != null;
    if (dense && A(c.el, 'data-dense') == null) { c.el.setAttribute('data-dense', ''); c.autoDense = true; }
    if (!dense && c.autoDense) { c.el.removeAttribute('data-dense'); c.autoDense = false; }
    g.vis.forEach(function (s) {
      var d = [], circles = '', j, x, y, v;
      for (j = 0; j < s.vals.length; j++) {
        v = s.vals[j];
        if (!isFinite(v)) continue;
        x = g.sx(s.xs[j]); y = g.sy(v);
        if (x < g.x0 - 2 || x > g.x1 + 2 || y < g.y0 - 2 || y > g.y1 + 2) continue;
        var key = ((x / CELL) | 0) * 100000 + ((y / CELL) | 0);
        (grid[key] || (grid[key] = [])).push(s.i, j, x, y);
        if (dense) d.push('M' + r1(x) + ' ' + r1(y) + 'h0');
        else circles += '<circle class="sv-scatter-dot ' + slot(s.i) + '" cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + size / 2 + '" style="--i:' + j + (s.color ? ';--sv-sc:' + esc(s.color) : '') + '"/>';
      }
      if (dense) out += '<path class="sv-scatter ' + slot(s.i) + '" d="' + d.join('') + '"' + sstyle(s) + '/>'; else out += circles;
    });
    g.grid = grid; g.cell = CELL;
    return out;
  }

  /* ---- pie / donut ---- */
  function pt(cx, cy, r, a) { return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; }
  function slicePath(cx, cy, R, r0, a0, a1) {
    var full = a1 - a0 >= Math.PI * 2 - 1e-6, large = a1 - a0 > Math.PI ? 1 : 0, p0, p1, q0, q1;
    if (full) { a1 = a0 + Math.PI * 2 - 1e-4; large = 1; }
    p0 = pt(cx, cy, R, a0); p1 = pt(cx, cy, R, a1);
    if (r0 > 0.5) {
      q0 = pt(cx, cy, r0, a0); q1 = pt(cx, cy, r0, a1);
      return 'M' + r1(p0[0]) + ' ' + r1(p0[1]) + 'A' + r1(R) + ' ' + r1(R) + ' 0 ' + large + ' 1 ' + r1(p1[0]) + ' ' + r1(p1[1]) + 'L' + r1(q1[0]) + ' ' + r1(q1[1]) + 'A' + r1(r0) + ' ' + r1(r0) + ' 0 ' + large + ' 0 ' + r1(q0[0]) + ' ' + r1(q0[1]) + 'Z';
    }
    return 'M' + r1(cx) + ' ' + r1(cy) + 'L' + r1(p0[0]) + ' ' + r1(p0[1]) + 'A' + r1(R) + ' ' + r1(R) + ' 0 ' + large + ' 1 ' + r1(p1[0]) + ' ' + r1(p1[1]) + 'Z';
  }
  function pieItems(c) {
    var M = c.M, s = M.series[0], items = [], i, maxS = num(A(c.el, 'max-slices'), 40);
    if (!s) return items;
    for (i = 0; i < s.vals.length; i++) {
      var v = s.vals[i];
      if (!isFinite(v) || v <= 0) continue;
      items.push({ i: i, label: M.labels[i] != null ? M.labels[i] : String(i + 1), v: v, color: (s.cols && s.cols[i]) || null });
    }
    c.pieAll = items.slice();
    if (items.length > maxS) {
      var order = items.slice().sort(function (a, b) { return b.v - a.v; }), keep = order.slice(0, maxS - 1), rest = order.slice(maxS - 1), sum = 0;
      rest.forEach(function (r) { sum += r.v; });
      keep.sort(function (a, b) { return a.i - b.i; });
      keep.push({ i: -1, label: A(c.el, 'other-label') || 'Other', v: sum, color: null, merged: rest.length });
      items = keep;
    }
    return items;
  }
  function drawPie(c, donut) {
    var W = c.W, H = c.H, P = c.pad, fs = c.fs, items = pieItems(c), out = '', total = 0, fv = valFmt(c);
    var live = items.filter(function (it) { return !c.sliceOff[it.i]; });
    live.forEach(function (it) { total += it.v; });
    var pl = isFinite(P.l) ? P.l : 8, pr = isFinite(P.r) ? P.r : 8, pt_ = isFinite(P.t) ? P.t : 8, pb = isFinite(P.b) ? P.b : 8;
    var R = Math.max(10, Math.min(W - pl - pr, H - pt_ - pb) / 2 - 2), cx = pl + (W - pl - pr) / 2, cy = pt_ + (H - pt_ - pb) / 2;
    var holeV = cvar(c.cs, '--sv-hole', NaN), hole = donut ? (isFinite(holeV) ? holeV : 62) : (isFinite(holeV) ? holeV : 0);
    var r0 = R * Math.max(0, Math.min(95, hole)) / 100;
    var start = (isFinite(cvar(c.cs, '--sv-start', NaN)) ? cvar(c.cs, '--sv-start', 0) : 0) * Math.PI / 180, a = start;
    c.geo = { kind: 'pie', cx: cx, cy: cy, R: R, r0: r0, items: items, total: total, fv: fv, live: live };
    var showLbl = bool(A(c.el, 'slice-labels'), !donut) && R > 60, labels = '';
    out += '<g class="sv-slices" style="transform-box:fill-box;transform-origin:50% 50%">';
    items.forEach(function (it, k) {
      if (c.sliceOff[it.i]) return;
      var span = total > 0 ? it.v / total * Math.PI * 2 : 0, a1 = a + span;
      if (span < 1e-4) { a = a1; return; }
      it.a0 = a; it.a1 = a1;
      out += '<path class="sv-slice ' + slot(k) + '" data-i="' + k + '" d="' + slicePath(cx, cy, R, r0, a, a1) + '"' + (it.color ? ' style="--sv-sc:' + esc(it.color) + '"' : '') + '/>';
      if (showLbl && span / (Math.PI * 2) >= 0.05) {
        var mid = (a + a1) / 2, rr = r0 > 0 ? (R + r0) / 2 : R * 0.64, pp = pt(cx, cy, rr, mid);
        labels += '<text class="sv-slice-lbl" x="' + r1(pp[0]) + '" y="' + r1(pp[1]) + '">' + Math.round(it.v / total * 100) + '%</text>';
      }
      a = a1;
    });
    out += '</g>' + labels;
    if (donut) {
      var cv = A(c.el, 'center-value'), cl = A(c.el, 'center-label');
      var big = cv != null ? cv : fv(total, true), small = cl != null ? cl : (A(c.el, 'unit') ? '' : 'Total');
      c.geo.centerVal = big; c.geo.centerLbl = small;
      var fsz = Math.max(fs, Math.min(fs * 2.2, r0 / 3));
      out += '<text class="sv-center-val" x="' + r1(cx) + '" y="' + r1(cy - (small ? fs * 0.45 : 0)) + '" style="font-size:' + r1(fsz) + 'px">' + esc(big) + '</text>';
      if (small !== '') out += '<text class="sv-center-lbl" x="' + r1(cx) + '" y="' + r1(cy + fsz * 0.75) + '">' + esc(small) + '</text>';
    }
    return out;
  }

  /* ---- gauge ---- */
  function arcPath(cx, cy, r, a0, a1) {
    var p0 = pt(cx, cy, r, a0), p1 = pt(cx, cy, r, a1);
    return 'M' + r1(p0[0]) + ' ' + r1(p0[1]) + 'A' + r1(r) + ' ' + r1(r) + ' 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + r1(p1[0]) + ' ' + r1(p1[1]);
  }
  function drawGauge(c) {
    var W = c.W, H = c.H, fs = c.fs, s = c.M.series[0], v = s ? s.vals[s.vals.length - 1] : NaN, fv = valFmt(c), el = c.el, out = '';
    var mn = num(A(el, 'min'), 0), mx = num(A(el, 'max'), 100), frac = isFinite(v) ? Math.max(0, Math.min(1, (v - mn) / ((mx - mn) || 1))) : 0;
    var sweep = Math.max(30, Math.min(340, num(A(el, 'sweep'), 180)));
    var sv = cvar(c.cs, '--sv-start', NaN), startDeg = isFinite(sv) ? sv : (360 - sweep / 2) % 360;
    var a0 = startDeg * Math.PI / 180, a1 = a0 + sweep * Math.PI / 180, av = a0 + (a1 - a0) * frac;
    var pad = 10, semi = sweep <= 190, t, R, cx = W / 2, cy;
    if (semi) { cy = H - pad - fs * 2.2; R = Math.min((W - 2 * pad) / 2, cy - pad); t = Math.max(8, Math.min(30, R * 0.2)); R -= t / 2; }
    else { cy = H / 2; R = Math.min(W, H) / 2 - pad; t = Math.max(8, Math.min(30, R * 0.2)); R -= t / 2; }
    R = Math.max(10, R);
    var color = null, th = A(el, 'thresholds');
    if (th) {
      var list = th.split(',').map(function (x) { var q = x.split(':'); return { b: parseFloat(q[0]), c: (q[1] || '').trim() }; }).filter(function (x) { return isFinite(x.b); }).sort(function (a, b) { return a.b - b.b; });
      for (var i = 0; i < list.length; i++) if (v <= list[i].b) { color = list[i].c; break; }
      if (!color && list.length) color = list[list.length - 1].c;
    }
    c.geo = { kind: 'gauge' };
    out += '<path class="sv-gauge-track" stroke-width="' + r1(t) + '" d="' + arcPath(cx, cy, R, a0, a1 - 1e-4) + '"/>';
    if (frac > 0.002) out += '<path class="sv-gauge-val ' + slot(0) + '" pathLength="1" stroke-width="' + r1(t) + '" d="' + arcPath(cx, cy, R, a0, Math.max(a0 + 0.001, av)) + '"' + (color ? ' style="--sv-sc:' + esc(color) + '"' : sstyle(s || {})) + '/>';
    var big = A(el, 'center-value') != null ? A(el, 'center-value') : fv(v), small = A(el, 'center-label') != null ? A(el, 'center-label') : (s && s.name !== 'Value' ? s.name : '');
    var fsz = Math.max(fs * 1.4, Math.min(fs * 3, R / 2.4));
    out += '<text class="sv-center-val" x="' + r1(cx) + '" y="' + r1(semi ? cy - fsz * 0.2 : cy - (small ? fs * 0.5 : 0)) + '" style="font-size:' + r1(fsz) + 'px">' + esc(big) + '</text>';
    if (small) out += '<text class="sv-center-lbl" x="' + r1(cx) + '" y="' + r1(semi ? cy + fsz * 0.7 : cy + fsz * 0.8) + '">' + esc(small) + '</text>';
    if (semi && bool(A(el, 'ends'), true)) {
      var e0 = pt(cx, cy, R, a0), e1 = pt(cx, cy, R, a1);
      out += '<g class="sv-tick"><text x="' + r1(e0[0]) + '" y="' + r1(cy + t / 2 + fs * 1.1) + '" text-anchor="middle">' + esc(fv(mn, true)) + '</text><text x="' + r1(e1[0]) + '" y="' + r1(cy + t / 2 + fs * 1.1) + '" text-anchor="middle">' + esc(fv(mx, true)) + '</text></g>';
    }
    return out;
  }

  /* ---- tooltip / hover ---- */
  function rowsAt(c, g, i) {
    var M = c.M, rows = [], x, label;
    if (M.mode === 'cat') {
      label = M.labels[i];
      g.vis.forEach(function (s) { var v = s.vals[i]; if (isFinite(v)) rows.push({ s: s, v: v, i: i, x: null }); });
    }
    return { label: label, rows: rows };
  }
  function tipHtml(c, label, rows, fv) {
    var h = label != null && label !== '' ? '<b>' + esc(label) + '</b>' : '';
    rows.forEach(function (r) {
      h += '<div><i class="' + slot(r.s ? r.s.i : r.slot) + '"' + (r.color ? ' style="--sv-sc:' + esc(r.color) + '"' : '') + '></i>' + (r.name ? esc(r.name) + ': ' : '') + '<span>' + esc(fv(r.v)) + '</span></div>';
    });
    return h;
  }
  function placeTip(c, px, py) {
    var tip = c.tip, tw = tip.offsetWidth, th = tip.offsetHeight, x = px + 14, y = py - th - 10;
    if (x + tw > c.W) x = Math.max(0, px - tw - 14);
    if (y < 0) y = py + 16;
    if (y + th > c.H) y = Math.max(0, c.H - th);
    tip.style.transform = 'translate(' + r1(x) + 'px,' + r1(y) + 'px)';
  }
  function clearHover(c) {
    c.over.innerHTML = '';
    c.tip.classList.remove('on');
    if (c.hovered) { c.hovered.forEach(function (n) { n.classList.remove('is-hover'); }); c.hovered = null; }
    if (c.type === 'pie' || c.type === 'donut') {
      var sl = c.plot.querySelectorAll('.sv-slice.is-dim'); for (var i = 0; i < sl.length; i++) sl[i].classList.remove('is-dim');
      restoreCenter(c);
    }
    c.hv = null;
  }
  function restoreCenter(c) {
    var g = c.geo; if (!g || g.kind !== 'pie') return;
    var cv = c.plot.querySelector('.sv-center-val'), cl = c.plot.querySelector('.sv-center-lbl');
    if (cv && g.centerVal != null) cv.textContent = g.centerVal;
    if (cl && g.centerLbl != null) cl.textContent = g.centerLbl;
  }
  function hoverIndex(c, i, px, py, silent) {
    var g = c.geo, M = c.M, fv = g.fv, overlay = '', rows = [], label, dots = [], xPx;
    if (!g || i == null) return;
    if (g.kind === 'bar' || g.kind === 'hbar') {
      i = Math.max(0, Math.min(M.n - 1, i));
      var r = rowsAt(c, g, i); label = r.label; r.rows.forEach(function (q) { rows.push({ s: q.s, name: q.s.name, v: q.v, color: (q.s.cols && q.s.cols[i]) || q.s.color }); });
      if (c.hovered) c.hovered.forEach(function (n) { n.classList.remove('is-hover'); });
      c.hovered = [].slice.call(c.plot.querySelectorAll('.sv-bar[data-i="' + i + '"]'));
      c.hovered.forEach(function (n) { n.classList.add('is-hover'); });
      if (g.dense || !c.hovered.length) {
        var cpx = g.hb ? g.cy(i) : g.sx(i), half = Math.max(g.catLen, 2) / 2;
        overlay = g.hb ? '<rect class="sv-sel" x="' + r1(g.x0) + '" y="' + r1(cpx - half) + '" width="' + r1(g.pw) + '" height="' + r1(half * 2) + '"/>' : '<rect class="sv-sel" x="' + r1(cpx - half) + '" y="' + r1(g.y0) + '" width="' + r1(half * 2) + '" height="' + r1(g.ph) + '"/>';
      }
      xPx = g.hb ? g.x0 + g.pw / 2 : g.sx(i);
      if (px == null) { px = xPx; py = g.hb ? g.cy(i) : g.y0 + g.ph / 3; }
    } else if (g.kind === 'line' || g.kind === 'area' || g.kind === 'spark') {
      var xv;
      if (M.mode === 'cat') { i = Math.max(0, Math.min(M.n - 1, i)); xv = i; label = M.labels[i]; }
      else { xv = i; }
      g.vis.forEach(function (s) {
        var j = M.mode === 'cat' ? i : nearest(s.xs, xv), v = s.vals[j];
        if (!isFinite(v)) return;
        if (M.mode !== 'cat') { if (label == null) label = M.mode === 'time' ? fullTime(s.xs[j], g.full[1] - g.full[0]) : S.fmt(s.xs[j], '', 3); }
        var yv = v;
        if (g.stacked) { yv = 0; for (var q = 0; q <= g.vis.indexOf(s); q++) { var vv = g.vis[q].vals[j]; if (isFinite(vv)) yv += vv; } }
        var xx = g.sx(M.mode === 'cat' ? j : s.xs[j]);
        if (xPx == null) xPx = xx;
        dots.push({ x: xx, y: g.sy(yv), s: s });
        rows.push({ s: s, name: s.name, v: v, color: s.color });
      });
      if (xPx == null) return;
      overlay = '<line class="sv-cross" x1="' + r1(xPx) + '" x2="' + r1(xPx) + '" y1="' + r1(g.y0) + '" y2="' + r1(g.y1) + '"/>';
      dots.forEach(function (dd) { overlay += '<circle class="sv-hdot ' + slot(dd.s.i) + '" cx="' + r1(dd.x) + '" cy="' + r1(dd.y) + '" r="' + (c.dotR + 1.5) + '"' + (dd.s.color ? ' style="--sv-sc:' + esc(dd.s.color) + '"' : '') + '/>'; });
      if (px == null) { px = xPx; py = g.y0 + g.ph / 3; }
    } else if (g.kind === 'scatter') {
      var hit = i; /* i is { s, j } here */
      var sr = hit.s, j2 = hit.j, xx2 = g.sx(sr.xs[j2]), yy2 = g.sy(sr.vals[j2]);
      label = M.mode === 'time' ? fullTime(sr.xs[j2], g.full[1] - g.full[0]) : 'x ' + S.fmt(sr.xs[j2], '', 3);
      rows.push({ s: sr, name: sr.name, v: sr.vals[j2], color: sr.color });
      overlay = '<circle class="sv-hdot ' + slot(sr.i) + '" cx="' + r1(xx2) + '" cy="' + r1(yy2) + '" r="' + (c.pointSize / 2 + 3) + '"' + (sr.color ? ' style="--sv-sc:' + esc(sr.color) + '"' : '') + '/>';
      if (px == null) { px = xx2; py = yy2; }
      i = j2;
    }
    c.over.innerHTML = overlay;
    c.tip.innerHTML = tipHtml(c, label, rows, fv);
    c.tip.classList.add('on');
    placeTip(c, px, py);
    c.hv = { index: i, label: label, rows: rows };
    var txt = (label != null ? label + ': ' : '') + rows.map(function (q) { return (q.name ? q.name + ' ' : '') + fv(q.v); }).join(', ');
    c.sr.textContent = txt;
    if (!silent) fire(c.el, 'sv-chart-hover', { index: i, label: label, values: rows.map(function (q) { return q.v; }), series: rows.map(function (q) { return q.name; }) });
  }
  function hoverSlice(c, k, px, py) {
    var g = c.geo, it = g.items[k], fv = g.fv;
    if (!it) return;
    var all = c.plot.querySelectorAll('.sv-slice'), i;
    for (i = 0; i < all.length; i++) { all[i].classList.toggle('is-hover', +all[i].getAttribute('data-i') === k); all[i].classList.toggle('is-dim', +all[i].getAttribute('data-i') !== k); }
    c.tip.innerHTML = '<b>' + esc(it.label) + '</b><div><i class="' + slot(k) + '"' + (it.color ? ' style="--sv-sc:' + esc(it.color) + '"' : '') + '></i><span>' + esc(fv(it.v)) + '</span> · ' + (g.total ? S.fmt(it.v / g.total * 100, '', 1) : '0') + '%' + (it.merged ? ' (' + it.merged + ' items)' : '') + '</div>';
    c.tip.classList.add('on');
    if (px == null) { var mid = (it.a0 + it.a1) / 2, pp = pt(g.cx, g.cy, (g.R + g.r0) / 2, mid); px = pp[0]; py = pp[1]; }
    placeTip(c, px, py);
    var cv = c.plot.querySelector('.sv-center-val'), cl = c.plot.querySelector('.sv-center-lbl');
    if (cv && g.r0 > 0) { cv.textContent = fv(it.v, true); if (cl) cl.textContent = clip(it.label, 14); }
    c.sr.textContent = it.label + ': ' + fv(it.v);
    c.hv = { index: k, label: it.label, rows: [{ name: it.label, v: it.v }] };
    fire(c.el, 'sv-chart-hover', { index: it.i, label: it.label, values: [it.v], series: [it.label] });
  }
  function fire(el, name, detail) { el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail || {} })); }

  function pointerPos(c, e) {
    var r = c.svg.getBoundingClientRect(), sx = r.width ? c.W / r.width : 1, sy = r.height ? c.H / r.height : 1;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }
  function onMove(c, e) {
    if (c.drag) return;
    var g = c.geo; if (!g || c.state) return;
    var p = pointerPos(c, e), M = c.M;
    if (g.kind === 'pie') {
      var sl = e.target.closest && e.target.closest('.sv-slice');
      if (sl) hoverSlice(c, +sl.getAttribute('data-i'), p.x, p.y); else clearHover(c);
      return;
    }
    if (g.kind === 'gauge') return;
    if (p.x < g.x0 - 4 || p.x > g.x1 + 4 || p.y < g.y0 - 4 || p.y > g.y1 + 4) { clearHover(c); return; }
    if (g.kind === 'scatter') {
      var best = null, bd = 18 * 18, cx0 = (p.x / g.cell) | 0, cy0 = (p.y / g.cell) | 0, a, b, arr, q;
      for (a = -1; a <= 1; a++) for (b = -1; b <= 1; b++) {
        arr = g.grid[(cx0 + a) * 100000 + (cy0 + b)];
        if (!arr) continue;
        for (q = 0; q < arr.length; q += 4) { var dx = arr[q + 2] - p.x, dy = arr[q + 3] - p.y, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = { s: M.series[arr[q]], j: arr[q + 1] }; } }
      }
      if (best) hoverIndex(c, best, p.x, p.y); else clearHover(c);
      return;
    }
    if (g.kind === 'hbar') { hoverIndex(c, Math.round(g.dmin + (p.y - g.y0) / g.ph * (g.dmax - g.dmin)), p.x, p.y); return; }
    var xv = g.dmin + (p.x - g.x0) / g.pw * (g.dmax - g.dmin);
    if (M.mode === 'cat') hoverIndex(c, Math.round(xv), p.x, p.y);
    else hoverIndex(c, xv, p.x, p.y);
  }

  /* ---- zoom / pan / brush ---- */
  function setView(c, a, b, silent) {
    var g = c.geo; if (!g) return;
    var full = g.full, span = b - a, fspan = full[1] - full[0], minSpan = c.M.mode === 'cat' ? Math.min(fspan, 4) : fspan / 400;
    if (span < minSpan) { var mid = (a + b) / 2; a = mid - minSpan / 2; b = mid + minSpan / 2; span = minSpan; }
    if (span >= fspan * 0.999) { c.view = null; }
    else {
      if (a < full[0]) { a = full[0]; b = a + span; }
      if (b > full[1]) { b = full[1]; a = b - span; }
      c.view = [a, b];
    }
    if (c.view && A(c.el, 'zoom-y') === 'fixed' && !c.fixedY) c.fixedY = [g.ylo, g.yhi];
    if (!c.view) c.fixedY = null;
    c.noAnim = true; schedule(c);
    if (!silent) fire(c.el, 'sv-chart-zoom', { from: c.view ? c.view[0] : full[0], to: c.view ? c.view[1] : full[1], zoomed: !!c.view });
  }
  function bindInteraction(c) {
    var svg = c.svg, ptrs = {}, last = null;
    svg.addEventListener('pointermove', function (e) {
      if (ptrs[e.pointerId]) ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(ptrs), g = c.geo;
      if (c.zoomable && g && g.full && ids.length === 2) {
        var p1 = ptrs[ids[0]], p2 = ptrs[ids[1]], dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (c.pinch && c.pinch.dist > 0) {
          var f = c.pinch.dist / dist, ctr = g.dmin + ((p1.x + p2.x) / 2 - svg.getBoundingClientRect().left - g.x0) / g.pw * (g.dmax - g.dmin);
          var span = (g.dmax - g.dmin) * f; setView(c, ctr - (ctr - g.dmin) * f, ctr - (ctr - g.dmin) * f + span);
        }
        c.pinch = { dist: dist }; return;
      }
      if (c.drag) {
        var p = pointerPos(c, e), dx = p.x - c.drag.x;
        if (Math.abs(dx) > 3) c.drag.moved = true;
        if (c.drag.brush) {
          var x0 = Math.max(g.x0, Math.min(c.drag.x, p.x)), x1 = Math.min(g.x1, Math.max(c.drag.x, p.x));
          c.over.innerHTML = '<rect class="sv-sel" x="' + r1(x0) + '" y="' + r1(g.y0) + '" width="' + r1(x1 - x0) + '" height="' + r1(g.ph) + '"/>';
        } else if (g.full) {
          var per = (c.drag.b - c.drag.a) / g.pw, na = c.drag.a - dx * per;
          setView(c, na, na + (c.drag.b - c.drag.a), true);
        }
        return;
      }
      onMove(c, e);
    });
    svg.addEventListener('pointerleave', function () { if (!c.drag) clearHover(c); });
    svg.addEventListener('pointerdown', function (e) {
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      var g = c.geo; if (!g) return;
      if (c.zoomable && g.full && (g.kind === 'bar' || g.kind === 'line' || g.kind === 'area' || g.kind === 'scatter')) {
        var p = pointerPos(c, e);
        if (p.x < g.x0 || p.x > g.x1) return;
        c.drag = { x: p.x, a: g.dmin, b: g.dmax, brush: e.shiftKey, moved: false, id: e.pointerId };
        try { svg.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
        if (!e.shiftKey) svg.classList.add('is-pan');
        clearHover(c);
      }
    });
    function up(e) {
      delete ptrs[e.pointerId]; c.pinch = null;
      var g = c.geo, dr = c.drag;
      if (dr && dr.id === e.pointerId) {
        c.drag = null; svg.classList.remove('is-pan');
        if (dr.brush && dr.moved) {
          var p = pointerPos(c, e), xa = Math.min(dr.x, p.x), xb = Math.max(dr.x, p.x);
          c.over.innerHTML = '';
          if (xb - xa > 8) setView(c, dr.a + (xa - g.x0) / g.pw * (dr.b - dr.a), dr.a + (xb - g.x0) / g.pw * (dr.b - dr.a));
        } else if (dr.moved) fire(c.el, 'sv-chart-zoom', { from: c.view ? c.view[0] : g.full[0], to: c.view ? c.view[1] : g.full[1], zoomed: !!c.view });
        if (!dr.moved) clickAt(c, e);
        return;
      }
      if (e.type === 'pointerup') clickAt(c, e);
    }
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', function (e) {
      var g = c.geo;
      if (!c.zoomable || !g || !g.full || g.kind === 'pie' || g.kind === 'gauge' || g.kind === 'hbar') return;
      e.preventDefault();
      var p = pointerPos(c, e), f = Math.exp(e.deltaY * 0.0016), anchor = g.dmin + Math.max(0, Math.min(1, (p.x - g.x0) / g.pw)) * (g.dmax - g.dmin);
      setView(c, anchor - (anchor - g.dmin) * f, anchor + (g.dmax - anchor) * f);
    }, { passive: false });
    svg.addEventListener('dblclick', function () { if (c.zoomable) { setView(c, 0, 1e18); } });
    svg.addEventListener('keydown', function (e) {
      var g = c.geo, M = c.M; if (!g) return;
      if (e.key === 'Escape') { clearHover(c); return; }
      if (g.kind === 'pie') {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { var n = g.items.length; c.kb = ((c.kb == null ? -1 : c.kb) + (e.key === 'ArrowRight' ? 1 : -1) + n) % n; hoverSlice(c, c.kb); e.preventDefault(); }
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        var n2 = M.n, cur = c.kb == null ? -1 : c.kb;
        cur = e.key === 'Home' ? 0 : e.key === 'End' ? n2 - 1 : cur + (e.key === 'ArrowRight' ? 1 : -1);
        c.kb = Math.max(0, Math.min(n2 - 1, cur));
        if (g.kind === 'scatter') { var s0 = g.vis[0]; if (s0) hoverIndex(c, { s: s0, j: Math.min(c.kb, s0.vals.length - 1) }); }
        else if (M.mode === 'cat') hoverIndex(c, c.kb);
        else { var s1 = g.vis[0]; if (s1) hoverIndex(c, s1.xs[Math.min(c.kb, s1.xs.length - 1)]); }
      } else if (c.zoomable && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') && g.full) {
        var f = e.key === '-' ? 1.4 : e.key === '0' ? 0 : 0.7, mid = (g.dmin + g.dmax) / 2, half = (g.dmax - g.dmin) / 2 * f;
        if (f === 0) setView(c, 0, 1e18); else setView(c, mid - half, mid + half);
      }
    });
  }
  function clickAt(c, e) {
    var g = c.geo; if (!g || c.state) return;
    if (g.kind === 'pie') {
      var sl = e.target.closest && e.target.closest('.sv-slice');
      if (sl) { var it = g.items[+sl.getAttribute('data-i')]; fire(c.el, 'sv-chart-click', { index: it.i, label: it.label, values: [it.v], series: [it.label] }); }
      return;
    }
    if (c.hv) fire(c.el, 'sv-chart-click', { index: c.hv.index, label: c.hv.label, values: c.hv.rows.map(function (q) { return q.v; }), series: c.hv.rows.map(function (q) { return q.name; }) });
  }

  /* ---- legend ---- */
  function legendItems(c) {
    var M = c.M, pie = c.type === 'pie' || c.type === 'donut';
    if (pie) return pieItems(c).map(function (it, k) { return { key: it.i, name: it.label, slot: k, color: it.color, off: !!c.sliceOff[it.i] }; });
    return M.series.map(function (s) { return { key: s.i, name: s.name, slot: s.i, color: s.color, off: s.off }; });
  }
  function buildLegend(c) {
    var lg = c.legend, items = legendItems(c), pie = c.type === 'pie' || c.type === 'donut';
    var mode = A(c.el, 'legend'), show = mode ? mode !== 'none' : (pie ? items.length > 1 && items.length <= 24 : items.length > 1);
    if (c.type === 'spark' || c.type === 'gauge') show = false;
    var sig = items.map(function (q) { return q.name + '|' + q.color + '|' + q.off; }).join('\u0001') + show;
    if (c.legendSig === sig) return;
    c.legendSig = sig;
    lg.style.display = show ? '' : 'none';
    lg.innerHTML = show ? items.map(function (q) {
      return '<button type="button" class="sv-lg ' + slot(q.slot) + (q.off ? ' off' : '') + '" data-k="' + q.key + '" aria-pressed="' + (!q.off) + '"><i' + (q.color ? ' style="--sv-sc:' + esc(q.color) + '"' : '') + '></i>' + esc(q.name) + '</button>';
    }).join('') : '';
  }
  function onLegend(c, e) {
    var b = e.target.closest && e.target.closest('.sv-lg'); if (!b) return;
    var k = +b.getAttribute('data-k');
    if (c.type === 'pie' || c.type === 'donut') { c.sliceOff[k] = !c.sliceOff[k]; if (k === -1 && !c.sliceOff[k]) delete c.sliceOff[k]; }
    else { var s = c.M.series[k]; if (s) { s.off = !s.off; c.offNames[s.name] = s.off; } }
    c.noAnim = true; c.legendSig = null; render(c);
    fire(c.el, 'sv-chart-legend', { key: k, off: b.classList.contains('off') });
  }

  /* ---- state overlay ---- */
  function updateStateUI(c) {
    var el = c.el, st = el.getAttribute('data-state'), msg = c.stateMsg;
    c.state = st;
    if (!msg) msg = st === 'loading' ? (A(el, 'loading-text') || 'Loading…') : st === 'empty' ? (A(el, 'empty-text') || 'No data') : st === 'error' ? (A(el, 'error-text') || 'Could not load data') : '';
    c.msg.textContent = msg;
    c.spin.style.display = st === 'loading' ? '' : 'none';
    c.svg.setAttribute('aria-busy', st === 'loading' ? 'true' : 'false');
  }
  function setState(c, st, msg) {
    var el = c.el, cur = el.getAttribute('data-state');
    c.stateMsg = msg || '';
    if (st) { if (cur !== st) el.setAttribute('data-state', st); c.stateAuto = true; }
    else if (c.stateAuto) { el.removeAttribute('data-state'); c.stateAuto = false; }
    updateStateUI(c);
  }

  /* ---- render pipeline ---- */
  function readStyle(c) {
    var cs = c.cs = getComputedStyle(c.el);
    c.fs = parseFloat(cs.fontSize) || 12;
    c.pad = { t: cvar(cs, '--sv-pad-top', NaN), r: cvar(cs, '--sv-pad-right', NaN), b: cvar(cs, '--sv-pad-bottom', NaN), l: cvar(cs, '--sv-pad-left', NaN) };
    c.radius = cvar(cs, '--sv-radius', 3);
    c.dotR = cvar(cs, '--sv-dot', 3.5);
    c.pointSize = cvar(cs, '--sv-point-size', 6);
    c.denseAt = num(A(c.el, 'dense-at'), 600);
  }
  function updateHeader(c) {
    var el = c.el, t = A(el, 'chart-title') || el.getAttribute('sv-title') || '', sub = A(el, 'subtitle') || '';
    c.titleEl.textContent = t; c.subEl.textContent = sub;
    c.head.hidden = !(t || sub);
    var lg = A(el, 'legend');
    if (lg && /^(top|bottom|left|right|none)$/.test(lg) && el.getAttribute('data-legend') !== lg) el.setAttribute('data-legend', lg);
  }
  function isEmptyModel(c) {
    var M = c.M;
    if (!M.series.length) return true;
    if (c.type === 'pie' || c.type === 'donut') return !M.series[0].vals.some(function (v) { return isFinite(v) && v > 0; });
    return !M.series.some(function (s) { return s.vals.some(isFinite); });
  }
  function startPlay(c) {
    var el = c.el;
    clearTimeout(c.playT);
    el.classList.remove('sv-play'); void el.offsetWidth; el.classList.add('sv-play');
    var cs = c.cs, dur = cdur(cs, '--sv-dur', 700), delay = cdur(cs, '--sv-delay', 0), st = cdur(cs, '--sv-stagger', 10), mx = cdur(cs, '--sv-stagger-max', 900);
    c.playT = setTimeout(function () { el.classList.remove('sv-play'); }, dur * 1.7 + delay + Math.min((c.M.n || 1) * st, mx) + 700);
  }
  function render(c) {
    if (!c.alive) return;
    c.pending = false;
    var el = c.el, W = Math.floor(c.body.clientWidth), H = Math.floor(c.body.clientHeight);
    if (W < 8 || H < 8) { c.needs = true; return; }
    c.needs = false; c.W = W; c.H = H;
    try {
      readStyle(c);
      updateHeader(c);
      if (c.dirty) {
        c.M = buildModel(readRaw(el), el, c.type);
        c.M.series.forEach(function (s) { if (c.offNames[s.name]) s.off = true; });
        c.dirty = false; c.pendRaw = null; c.legendSig = null; c.kb = null;
      }
      var html = '', empty = isEmptyModel(c);
      c.hovered = null; c.hv = null;
      if (!empty) {
        switch (c.type) {
          case 'bar': html = drawBars(c, false); break;
          case 'hbar': html = drawBars(c, true); break;
          case 'line': case 'area': html = drawLines(c, c.type); break;
          case 'spark': html = drawLines(c, 'spark'); break;
          case 'scatter': html = drawScatter(c); break;
          case 'pie': html = drawPie(c, false); break;
          case 'donut': html = drawPie(c, true); break;
          case 'gauge': html = drawGauge(c); break;
        }
      } else c.geo = null;
      c.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      c.plot.innerHTML = html;
      c.over.innerHTML = '';
      c.tip.classList.remove('on');
      if (c.zoomable && c.geo && c.geo.full) c.svg.setAttribute('data-zoomable', ''); else c.svg.removeAttribute('data-zoomable');
      buildLegend(c);
      c.svg.setAttribute('aria-label', (A(el, 'chart-title') || el.getAttribute('sv-title') || c.type + ' chart') + ' — ' + c.type + ' chart, ' + (empty ? 'no data' : c.M.n + ' items' + (c.M.series.length > 1 ? ', ' + c.M.series.length + ' series' : '')));
      if (empty) { if (!c.loading && !el.getAttribute('data-state')) setState(c, 'empty'); }
      else {
        if (c.stateAuto && !c.loading) setState(c, null);
        if (!c.played && bool(A(el, 'animate'), true)) { c.played = true; startPlay(c); }
        else if (!c.played) c.played = true;
        else if (c.replayNext) { startPlay(c); }
      }
      c.replayNext = false; c.noAnim = false;
      updateStateUI(c);
      if (!empty && !c.readyDone) { c.readyDone = true; c.resolveReady(el); fire(el, 'sv-chart-ready', { type: c.type, n: c.M.n }); }
      fire(el, 'sv-chart-render', { type: c.type, width: W, height: H, n: c.M.n });
    } catch (err) {
      if (w.console) console.error('[graft.savin] render failed', err);
      setState(c, 'error', err && err.message);
      fire(el, 'sv-chart-error', { error: err });
    }
  }
  function schedule(c) { if (c.pending || !c.alive || !c.visible) return; c.pending = true; requestAnimationFrame(function () { render(c); }); }

  /* ---- data loading (src / path / poll) ---- */
  function plainLoad(url, o) {
    if (/^[\s\u0000-\u001f]*(javascript|vbscript)/i.test(String(url))) return Promise.reject(new Error('Blocked URL'));
    var init = { method: o.method || 'GET', headers: Object.assign({}, o.headers || {}), signal: o.signal }, q = [], k, v;
    if (o.credentials) init.credentials = o.credentials;
    if (o.params) { for (k in o.params) { v = o.params[k]; if (v != null) q.push(encodeURIComponent(k) + '=' + encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : v)); } if (q.length) url += (url.indexOf('?') < 0 ? '?' : '&') + q.join('&'); }
    if (o.body != null && init.method !== 'GET' && init.method !== 'HEAD') { init.body = typeof o.body === 'object' ? JSON.stringify(o.body) : o.body; if (typeof o.body === 'object' && !init.headers['Content-Type']) init.headers['Content-Type'] = 'application/json'; }
    return fetch(url, init).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url); return r.text(); }).then(function (t) {
      var s = t.trim(), v;
      try { v = JSON.parse(s); }
      catch (e) {
        if (o.type === 'json') throw e;
        if (s.charAt(0) === '{' && s.indexOf('\n') > 0) v = s.split('\n').filter(Boolean).map(function (l) { return JSON.parse(l); });
        else v = S.csv(s, o.type === 'tsv' ? '\t' : undefined);
      }
      return o.path ? S.path(v, o.path) : v;
    });
  }
  function fetchData(c, force) {
    var el = c.el, src = A(el, 'src');
    if (!src) return Promise.resolve(null);
    var o = { path: A(el, 'path'), method: A(el, 'method'), force: !!force, type: A(el, 'src-type') || undefined, params: J(el, 'params'), body: J(el, 'body'), headers: J(el, 'headers-json'),
      credentials: A(el, 'credentials') || undefined, timeout: A(el, 'timeout') != null ? num(A(el, 'timeout'), undefined) : undefined, retry: A(el, 'retry') != null ? num(A(el, 'retry'), undefined) : undefined }, id = ++c.loadId;
    if (c.abort) { try { c.abort.abort(); } catch (e) { /* ignore */ } }
    c.abort = w.AbortController ? new AbortController() : null;
    if (c.abort) o.signal = c.abort.signal;
    c.loading = true;
    if (!c.M.n || !c.hasData) setState(c, 'loading');
    var loader = S.data && S.data.load ? S.data.load : plainLoad;
    return Promise.resolve().then(function () { return loader(src, o); }).then(function (data) {
      if (id !== c.loadId) return;
      c.loading = false; c.hasData = true; el._data = data; c.dirty = true;
      setState(c, null);
      if (c.visible) render(c);
      fire(el, 'sv-chart-data', { data: data, src: src });
      return data;
    }).catch(function (err) {
      if (id !== c.loadId || (err && err.name === 'AbortError')) return;
      c.loading = false;
      setState(c, 'error', err && err.message);
      fire(el, 'sv-chart-error', { error: err, src: src });
    });
  }
  function startPoll(c) {
    clearInterval(c.pollT);
    var ms = num(A(c.el, 'poll') || A(c.el, 'refresh'), 0);
    if (ms >= 200 && A(c.el, 'src')) c.pollT = setInterval(function () { if (!d.hidden && c.visible && !c.loading) fetchData(c, true); }, ms);
  }

  /* ---- exporting ---- */
  function modelToRaw(M) {
    if (M.mode === 'cat') return { labels: M.labels.slice(), series: M.series.map(function (s) { return { name: s.name, color: s.color, values: s.vals.slice(), colors: s.cols } ; }) };
    return { series: M.series.map(function (s) { return { name: s.name, color: s.color, values: s.vals.map(function (v, i) { return [s.xs[i], v]; }) }; }) };
  }
  function svgStyle(c) {
    var cs = c.cs || getComputedStyle(c.el), v = function (n, d0) { return cs.getPropertyValue(n).trim() || d0; }, s = '', i;
    for (i = 1; i <= 12; i++) s += '.sv-s' + i + '{--sv-sc:' + v('--sv-c' + i, '#2563eb') + '}';
    var fg = v('--sv-fg', '#0f172a'), mu = v('--sv-muted', '#475569'), gr = v('--sv-grid', '#e2e8f0'), ax = v('--sv-axis', '#94a3b8'), bg = v('--sv-bg', '#ffffff');
    s += 'text{font:' + c.fs + 'px sans-serif;fill:' + mu + '}.sv-grid line{stroke:' + gr + '}.sv-axis line{stroke:' + ax + '}.sv-bar,.sv-bars,.sv-slice,.sv-scatter-dot{fill:var(--sv-sc)}.sv-slice{stroke:' + bg + ';stroke-width:2}.sv-line{fill:none;stroke:var(--sv-sc);stroke-width:2.25;stroke-linejoin:round}.sv-area{fill:var(--sv-sc);fill-opacity:.16}.sv-dot{fill:' + bg + ';stroke:var(--sv-sc);stroke-width:2}.sv-scatter{fill:none;stroke:var(--sv-sc);stroke-width:' + c.pointSize + ';stroke-linecap:round}.sv-gauge-track{fill:none;stroke:' + gr + '}.sv-gauge-val{fill:none;stroke:var(--sv-sc);stroke-linecap:round}.sv-center-val{fill:' + fg + ';font-weight:700;text-anchor:middle;dominant-baseline:central}.sv-center-lbl,.sv-slice-lbl{text-anchor:middle;dominant-baseline:central}.sv-slice-lbl{fill:#fff}';
    return s;
  }

  /* ---- public element API ---- */
  var API = {
    setData: function (raw, o) {
      var c = ensure(this);
      this._data = raw == null ? null : raw;
      c.dirty = true; c.hasData = raw != null;
      if (o && o.replay) c.replayNext = true;
      setState(c, null);
      if (c.visible) { schedule(c); } return this;
    },
    getData: function () { var c = ensure(this); return c.M; },
    addPoint: function (v, label) {
      /* safe to call many times before the next frame: pending points accumulate in c.pendRaw */
      var c = ensure(this), M = c.M, raw = (c.dirty && c.pendRaw && this._data === c.pendRaw) ? c.pendRaw : modelToRaw(M), vals, mp = num(A(this, 'max-points'), 0);
      if (!raw.series.length) raw = { labels: [], series: [{ name: A(this, 'names') || 'Value', values: [] }] };
      if (raw.labels) {
        vals = Array.isArray(v) ? v : [v];
        raw.labels.push(label != null ? String(label) : String(raw.labels.length + 1));
        raw.series.forEach(function (s, k) { s.values.push(toNum(vals[k] != null ? vals[k] : NaN)); });
        if (mp > 0 && raw.labels.length > mp) { var cut = raw.labels.length - mp; raw.labels.splice(0, cut); raw.series.forEach(function (s) { s.values.splice(0, cut); }); }
      } else {
        raw.series.forEach(function (s, k) {
          var item = Array.isArray(v) && Array.isArray(v[0]) ? v[k] : v, x, y;
          if (item == null) return;
          if (Array.isArray(item)) { x = item[0]; y = item[1]; } else if (typeof item === 'object') { x = item.x; y = item.y != null ? item.y : item.value; } else { x = s.values.length ? s.values[s.values.length - 1][0] + 1 : 0; y = item; }
          s.values.push([x, toNum(y)]);
          if (mp > 0 && s.values.length > mp) s.values.splice(0, s.values.length - mp);
        });
      }
      this._data = c.pendRaw = raw; c.dirty = true; c.hasData = true; c.noAnim = true;
      schedule(c); return this;
    },
    configure: function (obj, replace) {
      var cur = (!replace && this._cf && this._cf.cfg) || {}, next = {}, k, an = 'settings', i;
      for (i = 0; i < SETTINGS_ATTRS.length; i++) if (this.hasAttribute(SETTINGS_ATTRS[i])) { an = SETTINGS_ATTRS[i]; break; }
      for (k in cur) next[k] = cur[k];
      for (k in (obj || {})) next[k] = obj[k];
      this.setAttribute(an, JSON.stringify(next));
      attrChanged(this, an, null, null);
      return this;
    },
    clear: function () { var c = ensure(this); this._data = []; c.dirty = true; c.hasData = false; schedule(c); return this; },
    render: function () { var c = ensure(this); c.visible = true; c.dirty = true; render(c); return this; },
    replay: function () { var c = ensure(this); c.replayNext = true; c.visible = true; render(c); return this; },
    refresh: function () { return fetchData(ensure(this), true); },
    load: function (url, opts) { this.setAttribute('src', url); if (opts && opts.path) this.setAttribute('path', opts.path); return fetchData(ensure(this), true); },
    resetZoom: function () { var c = ensure(this); c.view = null; c.fixedY = null; c.noAnim = true; schedule(c); return this; },
    zoomTo: function (a, b) { var c = ensure(this); if (!c.geo) render(c); if (c.geo) setView(c, a, b); return this; },
    toggleSeries: function (i, force) {
      var c = ensure(this), s = c.M.series[i]; if (!s) return this;
      s.off = force == null ? !s.off : !force; c.offNames[s.name] = s.off; c.legendSig = null; c.noAnim = true; schedule(c); return this;
    },
    highlight: function (i) {
      var c = ensure(this); if (!c.geo || c.state) return this;
      if (i == null) { clearHover(c); return this; }
      if (c.geo.kind === 'pie') hoverSlice(c, i); else if (c.geo.kind !== 'scatter' && c.geo.kind !== 'gauge') hoverIndex(c, i, null, null, true);
      return this;
    },
    setState: function (st, msg) { var c = ensure(this); setState(c, st, msg); return this; },
    toSVG: function () {
      var c = ensure(this); c.visible = true; render(c);
      var s = c.svg.cloneNode(true);
      s.setAttribute('xmlns', NS); s.setAttribute('width', c.W); s.setAttribute('height', c.H);
      var ov = s.querySelector('.sv-over'); if (ov) ov.innerHTML = '';
      s.insertAdjacentHTML('afterbegin', '<style>' + svgStyle(c) + '</style>');
      return s.outerHTML;
    }
  };
  function ensure(el) { return el._g || mount(el); }
  function install(el) {
    Object.keys(API).forEach(function (k) { if (typeof el[k] !== 'function') el[k] = API[k]; });
    if (!Object.getOwnPropertyDescriptor(el, 'data') && !('data' in Object.getPrototypeOf(el))) defineProps(el);
  }
  function defineProps(target) {
    Object.defineProperty(target, 'data', { configurable: true, get: function () { return this._data; }, set: function (v) { this.setData(v); } });
    Object.defineProperty(target, 'model', { configurable: true, get: function () { return ensure(this).M; } });
    Object.defineProperty(target, 'ready', { configurable: true, get: function () { return ensure(this).ready; } });
    Object.defineProperty(target, 'settings', { configurable: true, get: function () { ensure(this); return this._cf ? this._cf.cfg : null; }, set: function (v) { this.configure(v, true); } });
    Object.defineProperty(target, 'chartType', { configurable: true, get: function () { return ensure(this).type; } });
  }

  /* ---- mount / unmount ---- */
  function chartType(el) {
    return ALIAS[A(el, 'type')] || ALIAS[TAGS[el.localName]] || ALIAS[el.getAttribute('sv-chart')] || 'bar';
  }
  function watchKids(c) {
    c.mo.disconnect();
    c.mo.observe(c.el, { childList: true });
    [].forEach.call(c.el.children, function (k) { if (/^(sv-item|sv-series|sv-point|script)$/.test(k.localName)) c.mo.observe(k, { attributes: true, childList: true, subtree: true, characterData: true }); });
  }
  function mount(el) {
    if (el._g) return el._g;
    applySettings(el);
    var c = el._g = { el: el, type: chartType(el), M: { mode: 'cat', labels: [], series: [], n: 0 }, offNames: {}, sliceOff: {}, view: null, loadId: 0, dirty: true, alive: true, visible: false, played: false, pending: false };
    c.ready = new Promise(function (res) { c.resolveReady = res; });
    c.srcSeen = A(el, 'src');
    install(el);
    if (el.hasAttribute('title') && !el.hasAttribute('chart-title')) { el.setAttribute('chart-title', el.getAttribute('title')); el.removeAttribute('title'); }
    c.zoomable = bool(A(el, 'data-zoomable') === '' ? '' : A(el, 'data-zoomable'), false) && A(el, 'data-zoomable') !== null;
    var wrap = d.createElement('div');
    wrap.className = 'sv-wrap';
    wrap.innerHTML = '<div class="sv-head" hidden><div class="sv-title"></div><div class="sv-sub"></div></div><div class="sv-main"><div class="sv-body"><svg class="sv-svg" role="img" tabindex="0" focusable="true"><g class="sv-plot"></g><g class="sv-over"></g></svg><div class="sv-tip" role="presentation"></div><div class="sv-state"><div><div class="sv-spin"></div><div class="sv-msg"></div></div></div><div class="sv-sr" aria-live="polite"></div></div><div class="sv-legend"></div></div>';
    el.appendChild(wrap);
    c.wrap = wrap; c.head = wrap.querySelector('.sv-head'); c.titleEl = wrap.querySelector('.sv-title'); c.subEl = wrap.querySelector('.sv-sub');
    c.body = wrap.querySelector('.sv-body'); c.svg = wrap.querySelector('.sv-svg'); c.plot = wrap.querySelector('.sv-plot'); c.over = wrap.querySelector('.sv-over');
    c.tip = wrap.querySelector('.sv-tip'); c.legend = wrap.querySelector('.sv-legend'); c.sr = wrap.querySelector('.sv-sr'); c.msg = wrap.querySelector('.sv-msg'); c.spin = wrap.querySelector('.sv-spin');
    if (c.type === 'spark') c.svg.removeAttribute('tabindex');
    bindInteraction(c);
    c.legend.addEventListener('click', function (e) { onLegend(c, e); });
    c.mo = new MutationObserver(function (list) { c.dirty = true; if (list.some(function (m) { return m.target === el; })) watchKids(c); schedule(c); });
    watchKids(c);
    if (w.ResizeObserver) { c.ro = new ResizeObserver(function () { if (c.visible) schedule(c); }); c.ro.observe(c.body); }
    function go() {
      if (c.visible) return;
      c.visible = true;
      if (A(el, 'src') && !el._data) fetchData(c); else if (!c.M.n) render(c); else schedule(c);
      render(c);
      startPoll(c);
    }
    if (w.IntersectionObserver) { c.io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { go(); } c.inView = e.isIntersecting; }); }, { rootMargin: '160px' }); c.io.observe(el); }
    else go();
    updateStateUI(c);
    return c;
  }
  function unmount(el) {
    var c = el._g; if (!c) return;
    c.alive = false;
    clearTimeout(c.playT); clearInterval(c.pollT);
    if (c.io) c.io.disconnect(); if (c.ro) c.ro.disconnect(); if (c.mo) c.mo.disconnect();
    if (c.abort) { try { c.abort.abort(); } catch (e) { /* ignore */ } }
    if (c.wrap && c.wrap.parentNode) c.wrap.parentNode.removeChild(c.wrap);
    el.classList.remove('sv-play');
    el._g = null;
  }
  function attrChanged(el, name, oldV, newV) {
    var c = el._g; if (!c || !c.alive) return;
    if (name === 'data-state') { updateStateUI(c); return; }
    if (SETTINGS_ATTRS.indexOf(name) >= 0) {
      var prevSrc = c.srcSeen;
      applySettings(el);
      c.type = chartType(el); c.view = null; c.legendSig = null;
      c.zoomable = A(el, 'data-zoomable') !== null && A(el, 'data-zoomable') !== 'false';
      c.srcSeen = A(el, 'src');
      if (c.srcSeen !== prevSrc) { el._data = null; c.hasData = false; if (c.visible && c.srcSeen) fetchData(c, true); }
      startPoll(c); c.dirty = true; c.noAnim = true; schedule(c);
      return;
    }
    if (name === 'data-dense' && (newV === 'auto' || oldV === 'auto')) return;
    if (name === 'type' || name === 'sv-type' || name === 'sv-chart') { c.type = chartType(el); c.view = null; }
    if (name === 'data-zoomable' || name === 'sv-data-zoomable') { c.zoomable = A(el, 'data-zoomable') !== null && A(el, 'data-zoomable') !== 'false'; if (!c.zoomable) c.view = null; }
    if (name === 'src' || name === 'sv-src') { c.srcSeen = A(el, 'src'); el._data = null; c.hasData = false; if (c.visible) fetchData(c, true); startPoll(c); return; }
    if (name === 'poll' || name === 'refresh' || name === 'sv-poll') { startPoll(c); return; }
    if (name === 'legend') c.legendSig = null;
    c.dirty = true; c.noAnim = true;
    schedule(c);
  }

  /* ---- custom elements ---- */
  var OBS = [];
  ATTRS.forEach(function (n) { if (OBS.indexOf(n) < 0) OBS.push(n); if (n.indexOf('sv-') !== 0 && OBS.indexOf('sv-' + n) < 0) OBS.push('sv-' + n); });
  OBS.push('data-state', 'poll', 'dense-at', 'names', 'x-format', 'slice-labels', 'ends', 'loading-text', 'empty-text', 'error-text', 'headers-json', 'method', 'other-label');
  function define() {
    if (!w.customElements) return false;
    Object.keys(TAGS).forEach(function (tag) {
      if (customElements.get(tag)) return;
      var Cls = class extends HTMLElement {
        static get observedAttributes() { return OBS; }
        connectedCallback() { mount(this); }
        disconnectedCallback() { var el = this; Promise.resolve().then(function () { if (!el.isConnected) unmount(el); }); }
        attributeChangedCallback(n, o, v) { if (o !== v) attrChanged(this, n, o, v); }
      };
      Object.keys(API).forEach(function (k) { Cls.prototype[k] = API[k]; });
      defineProps(Cls.prototype);
      customElements.define(tag, Cls);
    });
    return true;
  }
  function scan(root) {
    root = root || d;
    var list = root.querySelectorAll ? root.querySelectorAll('[sv-chart]') : [], i;
    if (root.nodeType === 1 && root.hasAttribute('sv-chart')) mount(root);
    for (i = 0; i < list.length; i++) mount(list[i]);
    if (!w.customElements) Object.keys(TAGS).forEach(function (t) { var l = root.querySelectorAll ? root.querySelectorAll(t) : []; for (var j = 0; j < l.length; j++) mount(l[j]); });
  }
  S.graft = { v: '1.1', configure: function (el, obj, replace) { return ensure(el).el.configure(obj, replace); }, parseCfg: S.parseCfg, mount: mount, unmount: unmount, scan: scan, get: function (el) { return el && el._g ? el : null; }, types: Object.keys(ALIAS), tags: Object.keys(TAGS), fmt: S.fmt, model: buildModel, niceScale: niceScale };

  define();
  function start() {
    scan(d);
    new MutationObserver(function (list) {   /* <div sv-chart> is not a custom element: watch its attributes ourselves */
      list.forEach(function (m) {
        var t = m.target;
        if (t._g && !Object.prototype.hasOwnProperty.call(TAGS, t.localName)) attrChanged(t, m.attributeName, m.oldValue, t.getAttribute(m.attributeName));
      });
    }).observe(d.documentElement, { attributes: true, subtree: true, attributeOldValue: true, attributeFilter: OBS });
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        m.addedNodes.forEach(function (n) { if (n.nodeType === 1 && !(n.closest && n.closest('.sv-wrap'))) scan(n); });
        m.removedNodes.forEach(function (n) { if (n.nodeType === 1 && n._g && !n.isConnected) { var el = n; Promise.resolve().then(function () { if (!el.isConnected) unmount(el); }); } });
      });
    }).observe(d.documentElement, { childList: true, subtree: true });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
