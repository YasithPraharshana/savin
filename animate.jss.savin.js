/*! animate.jss.savin.js v1.1
 * Attribute / scroll / hover / click / focus driven animations.
 * REQUIRED PAIR: animate.savin.css + animate.jss.savin.css (this file does nothing useful without them).
 *
 * HTML
 *   <div sv-anim="fade-in-up" sv-trigger="view" sv-dur="700" sv-delay="100" sv-ease="out-expo" sv-once>
 *   <b sv-count="1280" sv-format="compact">            number counter (sv-from, sv-decimals, sv-prefix, sv-suffix, sv-locale)
 *   <h2 sv-split="chars" sv-anim="fade-in-up" sv-stagger="30">
 *   <ul sv-stagger-step="80">...</ul>                   children get --i, CSS adds the delay
 *   <sv-animate anim="zoom-in" trigger="view">...</sv-animate>
 *   triggers: load | view | hover | click | focus | manual   (space separated list allowed)
 *   more: sv-iter, sv-dir, sv-fill, sv-threshold (0-1), sv-margin, sv-once
 * JS
 *   Savin.anim.play(el, 'tada')   Savin.anim.replay(el)   Savin.anim.reset(el)
 *   Savin.anim.stagger(list, {step: 80, anim: 'fade-in-up', from: 0})
 *   Savin.anim.count(el, 2500, {dur: 1000})   Savin.anim.scan(root)
 * Events (bubble): sv-anim-start, sv-anim-end   State classes: sv-playing, sv-played, sv-ended, sv-counting
 */
(function (w, d) {
  'use strict';
  var S = w.Savin = w.Savin || {};
  if (S.anim && S.anim.v) return;
  var root = d.documentElement;
  root.classList.add('sv-js');

  var SEL = '[sv-anim],sv-animate,[sv-count],[sv-split],[sv-stagger-step]';
  var EASE = { 'out-expo': 'cubic-bezier(.16,1,.3,1)', 'out-back': 'cubic-bezier(.34,1.56,.64,1)', 'in-out-cubic': 'cubic-bezier(.65,0,.35,1)', spring: 'cubic-bezier(.5,1.6,.4,.9)', linear: 'linear', 'in': 'ease-in', out: 'ease-out', 'in-out': 'ease-in-out' };
  var DUR = { fast: 300, faster: 150, slow: 1200, slower: 2400 };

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

  function reduced(el) {
    return w.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && !(el.closest && el.closest('[data-motion="always"]'));
  }
  function A(el, n) {
    var v = el.getAttribute('sv-' + n);
    if (v === null && el.localName === 'sv-animate') v = el.getAttribute(n);
    return v;
  }
  function has(el, n) { return A(el, n) !== null; }
  function num(v, def) { var n = parseFloat(v); return isNaN(n) ? def : n; }
  function ms(v, def) {
    if (v == null || v === '') return def;
    if (DUR[v] != null) return DUR[v];
    var n = parseFloat(v);
    if (isNaN(n)) return def;
    return /[^m]s$/.test(v) ? n * 1000 : n;
  }
  function st(el) { return el._sv || (el._sv = {}); }

  function applyVars(el) {
    var s = el.style, v;
    if ((v = A(el, 'dur')) != null) s.setProperty('--dur', ms(v, 600) + 'ms');
    if ((v = A(el, 'delay')) != null) s.setProperty('--delay', ms(v, 0) + 'ms');
    if ((v = A(el, 'ease'))) s.setProperty('--ease', EASE[v] || v);
    if ((v = A(el, 'iter'))) s.setProperty('--iter', v === 'loop' ? 'infinite' : v);
    if ((v = A(el, 'dir'))) s.setProperty('--dir', v);
    if ((v = A(el, 'fill'))) s.setProperty('--fill', v);
  }

  function clearCls(el) {
    var c = st(el);
    if (c.cls) {
      if (el._sp) el._sp.forEach(function (p) { p.classList.remove(c.cls); });
      el.classList.remove(c.cls);
      c.cls = null;
    }
  }
  function finish(el) {
    var c = st(el);
    clearTimeout(c.t);
    if (!el.classList.contains('sv-playing')) return;
    el.classList.remove('sv-playing');
    el.classList.add('sv-played', 'sv-ended');
    el.dispatchEvent(new CustomEvent('sv-anim-end', { bubbles: true, detail: { name: c.name } }));
  }
  function onEnd(e) { if (e.target === this) finish(this); }

  /* ---- split text ---- */
  function split(el) {
    if (el._sp) return;
    var mode = A(el, 'split') || 'words', txt = el.textContent, pcs = [];
    el.setAttribute('aria-label', txt.replace(/\s+/g, ' ').trim());
    el.textContent = '';
    txt.split(/(\s+)/).forEach(function (tok) {
      if (!tok) return;
      if (/^\s+$/.test(tok)) { el.appendChild(d.createTextNode(' ')); return; }
      var wd = d.createElement('span');
      wd.className = 'sv-word'; wd.setAttribute('aria-hidden', 'true');
      el.appendChild(wd);
      if (mode === 'chars') {
        Array.from(tok).forEach(function (ch) {
          var s = d.createElement('span');
          s.className = 'sv-char'; s.textContent = ch; wd.appendChild(s); pcs.push(s);
        });
      } else { wd.textContent = tok; pcs.push(wd); }
    });
    pcs.forEach(function (p, i) { p.style.setProperty('--i', i); });
    el._sp = pcs;
  }
  function playSplit(el, name, o) {
    var c = st(el), pcs = el._sp, step = ms(A(el, 'stagger'), 30), base = ms(A(el, 'delay'), 0) + ((o && o.delay) || 0), cls = 'anim-' + name;
    clearCls(el);
    el.classList.remove('sv-played', 'sv-ended');
    el.classList.add('sv-playing');
    pcs.forEach(function (p, i) {
      p.style.setProperty('--delay', (base + i * step) + 'ms');
      void p.offsetWidth;
      p.classList.add(cls);
    });
    c.cls = cls; c.name = name;
    clearTimeout(c.t);
    c.t = setTimeout(function () { finish(el); }, base + pcs.length * step + ms(A(el, 'dur'), 600) + 120);
  }

  /* ---- counter ---- */
  function count(el, to, o) {
    o = o || {};
    var c = st(el);
    var from = o.from != null ? o.from : (c.cur != null ? c.cur : num(A(el, 'from'), 0));
    to = to != null ? to : num(A(el, 'count'), 0);
    var dur = o.dur != null ? o.dur : ms(A(el, 'dur'), 1200);
    var spec = A(el, 'format'), dec = num(A(el, 'decimals'), null), loc = A(el, 'locale'), pre = A(el, 'prefix') || '', suf = A(el, 'suffix') || '';
    cancelAnimationFrame(c.raf);
    function set(v) { c.cur = v; el.textContent = pre + S.fmt(v, spec, dec, loc, dec != null) + suf; }
    if (reduced(el) || dur <= 0 || from === to) { set(to); el.classList.remove('sv-counting'); return; }
    el.classList.add('sv-counting');
    var t0 = null;
    (function step(t) {
      if (t0 == null) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      set(from + (to - from) * e);
      if (p < 1) c.raf = requestAnimationFrame(step); else el.classList.remove('sv-counting');
    })(performance.now());
  }

  /* ---- play / replay / reset ---- */
  function play(el, name, o) {
    o = o || {};
    var c = st(el);
    if (!c.l) { el.addEventListener('animationend', onEnd); c.l = 1; }
    if (has(el, 'count') && !c.counted) { c.counted = true; count(el); }
    else if (has(el, 'count') && o.recount) count(el);
    name = name || A(el, 'anim') || c.name;
    if (!name) return;
    if (o.delay != null) el.style.setProperty('--delay', o.delay + 'ms');
    if (el._sp) return playSplit(el, name, o);
    clearCls(el);
    el.classList.remove('sv-played', 'sv-ended');
    el.classList.add('sv-playing');
    void el.offsetWidth;
    var cls = 'anim-' + name;
    el.classList.add(cls);
    c.cls = cls; c.name = name;
    var cs = getComputedStyle(el);
    if (cs.animationName === 'none') { finish(el); return; }
    el.dispatchEvent(new CustomEvent('sv-anim-start', { bubbles: true, detail: { name: name } }));
    var iter = cs.animationIterationCount;
    if (iter === 'infinite') { el.classList.add('sv-played'); return; }
    var total = (parseFloat(cs.animationDuration) || 0) * 1000 * (parseFloat(iter) || 1) + (parseFloat(cs.animationDelay) || 0) * 1000;
    clearTimeout(c.t);
    c.t = setTimeout(function () { finish(el); }, total + 150);
  }
  function replay(el, name) { var c = st(el); c.counted = false; play(el, name, { recount: true }); }
  function reset(el) {
    var c = st(el);
    clearTimeout(c.t); cancelAnimationFrame(c.raf);
    clearCls(el);
    el.classList.remove('sv-playing', 'sv-played', 'sv-ended', 'sv-counting');
    if (has(el, 'count')) { c.counted = false; c.cur = null; count(el, num(A(el, 'from'), 0), { dur: 0 }); }
  }
  function stagger(list, o) {
    o = o || {};
    var els = typeof list === 'string' ? d.querySelectorAll(list) : list, step = o.step == null ? 80 : o.step, from = o.from || 0;
    Array.prototype.forEach.call(els, function (el, i) {
      el.style.setProperty('--i', i);
      play(el, o.anim, { delay: from + i * step });
    });
  }

  /* ---- view trigger at the very end of the page ----
     The observer ignores the bottom 5% of the screen, so a small element in the last pixels of a page (a footer line) could never be
     scrolled into the active zone and never played. When the page is scrolled to its end, anything still waiting that is on screen plays. */
  var pend = new Set();
  function flushEnd() {
    if (!pend.size) return;
    if ((w.innerHeight + (w.pageYOffset || root.scrollTop || 0)) < root.scrollHeight - 2) return;
    pend.forEach(function (el) {
      if (!el.isConnected) { pend.delete(el); return; }
      var r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < w.innerHeight && el._sv && el._sv.vp) el._sv.vp();
    });
  }
  w.addEventListener('scroll', flushEnd, { passive: true });
  w.addEventListener('resize', flushEnd);
  w.addEventListener('load', function () { setTimeout(flushEnd, 150); });

  /* ---- init + triggers ---- */
  function init(el) {
    var c = st(el);
    if (c.init) return;
    c.init = true;
    applyVars(el);
    if (has(el, 'stagger-step')) {
      for (var i = 0; i < el.children.length; i++) el.children[i].style.setProperty('--i', i);
    }
    if (el.hasAttribute('sv-split')) { split(el); if (!A(el, 'anim')) c.name = 'fade-in-up'; }
    var isCount = has(el, 'count');
    if (isCount) count(el, num(A(el, 'from'), 0), { dur: 0 });
    if (!A(el, 'anim') && !isCount && !el._sp) return;
    if (!c.l) { el.addEventListener('animationend', onEnd); c.l = 1; }
    var once = has(el, 'once') || isCount;
    String(A(el, 'trigger') || 'view').split(/[\s,]+/).forEach(function (tr) {
      if (tr === 'load') { play(el); }
      else if (tr === 'view') {
        if (!('IntersectionObserver' in w)) { play(el); return; }
        var io = new IntersectionObserver(function (es) {
          es.forEach(function (e) {
            if (e.isIntersecting) { pend.delete(el); play(el); if (once) io.disconnect(); }
            else if (!once && el.classList.contains('sv-played')) { reset(el); pend.add(el); }
          });
        }, { threshold: num(A(el, 'threshold'), 0.15), rootMargin: A(el, 'margin') || '0px 0px -5% 0px' });
        io.observe(el); c.io = io; pend.add(el);
        c.vp = function () { if (el.classList.contains('sv-playing') || el.classList.contains('sv-played')) return; pend.delete(el); play(el); if (once) io.disconnect(); };
      } else if (tr === 'hover' || tr === 'click' || tr === 'focus') {
        var ev = tr === 'hover' ? 'mouseenter' : tr === 'focus' ? 'focusin' : 'click';
        el.addEventListener(ev, function () {
          if (el.classList.contains('sv-playing')) return;
          if (once && el.classList.contains('sv-played')) return;
          replay(el);
        });
      }
    });
  }
  function scan(node) {
    node = node || d;
    if (node.nodeType === 1 && node.matches(SEL)) init(node);
    var l = node.querySelectorAll ? node.querySelectorAll(SEL) : [];
    for (var i = 0; i < l.length; i++) init(l[i]);
  }

  S.anim = { v: '1.0', play: play, replay: replay, reset: reset, stagger: stagger, count: count, split: split, init: init, scan: scan };

  function start() {
    scan(d);
    setTimeout(flushEnd, 300);
    new MutationObserver(function (ms_) {
      ms_.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) scan(n); }); });
    }).observe(root, { childList: true, subtree: true });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
