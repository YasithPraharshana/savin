/*! component.savin.js v1.1
 * Interactive components for component.savin.css.
 * REQUIRED PAIR: component.savin.css + component.savin.js  (slideshow, toast and every sv-* behaviour below; the plain CSS components work without JS)
 *
 * v1.1 website parts (all attribute driven, see the block "website components" further down for the full list):
 *   sv-toggle (navbar menu / drawer)  sv-tabs  sv-open / sv-close (<dialog class="modal">)  .dropdown click+keyboard  sv-theme-toggle  sv-copy
 *   sv-top / data-scrolled / sv-scroll-progress  sv-spy  sv-dismiss  sv-zoom (lightbox)  sv-include (HTML partials)  sv-current  form[sv-validate]  .accordion[sv-exclusive]
 *   JS: Savin.ui.theme / modal / tabs / toggle / copy / include / lightbox / validate / scan
 *
 * <sv-slideshow effect="slide|fade|zoom|flip|stack" autoplay interval="4000" loop="true" start="0" pause-on-hover="true" label="Gallery">
 *   <sv-slide>any content: text, images, other components, charts (sv-bar-chart ...), sv-anim elements</sv-slide>
 * </sv-slideshow>
 *   look and feel is CSS only:  ss-ratio-16-9  ss-h-300  ss-dur-800  ss-every-3000 (also switches autoplay on)  ss-per-3  ss-gap-16
 *   ss-radius-16  ss-arrows-hover  ss-dots-top  ss-no-count  ss-no-bar  ss-center  ss-pad-24 ...
 *   attributes:  effect  autoplay  interval (ms, also switches autoplay on)  loop (default true)  start  pause-on-hover (default true)
 *                label  replay="false" (do not replay charts / animations when a slide is shown)
 *   slides can hold anything. Inside a slide:
 *     - charts are replayed (entry animation) each time the slide is shown      -> <sv-bar-chart> inside <sv-slide>
 *     - elements with sv-trigger="slide" (+ sv-anim="...") play when the slide is shown
 *   keyboard: Left / Right / Home / End, Space toggles autoplay.  Touch + mouse drag swipe.  Pauses on hover / focus / hidden tab / off screen.
 *   Respects prefers-reduced-motion (no autoplay) unless an ancestor has data-motion="always".
 *
 * JS   el.next()  el.prev()  el.goTo(i)  el.play()  el.pause()  el.toggle()  el.refresh()  el.index  el.count  el.slides  el.destroy()
 *      Savin.ui.slideshow.get(el)  .scan(root)  .mount(el)        Savin.ui.toast('Saved', {ms: 3000, cls: 'bg-emerald-600 text-white'})
 * EVENTS (bubble)  sv-slide-ready {count}   sv-slide-change {index, from, count, slide}   sv-slide-play   sv-slide-pause
 */
(function (w, d) {
  'use strict';
  var S = w.Savin = w.Savin || {};
  if (S.ui && S.ui.v) return;

  var CHARTS = '[sv-chart],sv-chart,sv-bar-chart,sv-hbar-chart,sv-line-chart,sv-area-chart,sv-scatter-chart,sv-pie-chart,sv-donut-chart,sv-sparkline,sv-gauge';

  /* ---- helpers ---- */
  function A(el, n) { return el.getAttribute(n); }
  function num(v, def) { var n = parseFloat(v); return isNaN(n) ? def : n; }
  function bool(v, def) { if (v == null) return def; v = String(v).toLowerCase(); return !(v === 'false' || v === 'off' || v === '0' || v === 'no'); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fire(el, name, detail) { el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail || {} })); }
  function reduced(el) { return w.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && !(el.closest && el.closest('[data-motion="always"]')); }
  function msOf(v) { v = String(v == null ? '' : v).trim(); var n = parseFloat(v); if (isNaN(n)) return 0; return /[^m]s$/.test(v) ? n * 1000 : n; }
  function mk(tag, cls, attrs) {
    var e = d.createElement(tag), k;
    if (cls) e.className = cls;
    for (k in (attrs || {})) e.setAttribute(k, attrs[k]);
    return e;
  }
  function slidesOf(c) { return Array.prototype.filter.call(c.track.children, function (n) { return n.localName === 'sv-slide'; }); }

  /* ================================================================== slideshow */
  function mount(el) {
    if (el._ss) return el._ss;
    var c = el._ss = { el: el, idx: 0, pages: 0, per: 1, gap: 0, step: 0, slides: [], timer: 0, remain: 0, t0: 0, why: {}, auto: false, ready: false, drag: null, noClick: false, shown: -1 };
    c.ac = w.AbortController ? new AbortController() : null;
    var opt = c.ac ? { signal: c.ac.signal } : false, optP = c.ac ? { signal: c.ac.signal, passive: true } : { passive: true };

    el.setAttribute('role', 'region');
    el.setAttribute('aria-roledescription', 'carousel');
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', A(el, 'label') || 'Slideshow');
    if (!el.hasAttribute('tabindex')) el.tabIndex = 0;

    ensureTrack(c);
    c.track.style.touchAction = 'pan-y';
    c.prev = mk('button', 'ss-nav ss-prev', { type: 'button', 'aria-label': 'Previous slide' }); c.prev.textContent = '\u2039';
    c.next = mk('button', 'ss-nav ss-next', { type: 'button', 'aria-label': 'Next slide' }); c.next.textContent = '\u203A';
    c.dots = mk('div', 'ss-dots');
    c.count = mk('div', 'ss-count', { 'aria-hidden': 'true' });
    el.appendChild(c.prev); el.appendChild(c.next); el.appendChild(c.dots); el.appendChild(c.count);
    c.prev.addEventListener('click', function () { api.prev.call(el, true); }, opt);
    c.next.addEventListener('click', function () { api.next.call(el, true); }, opt);
    c.dots.addEventListener('click', function (e) { var b = e.target.closest('.ss-dot'); if (b) api.goTo.call(el, +b.getAttribute('data-i'), true); }, opt);

    /* pause reasons */
    el.addEventListener('mouseenter', function () { if (bool(A(el, 'pause-on-hover'), true)) why(c, 'hover', true); }, opt);
    el.addEventListener('mouseleave', function () { why(c, 'hover', false); }, opt);
    el.addEventListener('focusin', function (e) { if (e.target.matches && e.target.matches(':focus-visible')) why(c, 'focus', true); }, opt);
    el.addEventListener('focusout', function () { why(c, 'focus', false); }, opt);
    d.addEventListener('visibilitychange', function () { why(c, 'page', d.hidden); }, opt);
    if ('IntersectionObserver' in w) { c.io = new IntersectionObserver(function (es) { why(c, 'off', !es[es.length - 1].isIntersecting); }, { threshold: 0.05 }); c.io.observe(el); }
    if ('ResizeObserver' in w) { c.ro = new ResizeObserver(function () { if (c.ready) { measure(c); place(c); } }); c.ro.observe(el); }

    /* keyboard */
    el.addEventListener('keydown', function (e) {
      if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
      var k = e.key;
      if (k === 'ArrowRight') { api.next.call(el, true); e.preventDefault(); }
      else if (k === 'ArrowLeft') { api.prev.call(el, true); e.preventDefault(); }
      else if (k === 'Home') { api.goTo.call(el, 0, true); e.preventDefault(); }
      else if (k === 'End') { api.goTo.call(el, c.pages - 1, true); e.preventDefault(); }
      else if (k === ' ' && e.target === el) { api.toggle.call(el); e.preventDefault(); }
    }, opt);

    /* pointer drag / swipe */
    c.track.addEventListener('pointerdown', function (e) {
      if ((e.pointerType === 'mouse' && e.button !== 0) || c.pages < 2) return;
      if (e.target.closest && e.target.closest('a,button,input,select,textarea,[data-no-drag]')) return;
      c.drag = { x: e.clientX, y: e.clientY, dx: 0, lock: null, id: e.pointerId, cap: false };
    }, opt);
    w.addEventListener('pointermove', function (e) {
      var g = c.drag; if (!g || e.pointerId !== g.id) return;
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.lock && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) g.lock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (g.lock === 'y') { c.drag = null; return; }
      if (g.lock !== 'x') return;
      g.dx = dx;
      if (!g.cap) { g.cap = true; try { c.track.setPointerCapture(g.id); } catch (er) { /* ignore */ } if (c.isSlide) c.track.classList.add('is-drag'); why(c, 'drag', true); }
      if (c.isSlide) {
        var base = -c.idx * c.step, edge = (!c.loop && ((c.idx === 0 && dx > 0) || (c.idx >= c.pages - 1 && dx < 0)));
        c.track.style.transform = 'translate3d(' + (base + (edge ? dx / 3 : dx)) + 'px,0,0)';
      }
    }, optP);
    function endDrag(e) {
      var g = c.drag; if (!g || (e && e.pointerId !== g.id)) return;
      c.drag = null;
      if (g.lock !== 'x') return;
      c.track.classList.remove('is-drag'); why(c, 'drag', false);
      c.noClick = true; setTimeout(function () { c.noClick = false; }, 60);
      var thr = Math.max(40, (c.step || el.clientWidth) * 0.15);
      if (g.dx < -thr) api.next.call(el, true); else if (g.dx > thr) api.prev.call(el, true); else place(c);
    }
    w.addEventListener('pointerup', endDrag, opt);
    w.addEventListener('pointercancel', endDrag, opt);
    el.addEventListener('click', function (e) { if (c.noClick) { e.preventDefault(); e.stopPropagation(); } }, c.ac ? { signal: c.ac.signal, capture: true } : true);
    el.addEventListener('dragstart', function (e) { if (e.target.closest && e.target.closest('sv-slide')) e.preventDefault(); }, opt);

    /* slides added / removed later */
    c.mo = new MutationObserver(function () { clearTimeout(c.rb); c.rb = setTimeout(function () { rebuild(c, true); }, 0); });
    c.mo.observe(el, { childList: true });
    c.mo.observe(c.track, { childList: true });

    rebuild(c, false);
    return c;
  }

  function ensureTrack(c) {
    var el = c.el, tr = null, i;
    for (i = 0; i < el.children.length; i++) if (el.children[i].classList.contains('ss-track')) { tr = el.children[i]; break; }
    if (!tr) { tr = mk('div', 'ss-track'); el.insertBefore(tr, el.firstChild); }
    Array.prototype.slice.call(el.children).forEach(function (n) { if (n.localName === 'sv-slide') tr.appendChild(n); });
    c.track = tr;
  }

  function settings(c) {
    var el = c.el, cs = getComputedStyle(el);
    c.effect = A(el, 'effect') || 'slide';
    c.isSlide = c.effect === 'slide';
    c.loop = bool(A(el, 'loop'), true);
    c.per = clamp(Math.round(num(cs.getPropertyValue('--ss-per'), 1)), 1, 8);
    c.gap = parseFloat(cs.getPropertyValue('--ss-gap')) || 0;
    var want = el.hasAttribute('autoplay') ? bool(A(el, 'autoplay'), true) : (el.hasAttribute('interval') || /(^|\s)ss-every-\d+/.test(el.className));
    c.auto = want && !reduced(el);
    if (el.hasAttribute('interval')) el.style.setProperty('--ss-interval', num(A(el, 'interval'), 4000) + 'ms');
  }

  function measure(c) {
    var n = c.slides.length;
    c.per = clamp(Math.round(num(getComputedStyle(c.el).getPropertyValue('--ss-per'), 1)), 1, 8);
    c.pages = n ? (c.isSlide ? Math.max(1, n - c.per + 1) : n) : 0;
    c.step = n ? c.slides[0].offsetWidth + c.gap : 0;
    if (c.idx > c.pages - 1) c.idx = Math.max(0, c.pages - 1);
  }

  function rebuild(c, keep) {
    var el = c.el;
    ensureTrack(c);
    settings(c);
    c.slides = slidesOf(c);
    c.slides.forEach(function (s, i) {
      s.setAttribute('role', 'group'); s.setAttribute('aria-roledescription', 'slide');
      s.setAttribute('aria-label', (i + 1) + ' of ' + c.slides.length);
    });
    measure(c);
    if (!keep) c.idx = clamp(Math.round(num(A(el, 'start'), 0)), 0, Math.max(0, c.pages - 1));
    if (c.slides.length) el.removeAttribute('data-empty'); else el.setAttribute('data-empty', '');
    c.dots.innerHTML = '';
    c.dotEls = [];
    for (var i = 0; i < c.pages && c.pages > 1; i++) {
      var b = mk('button', 'ss-dot', { type: 'button', 'data-i': i, 'aria-label': 'Go to slide ' + (i + 1) });
      c.dots.appendChild(b); c.dotEls.push(b);
    }
    c.dots.style.display = c.pages > 1 ? '' : 'none';
    c.prev.style.display = c.next.style.display = c.pages > 1 ? '' : 'none';
    c.count.style.display = c.pages > 1 ? '' : 'none';
    if (c.auto && !c.bar) { c.bar = mk('div', 'ss-bar', { 'aria-hidden': 'true' }); c.bar.appendChild(d.createElement('i')); el.appendChild(c.bar); }
    if (!c.auto && c.bar) { c.bar.parentNode.removeChild(c.bar); c.bar = null; }
    el.setAttribute('aria-live', c.auto && !paused(c) ? 'off' : 'polite');
    show(c, c.idx, { init: !c.ready, force: true });
    if (!c.ready) { c.ready = true; fire(el, 'sv-slide-ready', { count: c.pages }); }
  }

  function place(c) {
    if (c.isSlide && !(c.drag && c.drag.cap)) c.track.style.transform = 'translate3d(' + (-c.idx * c.step) + 'px,0,0)';
    else if (!c.isSlide) c.track.style.transform = '';
  }

  function show(c, i, o) {
    o = o || {};
    var n = c.pages, from = c.idx, el = c.el, sl = c.slides, per = c.isSlide ? c.per : 1, k;
    if (!n) { clearTimeout(c.timer); el.removeAttribute('data-playing'); c.count.textContent = ''; return; }
    if (i < 0) i = c.loop ? n - 1 : 0; else if (i >= n) i = c.loop ? 0 : n - 1;
    if (i === c.idx && c.shown === i && !o.force) return;
    c.idx = i;
    for (k = 0; k < sl.length; k++) {
      var on = k >= i && k < i + per;
      if (on) sl[k].setAttribute('active', ''); else sl[k].removeAttribute('active');
      sl[k].setAttribute('aria-hidden', on ? 'false' : 'true');
      if (on) sl[k].removeAttribute('inert'); else sl[k].setAttribute('inert', '');
    }
    place(c);
    for (k = 0; k < c.dotEls.length; k++) { if (k === i) c.dotEls[k].setAttribute('aria-current', 'true'); else c.dotEls[k].removeAttribute('aria-current'); }
    c.count.textContent = (i + 1) + ' / ' + n;
    c.prev.disabled = !c.loop && i === 0;
    c.next.disabled = !c.loop && i >= n - 1;
    var changed = c.shown !== i;
    c.shown = i;
    if (changed && bool(A(el, 'replay'), true)) activate(c, i, per);
    if (!o.init && changed) fire(el, 'sv-slide-change', { index: i, from: from, count: n, slide: sl[i], user: !!o.user });
    restart(c);
  }

  /* things inside a slide that should (re)play when it comes into view */
  function activate(c, i, per) {
    for (var k = i; k < i + per && k < c.slides.length; k++) {
      var s = c.slides[k];
      if (S.anim) Array.prototype.forEach.call(s.querySelectorAll('[sv-anim][sv-trigger*="slide"],sv-animate[trigger*="slide"]'), function (e) { S.anim.replay(e); });
      Array.prototype.forEach.call(s.querySelectorAll(CHARTS), function (e) { if (typeof e.replay === 'function' && e._g) e.replay(); });
    }
  }

  /* ---- autoplay ---- */
  function interval(c) {
    var v = msOf(getComputedStyle(c.el).getPropertyValue('--ss-interval'));
    return v > 0 ? v : 4000;
  }
  function restart(c) {
    var el = c.el;
    clearTimeout(c.timer);
    c.remain = 0;
    if (!c.auto || c.pages < 2) { el.removeAttribute('data-playing'); el.removeAttribute('data-paused'); return; }
    el.removeAttribute('data-playing'); void el.offsetWidth; el.setAttribute('data-playing', '');
    arm(c);
  }
  function arm(c) {
    clearTimeout(c.timer);
    if (!c.auto || c.pages < 2) return;
    if (paused(c)) { c.el.setAttribute('data-paused', ''); return; }
    c.el.removeAttribute('data-paused');
    if (!c.remain) c.remain = interval(c);
    c.t0 = Date.now();
    c.timer = setTimeout(function () {
      c.remain = 0;
      if (!c.loop && c.idx >= c.pages - 1) { c.el.removeAttribute('data-playing'); return; }
      show(c, c.idx + 1, { auto: true });
    }, c.remain);
  }
  function paused(c) { var k; for (k in c.why) if (c.why[k]) return true; return false; }
  function why(c, key, on) {
    var was = paused(c);
    on = !!on;
    if (!!c.why[key] === on) return;
    c.why[key] = on;
    var now = paused(c);
    if (was === now) return;
    if (now) {
      if (c.timer) { clearTimeout(c.timer); c.remain = Math.max(0, c.remain - (Date.now() - c.t0)); }
      if (c.auto) c.el.setAttribute('data-paused', '');
      fire(c.el, 'sv-slide-pause', { reason: key });
    } else { arm(c); fire(c.el, 'sv-slide-play', {}); }
  }

  /* ---- element API ---- */
  var api = {
    next: function (user) { var c = mount(this); show(c, c.idx + 1, { user: user === true }); return this; },
    prev: function (user) { var c = mount(this); show(c, c.idx - 1, { user: user === true }); return this; },
    goTo: function (i, user) { var c = mount(this); show(c, clamp(Math.round(+i || 0), 0, Math.max(0, c.pages - 1)), { user: user === true }); return this; },
    play: function () {
      var c = mount(this);
      c.why.user = false;
      if (!c.auto) { c.auto = true; this.setAttribute('autoplay', ''); rebuild(c, true); } else restart(c);
      fire(this, 'sv-slide-play', {});
      return this;
    },
    pause: function () { var c = mount(this); why(c, 'user', true); return this; },
    toggle: function () { var c = mount(this); if (c.why.user || !c.auto) return api.play.call(this); return api.pause.call(this); },
    refresh: function () { rebuild(mount(this), true); return this; },
    destroy: function () {
      var c = this._ss; if (!c) return this;
      clearTimeout(c.timer); clearTimeout(c.rb);
      if (c.ac) c.ac.abort();
      if (c.io) c.io.disconnect(); if (c.ro) c.ro.disconnect(); if (c.mo) c.mo.disconnect();
      [c.prev, c.next, c.dots, c.count, c.bar].forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
      this.removeAttribute('data-playing'); this.removeAttribute('data-paused');
      this._ss = null; return this;
    }
  };
  var props = {
    index: { get: function () { return this._ss ? this._ss.idx : 0; }, set: function (v) { api.goTo.call(this, v); } },
    count: { get: function () { return this._ss ? this._ss.pages : 0; } },
    slides: { get: function () { return this._ss ? this._ss.slides.slice() : []; } },
    playing: { get: function () { var c = this._ss; return !!(c && c.auto && !paused(c)); } }
  };

  var defined = false;
  function define() {
    if (!w.customElements || !w.HTMLElement) return false;
    if (customElements.get('sv-slideshow')) return true;
    var Cls = class extends HTMLElement {
      static get observedAttributes() { return ['effect', 'autoplay', 'interval', 'loop']; }
      connectedCallback() { mount(this); }
      disconnectedCallback() { var e = this; Promise.resolve().then(function () { if (!e.isConnected) api.destroy.call(e); }); }
      attributeChangedCallback(n, o, v) { if (o !== v && this._ss && this._ss.ready) rebuild(this._ss, true); }
    };
    Object.keys(api).forEach(function (k) { Cls.prototype[k] = api[k]; });
    Object.keys(props).forEach(function (k) { Object.defineProperty(Cls.prototype, k, props[k]); });
    customElements.define('sv-slideshow', Cls);
    defined = true;
    return true;
  }
  function scan(root) {
    root = root || d;
    var list = root.querySelectorAll ? root.querySelectorAll('sv-slideshow') : [], i;
    for (i = 0; i < list.length; i++) { if (!defined) { Object.keys(api).forEach(function (k) { list[i][k] = list[i][k] || api[k]; }); } mount(list[i]); }
  }

  /* ================================================================== toast */
  var toasts = [];
  function toast(msg, o) {
    o = o || {};
    var t = mk('div', 'toast ' + (o.cls || ''), { role: o.role || 'status', 'aria-live': 'polite' });
    t.textContent = msg == null ? '' : String(msg);
    if (S.anim && !reduced(t)) t.classList.add('anim-fade-in-up');
    d.body.appendChild(t);
    toasts.push(t);
    function layout() { var y = 16; for (var i = toasts.length - 1; i >= 0; i--) { toasts[i].style.bottom = y + 'px'; y += toasts[i].offsetHeight + 8; } }
    function close() {
      var k = toasts.indexOf(t); if (k < 0) return;
      toasts.splice(k, 1); if (t.parentNode) t.parentNode.removeChild(t); layout();
      fire(d, 'sv-toast-close', { text: t.textContent });
    }
    layout();
    t.addEventListener('click', close);
    var ms = o.ms == null ? 3000 : o.ms;
    if (ms > 0) setTimeout(close, ms);
    t.close = close;
    return t;
  }

  /* ================================================================== website components (v1.1)
     All of these are delegated from document, so they work for markup that is added later (sv-include, innerHTML, templates).
       sv-toggle="#menu"        button toggles .is-open on #menu (navbar menu, .offcanvas drawer, any panel) + aria-expanded
       <div sv-tabs>            .tab links (href="#id" or sv-tab="id") + panels (sv-panel / .tab-panel with that id); arrows/Home/End; sv-hash keeps #id in the URL
       sv-open="#id" / sv-close  open / close a <dialog class="modal"> (or a .modal-backdrop); Esc, backdrop click, focus return, scroll lock
       .dropdown                click / tap / keyboard menu (sv-hover on the .dropdown also opens on desktop hover)
       sv-theme-toggle[="auto"]  light / dark switch (remembered in localStorage "sv-theme"); Savin.ui.theme.set('dark'|'light'|'auto')
       sv-copy="#sel | text"     copy to clipboard (sv-copied="Copied!" swaps the label for a moment)
       sv-top                    back-to-top button, shown after sv-top="400" px;  <html data-scrolled> is set after 8 px;  sv-scroll-progress sets --sv-scroll (0..1)
       sv-spy                    nav list: the link of the section being read gets .active + aria-current
       sv-dismiss                closes its .alert / [sv-dismissible] / .toast (sv-remember="key" keeps it closed)
       sv-zoom                   image lightbox (sv-zoom="big.jpg", sv-caption, group = closest [sv-gallery])
       sv-include="part.html"    load an HTML partial (same origin; needs a server, not file://); sv-replace swaps the host for the partial
       sv-current                links inside get .active + aria-current="page" when they point at this page
       form[sv-validate]         inline validation messages (data-msg="..." overrides the browser text), focuses the first bad field
       .accordion[sv-exclusive]  only one <details> open at a time */
  var root = d.documentElement;
  root.classList.add('sv-ui');
  function qs(sel, from) { try { return (from || d).querySelector(sel); } catch (e) { return null; } }
  function qsa(sel, from) { try { return Array.prototype.slice.call((from || d).querySelectorAll(sel)); } catch (e) { return []; } }
  function store(k, v) { try { if (v === undefined) return w.localStorage.getItem(k); if (v === null) w.localStorage.removeItem(k); else w.localStorage.setItem(k, v); } catch (e) { /* private mode */ } return null; }
  function FOCUSABLE() { return 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'; }
  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }

  /* ---- sv-toggle (navbar menu, drawer) ---- */
  function backdropFor(el, on) {
    if (on && !el._bd) {
      el._bd = mk('div', 'offcanvas-backdrop'); d.body.appendChild(el._bd);
      el._bd.addEventListener('click', function () { setOpen(el, false); });
    }
    if (el._bd) { el._bd.classList.toggle('is-open', on); if (!on) { var bd = el._bd; el._bd = null; setTimeout(function () { if (bd.parentNode) bd.parentNode.removeChild(bd); }, 250); } }
    root.classList.toggle('sv-lock', on || qsa('.offcanvas.is-open').length > 0 || qsa('dialog[open],.modal-backdrop.is-open').length > 0);
  }
  function setOpen(el, on, trigger) {
    var cls = (trigger && trigger.getAttribute('sv-toggle-class')) || 'is-open';
    if (on == null) on = !el.classList.contains(cls);
    el.classList.toggle(cls, on);
    qsa('[sv-toggle]').forEach(function (b) { if (qs(b.getAttribute('sv-toggle')) === el) b.setAttribute('aria-expanded', on ? 'true' : 'false'); });
    if (el.classList.contains('offcanvas')) backdropFor(el, on);
    fire(el, on ? 'sv-open' : 'sv-close', {});
    return on;
  }

  /* ---- dropdown ---- */
  function setDrop(dd, on) {
    dd.classList.toggle('is-open', on);
    var t = dd.firstElementChild; if (t && t.setAttribute) t.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) { var it = qs('.dropdown-item', dd); if (it && dd._byKey) { it.focus(); dd._byKey = false; } }
    fire(dd, on ? 'sv-open' : 'sv-close', {});
  }

  /* ---- tabs ---- */
  function tabId(t) { return t.getAttribute('sv-tab') || String(t.getAttribute('href') || '').replace(/^#/, ''); }
  function tabsIn(rt) { return qsa('.tab,[sv-tab]', rt).filter(function (t) { return t.closest('[sv-tabs]') === rt; }); }
  function panelOf(rt, id) { return id ? qsa('[sv-panel],.tab-panel', rt).filter(function (p) { return p.id === id && p.closest('[sv-tabs]') === rt; })[0] : null; }
  function selectTab(rt, tab, user) {
    var id = tabId(tab);
    tabsIn(rt).forEach(function (t) {
      var on = t === tab, p = panelOf(rt, tabId(t));
      t.classList.toggle('active', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
      if (p) { p.hidden = !on; p.classList.toggle('is-active', on); }
    });
    var pn = panelOf(rt, id);
    if (pn) qsa(CHARTS, pn).forEach(function (c) { if (typeof c.replay === 'function' && c._g) { try { c.replay(); } catch (e) { /* ignore */ } } });
    if (user && rt.hasAttribute('sv-hash') && id && w.history && history.replaceState) history.replaceState(null, '', '#' + id);
    fire(rt, 'sv-tab-change', { id: id, tab: tab, panel: pn });
  }
  function initTabs(rt) {
    if (rt._svTabs) return; rt._svTabs = true;
    var tabs = tabsIn(rt), n = 0, hash = (w.location.hash || '').replace(/^#/, ''), start = null;
    if (!tabs.length) return;
    var list = tabs[0].parentNode; if (list && !list.getAttribute('role')) list.setAttribute('role', 'tablist');
    tabs.forEach(function (t) {
      var id = tabId(t), p = panelOf(rt, id);
      t.setAttribute('role', 'tab'); if (t.localName === 'a' && !t.getAttribute('href')) t.setAttribute('href', '#' + id);
      if (!t.id) t.id = 'sv-tab-' + (++tabUid);
      if (p) { p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', t.id); t.setAttribute('aria-controls', id); }
      if (hash && id === hash && rt.hasAttribute('sv-hash')) start = t;
      if (!start && t.classList.contains('active')) start = t;
      n++;
    });
    selectTab(rt, start || tabs[0], false);
  }
  var tabUid = 0;

  /* ---- modal ---- */
  function openModal(m, opener) {
    if (!m) return;
    m._opener = opener || d.activeElement;
    if (m.localName === 'dialog') { if (!m.open) { if (m.showModal) m.showModal(); else m.setAttribute('open', ''); } }
    else {
      m.classList.add('is-open'); m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.removeAttribute('aria-hidden');
      var f = qs('[autofocus]', m) || qs(FOCUSABLE(), m); if (f) f.focus();
    }
    root.classList.add('sv-lock');
    fire(m, 'sv-modal-open', {});
  }
  function closeModal(m) {
    if (!m) return;
    if (m.localName === 'dialog') { if (m.open) { if (m.close) m.close(); else m.removeAttribute('open'); } }
    else { m.classList.remove('is-open'); m.setAttribute('aria-hidden', 'true'); afterClose(m); }
  }
  function afterClose(m) {
    if (!qsa('dialog[open],.modal-backdrop.is-open').length && !qsa('.offcanvas.is-open').length) root.classList.remove('sv-lock');
    if (m._opener && m._opener.focus && m._opener.isConnected) { try { m._opener.focus(); } catch (e) { /* ignore */ } }
    fire(m, 'sv-modal-close', {});
  }
  d.addEventListener('close', function (e) { if (e.target && e.target.localName === 'dialog') afterClose(e.target); }, true);

  /* ---- theme ---- */
  var THEME_KEY = 'sv-theme';
  function isDark(t) { return t === 'dark' || (t === 'auto' && w.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function themeGet() { return root.getAttribute('data-theme') || (root.classList.contains('theme-dark') ? 'dark' : 'light'); }
  function themeButtons() {
    var t = themeGet(), dk = isDark(t);
    qsa('[sv-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-pressed', dk ? 'true' : 'false'); b.setAttribute('data-theme-state', t);
      if (!b.hasAttribute('aria-label') && !b.textContent.trim()) b.setAttribute('aria-label', 'Toggle dark mode');
    });
  }
  function themeSet(t, save) {
    if (t !== 'dark' && t !== 'light' && t !== 'auto') t = 'light';
    root.setAttribute('data-theme', t); root.classList.remove('theme-dark');
    if (save !== false) store(THEME_KEY, t);
    themeButtons();
    fire(root, 'sv-theme-change', { theme: t, dark: isDark(t) });
    return t;
  }
  function themeToggle(mode) {
    var t = themeGet();
    if (mode === 'auto') return themeSet(t === 'light' ? 'dark' : (t === 'dark' ? 'auto' : 'light'));
    return themeSet(isDark(t) ? 'light' : 'dark');
  }
  (function () { var saved = store(THEME_KEY); if (saved === 'dark' || saved === 'light' || saved === 'auto') root.setAttribute('data-theme', saved); })();

  /* ---- copy ---- */
  function copyLegacy(text) {
    return new Promise(function (res, rej) {
      var ta = mk('textarea'), prev = d.activeElement;
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      d.body.appendChild(ta); ta.select();
      try { if (d.execCommand('copy')) res(); else rej(new Error('copy failed')); } catch (e) { rej(e); }
      d.body.removeChild(ta);
      if (prev && prev.focus) { try { prev.focus(); } catch (e2) { /* ignore */ } }
    });
  }
  function copyText(text) {   /* Clipboard API first; falls back to execCommand when it is missing, blocked (iframe, no focus) or rejected */
    if (w.navigator && navigator.clipboard && w.isSecureContext) return navigator.clipboard.writeText(text).catch(function () { return copyLegacy(text); });
    return copyLegacy(text);
  }

  /* ---- scroll state: data-scrolled, back-to-top, progress, spy ---- */
  var scrollQueued = false;
  function onScroll() {
    if (scrollQueued) return; scrollQueued = true;
    requestAnimationFrame(function () {
      scrollQueued = false;
      var y = w.pageYOffset || root.scrollTop || 0, max = Math.max(1, root.scrollHeight - w.innerHeight);
      if ((y > 8) !== root.hasAttribute('data-scrolled')) { if (y > 8) root.setAttribute('data-scrolled', ''); else root.removeAttribute('data-scrolled'); }
      qsa('[sv-top]').forEach(function (b) { var on = y > num(b.getAttribute('sv-top'), 400); b.classList.toggle('is-visible', on); });
      if (qs('[sv-scroll-progress]')) root.style.setProperty('--sv-scroll', Math.min(1, y / max).toFixed(4));
      qsa('[sv-spy]').forEach(function (sp) {
        var off = num(sp.getAttribute('sv-offset'), 96), cur = null, links = qsa('a[href^="#"]', sp);
        links.forEach(function (a) { var id = decodeURIComponent(a.getAttribute('href').slice(1)), t = id && d.getElementById(id); if (t && t.getBoundingClientRect().top <= off + 1) cur = a; });
        if (y + w.innerHeight >= root.scrollHeight - 2 && links.length) { var lk = links[links.length - 1]; if (d.getElementById(decodeURIComponent(lk.getAttribute('href').slice(1)))) cur = lk; }
        links.forEach(function (a) { var on = a === cur; if (a.classList.contains('active') !== on) a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
      });
    });
  }
  w.addEventListener('scroll', onScroll, { passive: true });
  w.addEventListener('resize', onScroll, { passive: true });

  /* ---- lightbox ---- */
  var lb = null;
  function lightbox() {
    if (lb) return lb;
    lb = mk('dialog', 'sv-lightbox', { 'aria-label': 'Image viewer' });
    lb.innerHTML = '<button type="button" class="lb-btn lb-close" aria-label="Close">\u00d7</button><button type="button" class="lb-btn lb-prev" aria-label="Previous image">\u2039</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="lb-btn lb-next" aria-label="Next image">\u203A</button>';
    d.body.appendChild(lb);
    lb.addEventListener('click', function (e) {
      if (e.target.closest('.lb-close') || e.target === lb) lb.close();
      else if (e.target.closest('.lb-prev')) lbStep(-1); else if (e.target.closest('.lb-next')) lbStep(1);
    });
    lb.addEventListener('keydown', function (e) { if (e.key === 'ArrowLeft') lbStep(-1); else if (e.key === 'ArrowRight') lbStep(1); });
    return lb;
  }
  function lbShow(i) {
    var it = lb._list[i], src = it.getAttribute('sv-zoom') || it.getAttribute('href') || it.currentSrc || it.src, im = qs('img', lb), cap = it.getAttribute('sv-caption') || it.getAttribute('alt') || (qs('img', it) && qs('img', it).alt) || '';
    lb._i = i; im.src = src; im.alt = cap; qs('figcaption', lb).textContent = cap;
    qs('.lb-prev', lb).hidden = qs('.lb-next', lb).hidden = lb._list.length < 2;
  }
  function lbStep(n) { var L = lb._list.length; lbShow((lb._i + n + L) % L); }
  function openLightbox(el) {
    var host = el.closest('[sv-gallery]') || d, list = qsa('[sv-zoom]', host);
    lightbox(); lb._list = list; lb._opener = el;
    if (!lb.open) lb.showModal ? lb.showModal() : lb.setAttribute('open', '');
    lbShow(Math.max(0, list.indexOf(el)));
    root.classList.add('sv-lock');
    lb.addEventListener('close', function once() { lb.removeEventListener('close', once); if (el.focus) el.focus(); }, { once: true });
  }

  /* ---- include ---- */
  function normPath(p) { return String(p).replace(/index\.html?$/i, '').replace(/\/+$/, '') || '/'; }
  function markCurrent(from) {
    var here = normPath(w.location.pathname);
    qsa('[sv-current] a[href], a[sv-current]', from).forEach(function (a) {
      var raw = a.getAttribute('href'), u;
      if (!raw || raw.charAt(0) === '#') return;   /* in-page anchors are never "the current page" */
      try { u = new URL(raw, w.location.href); } catch (e) { return; }
      var on = u.origin === w.location.origin && normPath(u.pathname) === here && !u.hash;
      a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page'); else if (a.getAttribute('aria-current') === 'page') a.removeAttribute('aria-current');
    });
  }
  function includeOne(el) {
    var url = el.getAttribute('sv-include'), u;
    if (!url || el._svInc) return Promise.resolve();
    el._svInc = true;
    try { u = new URL(url, w.location.href); } catch (e) { return Promise.resolve(); }
    if (u.origin !== w.location.origin && w.location.protocol !== 'file:') { if (w.console) console.warn('[component.savin] sv-include is same-origin only:', url); return Promise.resolve(); }
    el.setAttribute('aria-busy', 'true');
    return fetch(u.href, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(function (html) {
      var t = d.createElement('template'), kids, host = el.parentNode;
      t.innerHTML = html;
      Array.prototype.forEach.call(t.content.querySelectorAll('script'), function (s) { s.parentNode.removeChild(s); });   /* partials are markup only */
      kids = Array.prototype.slice.call(t.content.childNodes);
      if (el.hasAttribute('sv-replace')) { host.replaceChild(t.content, el); kids.forEach(function (k) { if (k.nodeType === 1) scanUi(k); }); markCurrent(host); fire(host, 'sv-include-load', { url: url }); }
      else { el.innerHTML = ''; el.appendChild(t.content); el.removeAttribute('aria-busy'); scanUi(el); markCurrent(el); fire(el, 'sv-include-load', { url: url }); }
    }).catch(function (err) {
      el.removeAttribute('aria-busy'); el.setAttribute('data-error', err.message);
      if (el.hasAttribute('sv-include-error')) el.textContent = el.getAttribute('sv-include-error');
      fire(el, 'sv-include-error', { url: url, error: err });
    });
  }

  /* ---- form validation ---- */
  function fieldState(c) {
    var old = c.parentNode && c.parentNode.querySelector('[data-sv-err="' + (c.id || c.name || '') + '"]');
    if (old) old.parentNode.removeChild(old);
    c.removeAttribute('aria-invalid'); c.classList.remove('input-error');
    if (c.checkValidity()) return true;
    var t = mk('div', 'error-text', { 'data-sv-err': c.id || c.name || '', role: 'alert' });
    t.textContent = c.getAttribute('data-msg') || c.validationMessage;
    c.setAttribute('aria-invalid', 'true'); c.classList.add('input-error');
    if (c.parentNode) c.parentNode.insertBefore(t, c.nextSibling);
    return false;
  }
  function validateForm(f) {
    var ok = true, first = null;
    qsa('input,select,textarea', f).forEach(function (c) { if (!c.willValidate) return; c._svTouched = true; if (!fieldState(c)) { ok = false; first = first || c; } });
    if (first) first.focus();
    fire(f, ok ? 'sv-validate-pass' : 'sv-validate-fail', {});
    return ok;
  }

  /* ---- one click handler for everything ---- */
  d.addEventListener('click', function (e) {
    var T = e.target, t, el, k;
    if (!T.closest) return;
    if ((t = T.closest('[sv-toggle]'))) {
      el = t.getAttribute('sv-toggle') ? qs(t.getAttribute('sv-toggle')) : t.nextElementSibling;
      if (el) { if (t.localName === 'a') e.preventDefault(); setOpen(el, null, t); }
      return;
    }
    if ((el = T.closest('.navbar-menu.is-open,.offcanvas.is-open')) && T.closest('a[href]') && !T.closest('[sv-toggle],.dropdown > :first-child')) setOpen(el, false);
    /* dropdown */
    var dd = T.closest('.dropdown');
    qsa('.dropdown.is-open').forEach(function (o) { if (o !== dd) setDrop(o, false); });
    if (dd) {
      if (T.closest('.dropdown-item')) setDrop(dd, false);
      else if (!T.closest('.dropdown-menu') && T.closest('.dropdown > :first-child')) { if (T.closest('a[href="#"]')) e.preventDefault(); setDrop(dd, !dd.classList.contains('is-open')); }
    }
    /* tabs */
    if ((t = T.closest('.tab,[sv-tab]')) && (el = t.closest('[sv-tabs]')) && tabsIn(el).indexOf(t) >= 0) { e.preventDefault(); selectTab(el, t, true); return; }
    /* modal */
    if ((t = T.closest('[sv-open]'))) { el = qs(t.getAttribute('sv-open')); if (el) { e.preventDefault(); openModal(el, t); } return; }
    if ((t = T.closest('[sv-close]'))) { el = (t.getAttribute('sv-close') && qs(t.getAttribute('sv-close'))) || t.closest('dialog,.modal-backdrop'); if (el) { e.preventDefault(); closeModal(el); } return; }
    if (T.matches && T.matches('.modal-backdrop.is-open')) { closeModal(T); return; }
    if (T.localName === 'dialog' && T.open && T.classList.contains('modal')) {
      var r = T.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeModal(T);
      return;
    }
    /* theme */
    if ((t = T.closest('[sv-theme-toggle]'))) { themeToggle(t.getAttribute('sv-theme-toggle')); return; }
    /* copy */
    if ((t = T.closest('[sv-copy]'))) {
      k = t.getAttribute('sv-copy');
      el = !k ? (t.parentNode && qs('pre,code', t.parentNode)) : (/^[#.\[]/.test(k) ? qs(k) : null);
      var text = el ? (('value' in el && el.localName !== 'pre' && el.localName !== 'code') ? el.value : el.textContent) : (k || t.getAttribute('data-copy') || '');
      copyText(String(text)).then(function () {
        t.classList.add('is-copied');
        var lab = t.getAttribute('sv-copied'), old = t.textContent;
        if (lab) t.textContent = lab;
        fire(t, 'sv-copy', { text: text });
        setTimeout(function () { t.classList.remove('is-copied'); if (lab) t.textContent = old; }, 1600);
      }, function () { fire(t, 'sv-copy-error', {}); });
      return;
    }
    /* back to top */
    if ((t = T.closest('[sv-top]'))) { e.preventDefault(); w.scrollTo({ top: 0, behavior: reduced(t) ? 'auto' : 'smooth' }); return; }
    /* dismiss */
    if ((t = T.closest('[sv-dismiss]'))) {
      el = (t.getAttribute('sv-dismiss') && qs(t.getAttribute('sv-dismiss'))) || t.closest('[sv-dismissible],.alert,.toast');
      if (el) {
        if (el.getAttribute('sv-remember')) store('sv-dismissed:' + el.getAttribute('sv-remember'), '1');
        if (reduced(el)) el.hidden = true; else { el.classList.add('is-leaving'); setTimeout(function () { el.hidden = true; el.classList.remove('is-leaving'); }, 220); }
        fire(el, 'sv-dismissed', {});
      }
      return;
    }
    /* lightbox */
    if ((t = T.closest('[sv-zoom]'))) { e.preventDefault(); openLightbox(t); }
  });

  d.addEventListener('keydown', function (e) {
    var k = e.key, T = e.target, el, tabs, i, dd, items, m;
    if (k === 'Escape') {
      if ((el = qsa('.modal-backdrop.is-open').pop())) { closeModal(el); return; }
      if ((el = qsa('.offcanvas.is-open').pop())) { setOpen(el, false); return; }
      if ((el = qsa('.navbar-menu.is-open').pop())) { setOpen(el, false); var tg = qs('[sv-toggle="#' + el.id + '"]'); if (tg) tg.focus(); return; }
      qsa('.dropdown.is-open').forEach(function (o) { setDrop(o, false); var f0 = o.firstElementChild; if (f0 && f0.focus && o.contains(T)) f0.focus(); });
      return;
    }
    if (k === 'Tab' && (m = T.closest && T.closest('.modal-backdrop.is-open'))) {   /* focus trap for the non-<dialog> modal */
      var f = qsa(FOCUSABLE(), m).filter(visible);
      if (!f.length) { e.preventDefault(); return; }
      if (e.shiftKey && T === f[0]) { f[f.length - 1].focus(); e.preventDefault(); } else if (!e.shiftKey && T === f[f.length - 1]) { f[0].focus(); e.preventDefault(); }
      return;
    }
    if (T.closest && (el = T.closest('[sv-tabs]')) && T.matches && T.matches('.tab,[sv-tab]') && /^(ArrowLeft|ArrowRight|Home|End)$/.test(k)) {
      tabs = tabsIn(el); i = tabs.indexOf(T);
      i = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[i].focus(); selectTab(el, tabs[i], true); e.preventDefault(); return;
    }
    if (T.closest && (dd = T.closest('.dropdown'))) {
      if (!dd.classList.contains('is-open') && (k === 'ArrowDown') && T === dd.firstElementChild) { dd._byKey = true; setDrop(dd, true); e.preventDefault(); return; }
      if (dd.classList.contains('is-open') && (k === 'ArrowDown' || k === 'ArrowUp')) {
        items = qsa('.dropdown-item', dd); i = items.indexOf(d.activeElement);
        i = k === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
        if (items[i]) items[i].focus(); e.preventDefault();
      }
    }
  });

  d.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.hasAttribute || !f.hasAttribute('sv-validate')) return;
    f.noValidate = true;
    if (!validateForm(f)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  d.addEventListener('focusout', function (e) { var c = e.target; if (c && c.form && c.form.hasAttribute('sv-validate') && c.willValidate && c.value !== '') { c._svTouched = true; fieldState(c); } }, true);
  d.addEventListener('input', function (e) { var c = e.target; if (c && c.form && c.form.hasAttribute('sv-validate') && c._svTouched && c.willValidate) fieldState(c); }, true);
  d.addEventListener('toggle', function (e) {
    var dt = e.target, acc = dt && dt.localName === 'details' && dt.open && dt.closest && dt.closest('.accordion[sv-exclusive]');
    if (acc) qsa('details[open]', acc).forEach(function (o) { if (o !== dt && o.closest('.accordion[sv-exclusive]') === acc) o.open = false; });
  }, true);

  /* ---- scan: things that need a one-time setup per element ---- */
  function scanUi(rt) {
    rt = rt || d;
    var chk = function (sel) { return rt.nodeType === 1 && rt.matches && rt.matches(sel) ? [rt].concat(qsa(sel, rt)) : qsa(sel, rt); };
    chk('[sv-tabs]').forEach(initTabs);
    chk('.tooltip:not([tabindex])').forEach(function (t) { t.tabIndex = 0; });
    chk('[sv-validate]').forEach(function (f) { f.noValidate = true; });
    chk('[sv-dismissible][sv-remember]').forEach(function (x) { if (store('sv-dismissed:' + x.getAttribute('sv-remember'))) x.hidden = true; });
    chk('[sv-toggle]').forEach(function (b) { var tg = b.getAttribute('sv-toggle') && qs(b.getAttribute('sv-toggle')); if (tg && !b.hasAttribute('aria-expanded')) { b.setAttribute('aria-expanded', tg.classList.contains('is-open') ? 'true' : 'false'); if (tg.id) b.setAttribute('aria-controls', tg.id); } });
    chk('[sv-include]').forEach(includeOne);
    markCurrent(rt);
    themeButtons();
    onScroll();
  }

  S.ui = {
    v: '1.1',
    slideshow: { mount: mount, scan: scan, get: function (el) { return el && el._ss ? el : null; } },
    toast: toast,
    scan: scanUi,
    theme: { get: themeGet, set: themeSet, toggle: themeToggle, isDark: function () { return isDark(themeGet()); } },
    modal: { open: function (sel) { var m = typeof sel === 'string' ? qs(sel) : sel; openModal(m); return m; }, close: function (sel) { var m = typeof sel === 'string' ? qs(sel) : sel; closeModal(m); return m; } },
    tabs: { select: function (rt, id) { rt = typeof rt === 'string' ? qs(rt) : rt; var t = tabsIn(rt).filter(function (x) { return tabId(x) === id; })[0]; if (t) selectTab(rt, t, false); return !!t; } },
    toggle: function (sel, on) { var el = typeof sel === 'string' ? qs(sel) : sel; return el ? setOpen(el, on) : false; },
    copy: copyText,
    include: { load: includeOne, scan: function (r) { qsa('[sv-include]', r).forEach(includeOne); } },
    lightbox: { open: openLightbox },
    validate: validateForm
  };

  define();
  function start() {
    scan(d);
    scanUi(d);
    new MutationObserver(function (list) {   /* markup added later (innerHTML, includes, templates) */
      list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { if (!w.customElements) scan(n); scanUi(n); } }); });
    }).observe(d.documentElement, { childList: true, subtree: true });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
