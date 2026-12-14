/*! component.savin.js v1.2
 * Interactive components for component.savin.css.
 * REQUIRED PAIR: component.savin.css + component.savin.js  (slideshow, toast and every sv-* behaviour below; the plain CSS components work without JS)
 *
 * v1.2 adds the attribute-driven Savin menu kit (<sv-menu type="M01"> and data-sm-* controls).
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
  var SavinMenu = w.SavinMenu = w.SavinMenu || {};
  SavinMenu.version = '1.0';
  SavinMenu.render = renderMenu;
  SavinMenu.html = function (type, options) {
    options = options || {};
    var config = {
      brand: options.brand || 'Savin',
      hide: options.hide || '',
      links: menuNormalizeLinks(options.links),
      items: options.items,
      lang: options.lang || 'si',
      sticky: options.sticky !== false
    };
    if (!MENU_WORDS[config.lang]) throw new TypeError('SavinMenu language must be si, ta, or en.');
    return menuMarkup(type, config);
  };
  SavinMenu.list = function () { return MENU_TYPES.map(function (_, i) { return 'M' + ('0' + (i + 1)).slice(-2); }); };
  SavinMenu.addWords = function (words) {
    if (!words || typeof words !== 'object' || Array.isArray(words)) throw new TypeError('SavinMenu.addWords expects an object of [si, ta, en] word arrays.');
    Object.keys(words).forEach(function (key) {
      if (!Array.isArray(words[key]) || words[key].length !== 3) throw new TypeError('SavinMenu word "' + key + '" must contain [si, ta, en].');
      MENU_WORD_OVERRIDES[key] = words[key].map(String);
    });
    MENU_INSTANCES = MENU_INSTANCES.filter(function (root) { return !!root.isConnected; });
    MENU_INSTANCES.forEach(function (root) { applyMenuLanguage(d.documentElement.lang.slice(0, 2) || 'si', root); });
  };
  SavinMenu.toggleModule = function (name, enabled) {
    if (typeof name !== 'string' || !name.trim()) throw new TypeError('SavinMenu.toggleModule needs a module name.');
    qsa('.sm-root').forEach(function (root) {
      var current = (root.getAttribute('data-hide-mods') || '').split(/[\s,]+/).filter(Boolean);
      var hide = enabled == null ? current.indexOf(name) < 0 : !enabled;
      current = hide ? (current.indexOf(name) >= 0 ? current : current.concat(name)) : current.filter(function (item) { return item !== name; });
      if (current.length) root.setAttribute('data-hide-mods', current.join(' ')); else root.removeAttribute('data-hide-mods');
    });
    return enabled == null ? true : !!enabled;
  };
  SavinMenu.setHiddenMods = function (mods) {
    if (!Array.isArray(mods)) throw new TypeError('SavinMenu.setHiddenMods expects an array of module names.');
    qsa('.sm-root').forEach(function (root) { if (mods.length) root.setAttribute('data-hide-mods', mods.join(' ')); else root.removeAttribute('data-hide-mods'); });
  };
  SavinMenu.setLang = function (lang) { return applyMenuLanguage(lang); };
  SavinMenu.setTheme = applyMenuTheme;
  SavinMenu.open = function (selector) {
    var el = typeof selector === 'string' ? qs(selector) : selector;
    var button = el && el.matches && (el.matches('[data-sm-toggle]') ? el : (el.id ? qs('[data-sm-toggle][aria-controls="' + el.id + '"]') : null));
    return button ? setMenuOpen(button, true) : false;
  };
  SavinMenu.close = function (selector) {
    var el = typeof selector === 'string' ? qs(selector) : selector;
    if (el && el.matches('.sm-root')) { closeMenu(el); return true; }
    if (el && el.closest('.sm-root')) { closeMenu(el.closest('.sm-root')); return true; }
    return false;
  };
  SavinMenu.relayout = function () { w.dispatchEvent(new Event('resize')); };
  function defineMenu() {
    if (!w.customElements || !w.HTMLElement || customElements.get('sv-menu')) return;
    customElements.define('sv-menu', class extends HTMLElement {
      static get observedAttributes() { return ['type', 'brand', 'hide', 'links', 'items', 'lang', 'sticky']; }
      connectedCallback() { mountMenu(this); }
      attributeChangedCallback(name, oldValue, newValue) {
        if (oldValue === newValue || !this.isConnected || this._smMenuMounting) return;
        if (this.hasAttribute('data-menu-ready')) mountMenu(this, true);
      }
    });
  }
  function slidesOf(c) { return Array.prototype.filter.call(c.track.children, function (n) { return n.localName === 'sv-slide'; }); }

  /* ================================================================== menu kit (M01-M40) */
  var MENU_TYPES = [
    'sticky', 'double', 'split', 'scroll', 'pill', 'priority', 'mega', 'iconmega', 'cmd', 'side',
    'dual', 'rightdrawer', 'burger', 'settings-drawer', 'bottomtabs', 'bottomfab', 'sheet',
    'fullscreen', 'drilldown', 'pills', 'speeddial', 'minirail', 'hybrid', 'splitview', 'dock',
    'tvrail', 'cinema', 'launcher', 'quicksettings', 'ribbon', 'shop', 'market', 'appaccount',
    'workspace', 'news', 'docs', 'breadcrumb', 'wizard', 'a11y', 'master'
  ];
  var MENU_WORDS = {
    si: { home: 'මුල් පිටුව', products: 'නිෂ්පාදන', services: 'සේවා', pricing: 'මිල ගණන්', about: 'අප ගැන', contact: 'සම්බන්ධ වන්න', more: 'තවත්', menu: 'මෙනුව', open_menu: 'මෙනුව විවෘත කරන්න', close: 'වසන්න', language: 'භාෂාව', dark_mode: 'අඳුරු මාදිලිය', settings: 'සැකසුම්', search: 'සොයන්න', search_ph: 'සොයන්න…', get_started: 'ආරම්භ කරන්න', login: 'පිවිසෙන්න', all: 'සියල්ල', categories: 'ප්‍රවර්ග', profile: 'පැතිකඩ' },
    ta: { home: 'முகப்பு', products: 'தயாரிப்புகள்', services: 'சேவைகள்', pricing: 'விலை', about: 'எங்களைப் பற்றி', contact: 'தொடர்பு', more: 'மேலும்', menu: 'பட்டியல்', open_menu: 'பட்டியலைத் திற', close: 'மூடு', language: 'மொழி', dark_mode: 'இருண்ட பயன்முறை', settings: 'அமைப்புகள்', search: 'தேடு', search_ph: 'தேடு…', get_started: 'தொடங்குங்கள்', login: 'உள்நுழை', all: 'அனைத்தும்', categories: 'வகைகள்', profile: 'சுயவிவரம்' },
    en: { home: 'Home', products: 'Products', services: 'Services', pricing: 'Pricing', about: 'About', contact: 'Contact', more: 'More', menu: 'Menu', open_menu: 'Open menu', close: 'Close', language: 'Language', dark_mode: 'Dark mode', settings: 'Settings', search: 'Search', search_ph: 'Search…', get_started: 'Get started', login: 'Log in', all: 'All', categories: 'Categories', profile: 'Profile' }
  };
  var MENU_KEYS = ['home', 'products', 'services', 'pricing', 'about', 'contact'];
  var MENU_WORD_OVERRIDES = {};
  var MENU_INSTANCES = [];
  var MENU_ICONS = {
    logo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
    menu: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };
  function menuId(type) {
    var id = String(type || 'M01').toUpperCase();
    if (/^\d{1,2}$/.test(id)) id = 'M' + ('0' + id).slice(-2);
    if (!/^M(?:0[1-9]|[1-3]\d|40)$/.test(id)) throw new TypeError('Unknown Savin menu type: ' + type);
    return id;
  }
  function menuEscape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }
  function menuHref(value) {
    var href = String(value == null ? '#' : value).trim();
    return /^(?:javascript|vbscript|data):/i.test(href) ? '#' : href;
  }
  function menuWord(key, lang) {
    var override = MENU_WORD_OVERRIDES[key];
    return override ? override[['si', 'ta', 'en'].indexOf(lang)] || key : (MENU_WORDS[lang][key] || key.replace(/_/g, ' '));
  }
  function menuNormalizeLinks(links) {
    if (!links) return {};
    if (typeof links === 'string') {
      try { links = JSON.parse(links); }
      catch (err) { throw new TypeError('SavinMenu links must be valid JSON: ' + err.message); }
    }
    if (typeof links !== 'object' || Array.isArray(links)) throw new TypeError('SavinMenu links must be an object keyed by menu text.');
    return links;
  }
  function menuItems(options) {
    var items = options.items;
    if (typeof items === 'string') {
      try { items = JSON.parse(items); }
      catch (err) { throw new TypeError('SavinMenu items must be valid JSON: ' + err.message); }
    }
    if (Array.isArray(items) && items.length) {
      return items.map(function (item, i) {
        if (!item || typeof item !== 'object') throw new TypeError('SavinMenu item ' + i + ' must be an object.');
        var key = String(item.key || item.label || 'item_' + (i + 1));
        return { key: key, label: String(item.label || item.key || 'Item ' + (i + 1)), translated: !!MENU_WORDS[options.lang][key] || !!MENU_WORD_OVERRIDES[key], href: menuHref(item.href) };
      });
    }
    return MENU_KEYS.map(function (key) { return { key: key, label: menuWord(key, options.lang), translated: true, href: menuHref(options.links[key]) }; });
  }
  function menuMarkup(type, options) {
    var id = menuId(type), n = Number(id.slice(1)), variant = MENU_TYPES[n - 1], links = menuItems(options);
    var brand = menuEscape(options.brand || 'Savin'), rootId = 'savin-' + id.toLowerCase() + '-' + Math.random().toString(36).slice(2, 8);
    function linkMarkup(item, i, cls) {
      return '<a class="' + cls + '" href="' + menuEscape(item.href) + '" data-sm-cur' + (i === 0 ? ' aria-current="page"' : '') + '><span' + (item.translated ? ' data-t="' + menuEscape(item.key) + '"' : ' data-t-preserve') + '>' + menuEscape(item.label) + '</span></a>';
    }
    var nav = links.map(function (item, i) { return linkMarkup(item, i, 'sm-link'); }).join('');
    var ids = { drawer: rootId + '-drawer', settings: rootId + '-settings', search: rootId + '-search' };
    var linksList = links.map(function (item, i) { return linkMarkup(item, i, 'sm-link'); }).join('');
    var trigger = '<button type="button" class="sm-btn sm-menu-trigger" data-sm-toggle="#' + ids.drawer + '" aria-expanded="false" aria-controls="' + ids.drawer + '" aria-label="' + menuEscape(menuWord('open_menu', options.lang)) + '" data-t-aria="open_menu">' + MENU_ICONS.menu + '</button>';
    var brandMarkup = '<a class="sm-brand" href="' + menuEscape(menuHref(options.links.home)) + '"><span class="sm-logo">' + MENU_ICONS.logo + '</span><span>' + brand + '</span></a>';
    var desktopNav = '<nav class="sm-links" aria-label="' + menuEscape(menuWord('menu', options.lang)) + '" data-t-aria="menu" data-sm-curgroup>' + nav + '</nav>';
    var mobileNav = '<aside class="sm-drawer" id="' + ids.drawer + '" aria-label="' + menuEscape(menuWord('menu', options.lang)) + '" data-t-aria="menu" hidden><div class="sm-drawer-head">' + brandMarkup + '<button type="button" class="sm-btn" data-sm-close aria-label="' + menuEscape(menuWord('close', options.lang)) + '" data-t-aria="close">' + MENU_ICONS.close + '</button></div><nav data-sm-curgroup>' + linksList + '</nav><div class="sm-drawer-foot"><div class="sm-row" data-mod="lang"><span data-t="language">' + menuEscape(menuWord('language', options.lang)) + '</span><div class="sm-lang" role="group" aria-label="' + menuEscape(menuWord('language', options.lang)) + '" data-t-aria="language"><button type="button" data-sm-lang="si" aria-pressed="' + (options.lang === 'si') + '">සිං</button><button type="button" data-sm-lang="ta" aria-pressed="' + (options.lang === 'ta') + '">தமி</button><button type="button" data-sm-lang="en" aria-pressed="' + (options.lang === 'en') + '">EN</button></div></div><div class="sm-row" data-mod="theme"><span data-t="dark_mode">' + menuEscape(menuWord('dark_mode', options.lang)) + '</span><button type="button" class="sm-switch" role="switch" aria-checked="false" data-sm-switch="theme" aria-label="' + menuEscape(menuWord('dark_mode', options.lang)) + '" data-t-aria="dark_mode"></button></div><div class="sm-row" data-mod="cta"><a class="sm-cta" href="' + menuEscape(menuHref(options.links.get_started)) + '"><span data-t="get_started">' + menuEscape(menuWord('get_started', options.lang)) + '</span></a></div></div></aside>';
    var actions = '<div class="sm-actions"><button type="button" class="sm-btn sm-search-trigger" data-sm-toggle="#' + ids.search + '" aria-expanded="false" aria-controls="' + ids.search + '" aria-label="' + menuEscape(menuWord('search', options.lang)) + '" data-t-aria="search"><span aria-hidden="true">⌕</span></button><button type="button" class="sm-btn sm-theme-trigger" data-sm-theme aria-pressed="false" aria-label="' + menuEscape(menuWord('dark_mode', options.lang)) + '" data-t-aria="dark_mode" data-mod="theme">◐</button><button type="button" class="sm-btn sm-settings-trigger" data-sm-toggle="#' + ids.settings + '" aria-expanded="false" aria-controls="' + ids.settings + '" aria-label="' + menuEscape(menuWord('settings', options.lang)) + '" data-t-aria="settings" data-mod="settings">⚙</button></div>';
    var search = '<div class="sm-searchrow" id="' + ids.search + '" data-mod="search" hidden><form class="sm-search" role="search"><input type="search" placeholder="' + menuEscape(menuWord('search_ph', options.lang)) + '" data-t-ph="search_ph" aria-label="' + menuEscape(menuWord('search', options.lang)) + '" data-t-aria="search"></form></div>';
    var settings = '<div class="sm-panel sm-settings" id="' + ids.settings + '" data-mod="settings" hidden><div class="sm-label"><span data-t="settings">' + menuEscape(menuWord('settings', options.lang)) + '</span></div><div class="sm-row" data-mod="lang"><span data-t="language">' + menuEscape(menuWord('language', options.lang)) + '</span><div class="sm-lang" role="group" aria-label="' + menuEscape(menuWord('language', options.lang)) + '" data-t-aria="language"><button type="button" data-sm-lang="si" aria-pressed="' + (options.lang === 'si') + '">සිං</button><button type="button" data-sm-lang="ta" aria-pressed="' + (options.lang === 'ta') + '">தமி</button><button type="button" data-sm-lang="en" aria-pressed="' + (options.lang === 'en') + '">EN</button></div></div><div class="sm-row" data-mod="theme"><span data-t="dark_mode">' + menuEscape(menuWord('dark_mode', options.lang)) + '</span><button type="button" class="sm-switch" role="switch" aria-checked="false" data-sm-switch="theme" aria-label="' + menuEscape(menuWord('dark_mode', options.lang)) + '" data-t-aria="dark_mode"></button></div><div class="sm-row"><span data-t="font_size">Font size</span><span class="sm-lang"><button type="button" data-sm-font="-" aria-label="A-">A−</button><button type="button" data-sm-font="0" aria-label="A">A</button><button type="button" data-sm-font="+" aria-label="A+">A+</button></span></div></div>';
    var tabs = '<nav class="sm-bottom sm-tabbar" aria-label="' + menuEscape(menuWord('menu', options.lang)) + '" data-t-aria="menu"><div class="sm-tabs" data-sm-curgroup>' + links.map(function (item, i) { return linkMarkup(item, i, 'sm-tab'); }).join('') + '</div></nav>';
    var side = '<aside class="sm-side" id="' + ids.drawer + '" aria-label="' + menuEscape(menuWord('menu', options.lang)) + '" data-t-aria="menu" hidden><div class="sm-drawer-head">' + brandMarkup + '<button type="button" class="sm-btn" data-sm-close aria-label="' + menuEscape(menuWord('close', options.lang)) + '" data-t-aria="close">' + MENU_ICONS.close + '</button></div><nav class="sm-side-scroll" data-sm-curgroup>' + linksList + '</nav>' + '</aside>';
    var body;
    if (variant === 'bottomtabs' || variant === 'bottomfab') body = tabs + mobileNav;
    else if (variant === 'side' || variant === 'dual' || variant === 'minirail' || variant === 'tvrail' || variant === 'docs') body = trigger + brandMarkup + side;
    else if (variant === 'speeddial' || variant === 'dock') body = brandMarkup + desktopNav + actions + mobileNav;
    else body = trigger + brandMarkup + desktopNav + actions + mobileNav;
    var hidden = Array.isArray(options.hide) ? options.hide.join(' ') : String(options.hide || '');
    return '<header class="sm-root sm-v-' + menuEscape(variant) + (options.sticky === false ? '' : ' sm-sticky') + '" data-menu-id="' + id + '" data-v="' + menuEscape(variant) + '"' + (hidden ? ' data-hide-mods="' + menuEscape(hidden) + '"' : '') + '>' +
      '<div class="sm-bar sm-line">' + body + '</div>' + search + settings + '<div class="sm-scrim" data-sm-close-all></div></header>';
  }
  function menuOptionsFrom(el) {
    var links = {};
    if (el.hasAttribute('links')) links = menuNormalizeLinks(el.getAttribute('links'));
    var lang = el.getAttribute('lang') || (d.documentElement.getAttribute('lang') || 'si').slice(0, 2).toLowerCase();
    if (!MENU_WORDS[lang]) lang = 'si';
    return { brand: el.getAttribute('brand') || 'Savin', hide: el.getAttribute('hide') || el.getAttribute('data-hide-mods') || '', links: links, items: el.getAttribute('items'), lang: lang, sticky: el.getAttribute('sticky') !== 'false' };
  }
  function renderMenu(type, container, options) {
    options = options || {};
    var host = typeof container === 'string' ? qs(container) : container;
    if (!host || !host.appendChild) throw new TypeError('SavinMenu.render needs a valid container element or selector.');
    var config = {
      brand: options.brand || 'Savin',
      hide: options.hide || '',
      links: menuNormalizeLinks(options.links),
      items: options.items,
      lang: options.lang || 'si',
      sticky: options.sticky !== false
    };
    if (!MENU_WORDS[config.lang]) throw new TypeError('SavinMenu language must be si, ta, or en.');
    host.innerHTML = menuMarkup(type, config);
    initMenus(host);
    return host.querySelector('.sm-root');
  }
  function mountMenu(el, force) {
    if (!el || el._smMenuMounting) return;
    var isTag = el.localName === 'sv-menu';
    if (isTag && !el.hasAttribute('type') && !el.hasAttribute('data-menu-id')) return;
    var id = isTag ? (el.getAttribute('type') || el.getAttribute('data-menu-id')) : el.getAttribute('sv-menu');
    var rootEl = el.matches && el.matches('.sm-root') ? el : el.querySelector('.sm-root');
    if (rootEl) {
      if (!force || !isTag || !el.hasAttribute('data-menu-generated')) { initMenus(rootEl); return rootEl; }
      rootEl.remove();
    }
    if (!isTag && !/^M(?:0[1-9]|[1-3]\d|40)$/i.test(id || '')) throw new TypeError('sv-menu attribute must be M01 through M40.');
    var config = menuOptionsFrom(el);
    el._smMenuMounting = true;
    try {
      if (isTag) {
        var template = el.querySelector('template');
        if (template) {
          el.replaceChildren(template.content.cloneNode(true));
          rootEl = el.querySelector('.sm-root');
          if (!rootEl) throw new TypeError('A custom sv-menu template must contain an element with class="sm-root".');
          rootEl.setAttribute('data-menu-id', menuId(id));
        } else if (!el.children.length) el.innerHTML = menuMarkup(id, config);
        else throw new TypeError('Custom sv-menu content must be wrapped in a <template> containing .sm-root.');
        el.setAttribute('data-menu-ready', '');
        if (!template) el.setAttribute('data-menu-generated', '');
      } else {
        el.innerHTML = menuMarkup(id, config);
      }
      return initMenus(rootEl || el);
    } finally { el._smMenuMounting = false; }
  }
  function applyMenuLanguage(lang, scope) {
    if (!MENU_WORDS[lang]) throw new TypeError('SavinMenu language must be si, ta, or en.');
    var roots = scope ? (scope.matches && scope.matches('.sm-root') ? [scope] : qsa('.sm-root', scope)) : qsa('.sm-root');
    if (!roots.length && scope && scope.matches && scope.matches('sv-menu')) roots = qsa('.sm-root', scope);
    d.documentElement.setAttribute('lang', lang);
    roots.forEach(function (rootEl) {
      qsa('[data-t]', rootEl).forEach(function (node) { var key = node.getAttribute('data-t'); if (!node.hasAttribute('data-t-preserve')) node.textContent = menuWord(key, lang); });
      qsa('[data-t-aria]', rootEl).forEach(function (node) { node.setAttribute('aria-label', menuWord(node.getAttribute('data-t-aria'), lang)); });
      qsa('[data-t-ph]', rootEl).forEach(function (node) { node.setAttribute('placeholder', menuWord(node.getAttribute('data-t-ph'), lang)); });
      qsa('[data-sm-lang]', rootEl).forEach(function (button) { button.setAttribute('aria-pressed', button.getAttribute('data-sm-lang') === lang ? 'true' : 'false'); });
    });
    fire(d, 'sv-menu-language', { lang: lang });
    return lang;
  }
  function applyMenuTheme(theme) {
    if (theme !== 'dark' && theme !== 'light') throw new TypeError('SavinMenu theme must be dark or light.');
    d.documentElement.setAttribute('data-theme', theme);
    qsa('[data-sm-theme],[data-sm-switch="theme"]').forEach(function (button) {
      button.setAttribute(button.hasAttribute('data-sm-theme') ? 'aria-pressed' : 'aria-checked', theme === 'dark' ? 'true' : 'false');
    });
    fire(d, 'sv-menu-theme', { theme: theme });
    return theme;
  }
  function closeMenu(rootEl) {
    var scope = rootEl || d;
    var roots = rootEl ? [rootEl] : qsa('.sm-root', scope);
    roots.forEach(function (root) {
      qsa('[data-sm-toggle][aria-expanded="true"]', root).forEach(function (button) { setMenuOpen(button, false); });
      qsa('[data-sm-acc][aria-expanded="true"]', root).forEach(function (button) { setAccordion(button, false); });
      qsa('[data-sm-drill]', root).forEach(function (pane) { pane.hidden = true; });
      qsa('[data-sm-pane]', root).forEach(function (pane, i) { pane.hidden = i > 0; });
      root.removeAttribute('data-open'); root.classList.remove('is-open');
    });
  }
  function setMenuOpen(button, on) {
    var rootEl = button.closest('.sm-root'), selector = button.getAttribute('data-sm-toggle'), panel = null;
    try { panel = selector && (rootEl ? rootEl.querySelector(selector) : qs(selector)); } catch (e) { panel = null; }
    if (!panel) return false;
    if (on == null) on = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', on ? 'true' : 'false');
    panel.hidden = !on;
    panel.classList.toggle('is-open', on);
    if (rootEl) {
      rootEl.toggleAttribute('data-open', on);
      if (on) {
        qsa('[data-sm-toggle][aria-expanded="true"]', rootEl).forEach(function (other) { if (other !== button) setMenuOpen(other, false); });
        if (panel.matches('.sm-drawer,.sm-side,.sm-sheet,.sm-full,.sm-overlay,.sm-modal')) rootEl.classList.add('is-open');
      } else if (!qsa('[data-sm-toggle][aria-expanded="true"]', rootEl).length) rootEl.classList.remove('is-open');
    }
    return on;
  }
  function setAccordion(button, on) {
    var panelId = button.getAttribute('aria-controls'), panel = panelId && d.getElementById(panelId);
    if (!panel) panel = button.nextElementSibling;
    if (!panel) return false;
    if (on == null) on = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', on ? 'true' : 'false');
    panel.hidden = !on;
    return on;
  }
  function layoutMenuSide(rootEl) {
    var type = rootEl.getAttribute('data-v'), side = rootEl.querySelector('.sm-side');
    if (!side || !/^(side|dual|minirail|tvrail|docs)$/.test(type || '')) return;
    var desktop = w.matchMedia ? w.matchMedia('(min-width: 761px)').matches : w.innerWidth > 760;
    if (desktop) {
      side.hidden = false;
      rootEl.classList.add('sm-side-pinned');
      rootEl.classList.remove('is-open');
    } else {
      side.hidden = true;
      rootEl.classList.remove('sm-side-pinned', 'is-open');
      qsa('[data-sm-toggle][aria-controls="' + side.id + '"]', rootEl).forEach(function (toggle) { toggle.setAttribute('aria-expanded', 'false'); });
    }
  }
  function initMenus(rt) {
    rt = rt || d;
    var list = rt.nodeType === 1 && rt.matches && rt.matches('.sm-root') ? [rt] : qsa('.sm-root', rt);
    list.forEach(function (rootEl) {
      if (MENU_INSTANCES.indexOf(rootEl) < 0) MENU_INSTANCES.push(rootEl);
      layoutMenuSide(rootEl);
      qsa('[data-sm-toggle]', rootEl).forEach(function (button) {
        var target = button.getAttribute('data-sm-toggle'), panel;
        try { panel = target && rootEl.querySelector(target); } catch (e) { panel = null; }
        if (panel && !button.hasAttribute('aria-controls') && panel.id) button.setAttribute('aria-controls', panel.id);
        if (panel && !button.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
      });
      qsa('[data-sm-acc]', rootEl).forEach(function (button) {
        var panel = button.getAttribute('aria-controls') ? d.getElementById(button.getAttribute('aria-controls')) : button.nextElementSibling;
        if (panel && panel.hidden && !button.hasAttribute('aria-expanded')) button.setAttribute('aria-expanded', 'false');
      });
      qsa('[data-sm-curgroup]', rootEl).forEach(function (group) {
        var current = group.querySelector('[aria-current="page"]') || group.querySelector('[data-sm-cur]');
        if (current && !current.hasAttribute('aria-current')) current.setAttribute('aria-current', 'page');
      });
    });
    return list[0] || null;
  }
  w.addEventListener('resize', function () { qsa('.sm-root').forEach(layoutMenuSide); });
  function menuKeydown(e) {
    var target = e.target, button, rootEl, pane, panes, index;
    if (e.key === 'Escape') {
      rootEl = target.closest && target.closest('.sm-root');
      if (rootEl && rootEl.classList.contains('is-open')) {
        closeMenu(rootEl);
        button = rootEl.querySelector('[data-sm-toggle][aria-controls]');
        if (button) button.focus();
      }
      return;
    }
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
      rootEl = target.closest && target.closest('.sm-v-cmd');
      if (!rootEl) rootEl = qs('.sm-v-cmd');
      if (rootEl) {
        button = rootEl.querySelector('.sm-search-trigger');
        if (button) { e.preventDefault(); setMenuOpen(button, true); var input = rootEl.querySelector('input[type="search"]'); if (input) input.focus(); }
      }
      return;
    }
    if (!target.closest) return;
    if ((button = target.closest('[data-sm-drill]')) && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      rootEl = button.closest('.sm-root');
      try { pane = rootEl && rootEl.querySelector(button.getAttribute('data-sm-drill')); } catch (err) { pane = null; }
      if (pane) { qsa('.sm-pane', rootEl).forEach(function (item) { item.hidden = item !== pane; }); pane.hidden = false; }
      return;
    }
    if ((button = target.closest('[data-sm-select]')) && /^(ArrowDown|ArrowUp|ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) {
      rootEl = button.closest('[data-sm-group]');
      var selects = rootEl ? qsa('[data-sm-select]', rootEl) : [];
      index = selects.indexOf(button);
      if (selects.length) {
        index = e.key === 'Home' ? 0 : e.key === 'End' ? selects.length - 1 : (index + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + selects.length) % selects.length;
        selects[index].focus();
        selects[index].click();
        e.preventDefault();
      }
      return;
    }
    if ((button = target.closest('[data-sm-lang-cycle]')) && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); button.click(); }
  }
  function handleMenuClick(e) {
    var target = e.target, button, rootEl, panel, key, lang, theme;
    if (!target.closest) return;
    if ((button = target.closest('[data-sm-close-all]'))) { rootEl = button.closest('.sm-root'); closeMenu(rootEl); return; }
    if ((button = target.closest('[data-sm-close]'))) {
      rootEl = button.closest('.sm-root');
      var selector = button.getAttribute('data-sm-close');
      if (selector) {
        try { panel = rootEl.querySelector(selector); } catch (err) { panel = null; }
        if (panel) {
          panel.hidden = true; panel.classList.remove('is-open');
          qsa('[data-sm-toggle][aria-controls="' + panel.id + '"]', rootEl).forEach(function (toggle) { toggle.setAttribute('aria-expanded', 'false'); });
        }
      }
      else if (rootEl) closeMenu(rootEl);
      return;
    }
    if ((button = target.closest('[data-sm-drill]'))) {
      rootEl = button.closest('.sm-root');
      try { panel = rootEl && rootEl.querySelector(button.getAttribute('data-sm-drill')); } catch (err0) { panel = null; }
      if (panel) {
        e.preventDefault();
        var previousPane = rootEl.querySelector('.sm-pane:not([hidden])');
        if (previousPane && previousPane !== panel) panel.setAttribute('data-parent-pane', previousPane.id);
        qsa('.sm-pane', rootEl).forEach(function (item) { item.hidden = item !== panel; });
        panel.hidden = false;
      }
      return;
    }
    if ((button = target.closest('[data-sm-expand],[data-sm-collapse]'))) {
      rootEl = button.closest('.sm-root');
      if (rootEl) rootEl.classList.toggle('is-collapsed', button.hasAttribute('data-sm-collapse'));
      return;
    }
    if ((button = target.closest('[data-sm-scroll]'))) {
      var scrollTarget = button.getAttribute('data-sm-scroll');
      try { panel = scrollTarget && qs(scrollTarget); } catch (err1) { panel = null; }
      if (panel) { e.preventDefault(); panel.scrollIntoView({ behavior: reduced(panel) ? 'auto' : 'smooth', block: 'start' }); }
      return;
    }
    if ((button = target.closest('[data-sm-toggle]'))) { e.preventDefault(); setMenuOpen(button); return; }
    if ((button = target.closest('[data-sm-acc]'))) { e.preventDefault(); setAccordion(button); return; }
    if ((button = target.closest('[data-sm-back]'))) {
      rootEl = button.closest('.sm-root'); panel = button.closest('.sm-pane');
      if (rootEl && panel) {
        panel.hidden = true;
        var previous = panel.getAttribute('data-parent-pane') || rootEl.querySelector('.sm-pane');
        if (previous) { var prevPane = typeof previous === 'string' ? rootEl.querySelector('#' + previous) : previous; if (prevPane) prevPane.hidden = false; }
      }
      return;
    }
    if ((button = target.closest('[data-sm-lang]'))) { applyMenuLanguage(button.getAttribute('data-sm-lang')); return; }
    if ((button = target.closest('[data-sm-lang-cycle]'))) {
      lang = ['si', 'ta', 'en'][(Math.max(0, ['si', 'ta', 'en'].indexOf(d.documentElement.lang.slice(0, 2))) + 1) % 3];
      applyMenuLanguage(lang); return;
    }
    if ((button = target.closest('[data-sm-theme]'))) { theme = d.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'; applyMenuTheme(theme); return; }
    if ((button = target.closest('[data-sm-switch]'))) {
      key = button.getAttribute('data-sm-switch');
      if (key === 'theme') applyMenuTheme(button.getAttribute('aria-checked') === 'true' ? 'light' : 'dark');
      else { button.setAttribute('aria-checked', button.getAttribute('aria-checked') === 'true' ? 'false' : 'true'); }
      return;
    }
    if ((button = target.closest('[data-sm-font]'))) {
      var scale = parseFloat(d.documentElement.style.getPropertyValue('--sm-scale')) || 1, step = button.getAttribute('data-sm-font');
      scale = step === '+' ? Math.min(1.3, scale + 0.1) : step === '-' ? Math.max(.8, scale - 0.1) : 1;
      d.documentElement.style.setProperty('--sm-scale', scale.toFixed(2));
      return;
    }
    if ((button = target.closest('[data-sm-contrast]'))) {
      button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      d.documentElement.toggleAttribute('data-sm-contrast', button.getAttribute('aria-pressed') === 'true');
      return;
    }
    if ((button = target.closest('[data-sm-select]'))) {
      rootEl = button.closest('[data-sm-group]');
      var selector = button.getAttribute('data-sm-select');
      try { panel = rootEl && rootEl.querySelector(selector); } catch (err2) { panel = null; }
      if (rootEl && panel) {
        qsa('[data-sm-select]', rootEl).forEach(function (item) { item.setAttribute('aria-selected', item === button ? 'true' : 'false'); });
        qsa('[data-sm-pane]', rootEl).forEach(function (item) { item.hidden = item !== panel; });
      }
      return;
    }
    if ((button = target.closest('[data-sm-pick]'))) {
      rootEl = button.closest('.sm-dd,[data-mod]');
      var label = rootEl && rootEl.querySelector('[data-sm-label]');
      if (label) label.textContent = button.getAttribute('data-sm-pick');
      qsa('[data-sm-pick]', rootEl || d).forEach(function (item) { item.setAttribute('aria-checked', item === button ? 'true' : 'false'); });
      if (rootEl) qsa('[data-sm-toggle]', rootEl).forEach(function (toggle) { setMenuOpen(toggle, false); });
      return;
    }
    if ((button = target.closest('[data-sm-step]'))) {
      var step = button.getAttribute('data-sm-step') === 'next' ? 1 : -1;
      rootEl = button.closest('.sm-root');
      var steps = rootEl && qsa('[data-sm-steps] .sm-step', rootEl);
      if (steps && steps.length) {
        var active = steps.findIndex(function (item) { return item.getAttribute('data-state') === 'current'; });
        active = clamp(active + step, 0, steps.length - 1);
        steps.forEach(function (item, i) { item.setAttribute('data-state', i === active ? 'current' : i < active ? 'done' : 'todo'); });
      }
      return;
    }
    if ((button = target.closest('[data-sm-cur]')) && (button.localName === 'a' || button.localName === 'button')) {
      rootEl = button.closest('[data-sm-curgroup]');
      if (rootEl) qsa('[data-sm-cur]', rootEl).forEach(function (item) { if (item === button) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current'); });
      if (button.closest('.sm-drawer,.sm-side,.sm-sheet,.sm-full')) closeMenu(button.closest('.sm-root'));
    }
  }
  function filterMenu(input) {
    var rootEl = input.closest('.sm-root'), query = input.value.trim().toLocaleLowerCase();
    if (!rootEl) return;
    var items = qsa('[data-sm-filter-item],.sm-link,.sm-tab', rootEl);
    items.forEach(function (item) { item.hidden = !!query && item.textContent.trim().toLocaleLowerCase().indexOf(query) < 0; });
  }
  d.addEventListener('input', function (e) {
    var input = e.target;
    if (input.matches && (input.matches('.sm-search input') || input.matches('[data-sm-filter]'))) filterMenu(input);
  });
  d.addEventListener('submit', function (e) {
    if (e.target.closest && e.target.closest('.sm-search')) e.preventDefault();
  });
  d.addEventListener('click', handleMenuClick);
  d.addEventListener('keydown', menuKeydown);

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
    chk('sv-menu,[sv-menu]').forEach(mountMenu);
    chk('.sm-root').forEach(initMenus);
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
    v: '1.2',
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
    validate: validateForm,
    menu: SavinMenu
  };
  S.menu = SavinMenu;

  define();
  defineMenu();
  function start() {
    scan(d);
    scanUi(d);
    new MutationObserver(function (list) {   /* markup added later (innerHTML, includes, templates) */
      list.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) { if (!w.customElements) scan(n); scanUi(n); } }); });
    }).observe(d.documentElement, { childList: true, subtree: true });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})(window, document);
