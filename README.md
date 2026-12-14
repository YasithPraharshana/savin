# Savin: CSS + JS template system

Custom HTML tags and attributes that render and control UI, charts, animation, data and whole website pages. No build step.

- `library-Documentation.html`: live demos and copyable code for everything (needs all the files below next to it)
- `website.html` and `website2.html`: complete example websites you can copy and adapt

## Files and pairs

| Pair (load together) | What it does |
|---|---|
| `layout.savin.css`, `text.savin.css` | utilities: layout, spacing, type, colour, page helpers (`stack cluster grid-auto container-*`) |
| `component.savin.css` + `component.savin.js` | components and the website kit: navbar, drawer, tabs, dialog, dropdown, theme toggle, lightbox, includes, validation, `<sv-slideshow>`, `<sv-menu>`, `Savin.ui.toast()` |
| `animate.savin.css` | keyframes, `anim-*` presets, transitions, transforms, filters |
| `animate.jss.savin.css` + `animate.jss.savin.js` | `sv-anim`, `sv-trigger`, `sv-count`, `sv-split`, `<sv-animate>` |
| `graft.savin.css` + `graft.savin.js` | `<sv-*-chart>` tags (SVG, 2,000+ points) |
| `data.savin.js` (hooks live in `animate.jss.savin.css`) | `<sv-source>`, `sv-bind`, `<template sv-each>`, polling, streaming, `<form sv-post>` |

CSS order: layout, text, component, animate, animate.jss, graft.
JS order: `data.savin.js` first (graft uses it when present), then animate.jss, component, graft. All are `defer`-safe, and each JS file also works alone.
Optional in `<head>` (no flash of hidden content / of the wrong theme):
`<script>document.documentElement.classList.add('sv-js')</script>`
`<script>(function(){try{var t=localStorage.getItem('sv-theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}})()</script>`

`sv-include` and anything that fetches (`src=`, `sv-post`) need a web server (`python3 -m http.server`), not `file://`.

## Conventions

- **Custom tags** render by themselves: `sv-bar-chart sv-hbar-chart sv-line-chart sv-area-chart sv-scatter-chart sv-pie-chart sv-donut-chart sv-sparkline sv-gauge`, `sv-chart type="..."` (or `<div sv-chart="line">`), `sv-slideshow`/`sv-slide`, `sv-animate`, `sv-source`.
- **Attributes configure behaviour** (`values`, `labels`, `src`, `poll`, `stacked`, `effect`, `autoplay`, `sv-anim`, `sv-trigger`, `sv-toggle`, `sv-open` ...). Changing one at runtime updates the element.
- **Classes configure look** (`g-h-300`, `g-pal-ocean`, `ss-per-3`, `anim-fade-in-up` ...). Each sets a CSS variable.
- **`settings="{ ... }"` does both in one attribute** on charts and `<sv-source>` (see below).
- **Containers hold anything:** a chart, another component or an `sv-anim` element can sit inside `<sv-slide>` or a tab panel. Charts draw when their tab / slide is shown.
- **Your own JS** talks to the same elements: `el.setData() el.addPoint() el.configure() el.replay() el.next() el.goTo()`, `Savin.graft.get(el)`, `Savin.data.source(name, cfg)`, `Savin.anim.play(el)`, `Savin.ui.theme / modal / tabs / toast ...`. Events bubble: `sv-chart-*`, `sv-slide-*`, `sv-data-*`, `sv-anim-*`, `sv-form-*`, `sv-tab-change`, `sv-theme-change`.

## settings="{ ... }" (charts and sources)

```html
<sv-line-chart settings="{
    src: '/api/stats.json', path: 'result.rows', poll: 5000,        /* data + fetch */
    params: { year: 2026 }, headers: { 'X-Key': 'abc' }, timeout: 8000, retry: 1,
    labelField: 'month', valueField: 'visits,signups', names: 'Visits,Signups',
    title: 'Traffic', smooth: true, legend: 'top',                  /* options  */
    height: 260, palette: 'ocean', radius: 6, card: true,           /* look: same CSS variables as the g-* classes */
  }"></sv-line-chart>
```
Relaxed JSON: single quotes, unquoted keys, trailing commas and comments are accepted (`settings="{},"` is harmless). Aliases: `setting`, `options`, `config`, `sv-settings`. A real attribute on the tag always wins over settings. Look keys (`height width ratio fontSize stroke dot radius gap hole start padding duration delay stagger ease palette colors theme background color gridColor card shadow rounded class style vars "--sv-x"`) become inline CSS variables, so they override `g-*` classes. Every other key is the attribute of the same name (camelCase allowed). From JS: `el.settings = {...}`, `el.configure({height: 300})`.

## Data flow

```html
<sv-source name="sales" src="/api/sales.json" path="result.rows" poll="5000"></sv-source>
<sv-bar-chart src="@sales" label-field="name" value-field="value"></sv-bar-chart>
<b sv-bind="@sales[0].value" sv-format="compact" sv-count></b>
<template sv-each="@sales"><li>{{name|upper}} {{value|compact}}</li></template>
```
One request feeds every chart, value and list. Data can also come from child tags, attributes, JSON, CSV/NDJSON, `setData()` or `Savin.data.source(name, {fn})`.

## Forms

```html
<form sv-validate sv-post="/api/contact" sv-success="Thanks!" sv-redirect="/thanks.html">
  <input name="email" type="email" required data-msg="Please enter a valid email">
  <button>Send</button><div sv-form-message></div>
</form>
<form sv-get="/api/search" sv-into="@results"> ... </form>   <!-- feeds lists and charts bound to @results -->
```
JSON is sent (multipart when a file is chosen), `<meta name="csrf-token">` goes out as `X-CSRF-Token`, server `{ message | error | errors: { field: [..] } }` is shown next to the fields.

## Website kit (component.savin.js + component.savin.css)

`sv-toggle="#id"` navbar menu / drawer, `<div sv-tabs>`, `sv-open` / `sv-close` on `<dialog class="modal">`, click + keyboard `.dropdown`, `sv-theme-toggle`, `sv-copy`, `sv-top`, `sv-spy`, `sv-dismiss`, `sv-zoom` lightbox, `sv-include` + `sv-current`, `form[sv-validate]`, `.accordion[sv-exclusive]`. Page blocks: `.navbar .section .hero-center .feature .price-card .testimonial .cta-band .steps .footer .card-header/body/footer .prose .input-group .btn-group .table-responsive`.

### Savin menu kit (M01–M40)

The full framework and menu guide, including a live menu preview and the M01–M40 layout index, is in `library-Documentation.html` under **Savin menu kit**.

Load `component.savin.css` and `component.savin.js`. Pick a menu layout with `type`; set the brand, hidden modules, destinations, and optional items with attributes:

```html
<sv-menu type="M01" brand="Acme" lang="en"
  links='{"home":"/","products":"/products","services":"/services","about":"/about","contact":"/contact"}'
  hide="search settings">
</sv-menu>
```

The same options work with the attribute form:

```html
<div sv-menu="M15" brand="Acme" lang="en" hide="search settings"
  items='[{"label":"Dashboard","href":"/dashboard"},{"label":"Help","href":"/help"}]'></div>
```

Or render into an existing container from JavaScript:

```html
<div id="site-menu"></div>
<script>
  function addSavinMenu() {
    SavinMenu.render('M15', '#site-menu', {
      brand: 'Acme',
      lang: 'en',
      items: [{ label: 'Dashboard', href: '/dashboard' }, { label: 'Help', href: '/help' }]
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addSavinMenu);
  else addSavinMenu();
</script>
```

`SavinMenu.list()` returns the available IDs; `SavinMenu.html(type, options)` returns markup; `SavinMenu.setLang('si'|'ta'|'en')`, `setTheme('light'|'dark')`, `toggleModule(name, enabled)`, `setHiddenMods([...])`, `open(selector)`, `close(selector)`, and `relayout()` control mounted menus. Custom item labels are preserved during language changes; use item `key` values from the built-in words or `SavinMenu.addWords({ key: ['සිංහල', 'தமிழ்', 'English'] })` for translated items. The custom element rerenders when its configuration attributes change. A custom `<template>` can provide your own `.sm-root` markup; its content must include that root class.

The generated menus use reusable `data-sm-*` controls for toggles, close buttons, accordions, language/theme switches, drill-down panes, current links, selections, and wizard steps. These controls can also be added to your own `.sm-root` markup. `SavinMenu` is also available as `Savin.menu` and through `Savin.ui.menu`.

## Gauge colours
`thresholds="60:#10b981,85:#f59e0b,100:#ef4444"` (or `thresholds:[[60,'#10b981'],...]` in settings): value up to 60 is green, up to 85 amber, up to 100 red.

## What changed in this version

New: `settings` attribute, fetch options on charts (`params body timeout retry credentials srcType`), `el.configure()`, website and Savin menu kits (JS + CSS), forms in `data.savin.js`, layout helpers, and updated documentation.

Fixed:
- `<div sv-chart>` hosts collapsed to height 0 (no CSS for the attribute selector) and ignored runtime attribute changes.
- "No data" / error message wrapped into a narrow column.
- `max-w-auto` / `max-h-auto` (`max-width: auto` is invalid CSS) and `rotate:0` in the `swing` / `tilt` keyframes.
- Inline `code` could push phones into horizontal scroll.
- Toast `cls` colours (`bg-*`) never overrode the dark default (equal specificity, loaded earlier).
- Dropdown depended on hover / focus (unusable on touch); modal depended on `:target` (no Esc, no focus handling).
- `sv-trigger="view"` never played for a small element at the very end of the page.
- A `<template sv-each>` created before its source got a stray "—" text.
- `javascript:` URLs with hidden whitespace (`java\nscript:`) bypassed the URL check in bindings; `formaction` / `poster` are now checked too.
- Copy buttons failed silently when the Clipboard API was blocked (fallback added).
- Earlier fixes (sv-trigger click / hover / focus, `neutral` colour family, scatter / pie / hbar CSS, `addPoint()` batching) are unchanged.
