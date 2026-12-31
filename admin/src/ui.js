// Tiny DOM kit, no framework. Text always goes in as text nodes. `html:` is only for fixed markup in this source, never for anything a server sent.
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? e.style.setProperty(sk, sv) : (e.style[sk] = sv);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const SVGNS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v);
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
export const svgFrom = (markup) => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstElementChild; };

export const inr = (n, d = 0) => (n < 0 ? '−' : '') + '₹' + Math.abs(Number(n)).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
/** Paise from the server, shown in rupees. Unknown stays unknown: never zero. */
export const money = (paise) => (paise == null ? 'Not known' : inr(paise / 100, paise % 100 ? 2 : 0));
export const num = (n) => Number(n).toLocaleString('en-IN');
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' });
/** Days in India, as YYYY-MM-DD, the way the server counts them. */
export const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** True while a view redraws itself with newer data, so nothing slides or counts up again. */
let quiet = false;
export function quietly(fn) { quiet = true; try { return fn(); } finally { quiet = false; } }

/** Server words such as "changes_requested", for people. */
export const words = (v) => { const t = String(v ?? '').replaceAll('_', ' ').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
const TONES = {
  ok: ['active', 'approved', 'paid', 'settled', 'completed', 'resolved', 'closed', 'processed', 'verified', 'yes', 'charging', 'released', 'on', 'working'],
  warn: ['submitted', 'under_review', 'in_review', 'corrections_required', 'pending', 'requested', 'payment_pending', 'held', 'review', 'open', 'received', 'answered', 'partially_refunded', 'medium', 'accepted', 'arrived'],
  bad: ['suspended', 'rejected', 'failed', 'disputed', 'no_show', 'high', 'emergency', 'no', 'not_working', 'deleted'],
};
const toneOf = (v) => Object.keys(TONES).find((t) => TONES[t].includes(String(v).toLowerCase().replaceAll(' ', '_'))) ?? 'plain';
export function pill(text, tone) { return h('span', { class: `pill ${tone ?? toneOf(text)}` }, words(text)); }

export function toast(msg, sub = '') {
  let host = document.querySelector('.toasts');
  if (!host) document.body.append((host = h('div', { class: 'toasts', 'aria-live': 'polite', role: 'status' })));
  const t = h('div', { class: 'toast' }, h('b', {}, msg), sub ? h('small', {}, sub) : null);
  host.append(t);
  setTimeout(() => t.classList.add('out'), 5000);
  setTimeout(() => t.remove(), 5500);
}

/** A dialog. Actions run in order; one that returns false, or a promise of false, keeps it open. */
export function modal(title, body, actions = [], { wide = false, locked = false } = {}) {
  const lastFocus = document.activeElement;
  let onClose = null;
  const close = () => { if (!wrap.isConnected) return; wrap.remove(); document.removeEventListener('keydown', onKey); lastFocus?.focus?.(); onClose?.(); };
  const onKey = (e) => {
    if ([...document.querySelectorAll('.modal-wrap')].at(-1) !== wrap) return; // only the dialog on top listens
    if (e.key === 'Escape' && !locked) close();
    if (e.key === 'Tab') { // focus trap
      const f = [...wrap.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  const panel = h('div', { class: `modal glass${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('header', {}, h('h2', {}, title), locked ? null : h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => close() }, '✕')),
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('footer', {}, actions.map((a) => h('button', { class: `btn ${a.tone || ''}`, type: 'button', onclick: async () => { if ((await a.run?.()) !== false) close(); } }, a.label))) : null);
  const wrap = h('div', { class: 'modal-wrap', onclick: (e) => e.target === wrap && !locked && close() }, panel);
  document.body.append(wrap);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => (panel.querySelector('.modal-body input, .modal-body select, .modal-body textarea') ?? panel.querySelector('header .icon-btn, footer .btn'))?.focus());
  close.whenClosed = (fn) => { onClose = fn; };
  close.panel = panel;
  return close;
}

/**
 * One labelled input. { name, label, type, options, value, hint, required, min, max, step, rows, placeholder, full }
 * Reading it gives a string, a number (or null when empty), or a boolean, by type.
 */
export function field(f) {
  const id = `f-${f.name}-${(field.n = (field.n ?? 0) + 1)}`;
  const base = { id, name: f.name, required: f.required || null, placeholder: f.placeholder, maxlength: f.maxlength, autocomplete: f.autocomplete ?? 'off' };
  let el;
  if (f.type === 'select') el = h('select', base, f.options.map((o) => (typeof o === 'object' ? o : { value: o, label: words(o) })).map((o) => h('option', { value: o.value ?? '', selected: (o.value ?? '') === (f.value ?? '') || null }, o.label)));
  else if (f.type === 'textarea') el = h('textarea', { ...base, rows: f.rows ?? 3 });
  else el = h('input', { ...base, type: f.type ?? 'text', min: f.min, max: f.max, step: f.step ?? (f.type === 'number' ? 'any' : null), inputmode: f.inputmode, class: f.class });
  if (f.type === 'checkbox') el.checked = !!f.value; else if (f.type !== 'select' && f.value != null) el.value = f.value;
  const err = h('p', { class: 'err', id: `${id}-e`, role: 'alert' });
  el.setAttribute('aria-describedby', err.id);
  const label = h('span', {}, f.label, f.required || f.type === 'checkbox' ? '' : h('span', { class: 'hint' }, ' (optional)'));
  const box = h('label', { class: `field${f.type === 'checkbox' ? ' check' : ''}${f.full ? ' full' : ''}`, for: id }, f.type === 'checkbox' ? [el, label] : [label, el], f.hint ? h('span', { class: 'hint' }, f.hint) : null, err);
  return {
    box, el, name: f.name,
    get value() { return f.type === 'checkbox' ? el.checked : f.type === 'number' ? (el.value === '' ? null : Number(el.value)) : f.type === 'password' ? el.value : el.value.trim(); },
    fail(text) { err.textContent = text ?? ''; el.setAttribute('aria-invalid', String(!!text)); },
    check() { const t = el.checkValidity() ? '' : el.validationMessage; this.fail(t); return !t; },
  };
}
export const REASON = { name: 'reason', label: 'Reason', type: 'textarea', required: true, hint: 'At least 5 characters. Kept in the audit log.', maxlength: 500, full: true };

/**
 * A dialog that saves something. It stays open until the server has said yes, and shows what the server said otherwise.
 * run(values, requestId) does the work. The request ID stays the same while the dialog is open, so pressing twice, or
 * trying again after a lost answer, never does the work twice.
 */
export function ask({ title, intro, fields = [REASON], submit = 'Save', tone = 'primary', run, done, wide }) {
  const list = fields.map(field), requestId = crypto.randomUUID();
  const err = h('p', { class: 'err', role: 'alert' });
  const go = h('button', { class: `btn ${tone}`, type: 'submit' }, submit);
  const form = h('form', { class: 'stack', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const bad = list.filter((f) => !f.check());
    if (bad.length) { bad[0].el.focus(); return; }
    go.disabled = true; go.setAttribute('aria-busy', 'true');
    try {
      const out = await run(Object.fromEntries(list.map((f) => [f.name, f.value])), requestId);
      close(); done?.(out);
    } catch (x) {
      if (x.code !== 'CANCELLED') err.textContent = x.message;
      for (const f of list) f.fail(x.fields?.[f.name]);
    } finally { go.disabled = false; go.removeAttribute('aria-busy'); }
  } }, intro ? h('div', { class: 'notice' }, intro) : null, h('div', { class: `fields${wide ? ' wide' : ''}` }, list.map((f) => f.box)), err,
  h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, 'Cancel'), go));
  const close = modal(title, form, [], { wide });
  return close;
}

// Animated KPI counter
export function counter(value, { prefix = '', suffix = '', dec = 0 } = {}) {
  const el = h('span', { class: 'count', 'data-v': value }, prefix + Number(value).toLocaleString('en-IN', { maximumFractionDigits: dec }) + suffix);
  if (quiet || reduced()) return el;
  requestAnimationFrame(() => {
    const t0 = performance.now(), dur = 1100;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = prefix + (value * e).toLocaleString('en-IN', { maximumFractionDigits: dec, minimumFractionDigits: p < 1 ? 0 : 0 }) + suffix;
      if (p < 1 && el.isConnected) requestAnimationFrame(tick);
      else el.textContent = prefix + Number(value).toLocaleString('en-IN', { maximumFractionDigits: dec }) + suffix;
    };
    requestAnimationFrame(tick);
  });
  return el;
}

export function kpi(label, value, opts = {}) {
  const long = typeof value === 'string' ? value.length > 8 : String(Math.round(value)).length > 6;
  return h('div', { class: 'card glass kpi' + (opts.tone ? ' ' + opts.tone : '') + (long ? ' long' : ''), 'data-reveal': '' },
    h('span', { class: 'kpi-label' }, label),
    h('b', {}, value == null ? '—' : typeof value === 'number' ? counter(value, opts) : value),
    opts.note ? h('small', { class: 'muted' }, opts.note) : null);
}

export function section(title, sub, ...kids) {
  return h('section', { class: 'card glass', 'data-reveal': '' }, h('div', { class: 'sec-head' }, h('div', {}, h('h3', {}, title), sub ? h('p', { class: 'muted small' }, sub) : null)), ...kids);
}

export function empty(title, text, art) {
  return h('div', { class: 'empty' }, art || null, h('b', {}, title), h('p', { class: 'muted small' }, text));
}

/**
 * Data table with search, filters, sorting and pagination.
 * cols: [{ key, label, render?, sort?: (row)=>value }]
 */
export function dataTable({ rows, cols, search = [], filters = [], pageSize = 10, onRow, label = 'Records', emptyText = 'No records match these filters.' }) {
  const st = { q: '', f: {}, sort: null, dir: 1, page: 0 };
  const box = h('div', { class: 'dt' });
  const tools = h('div', { class: 'dt-tools' });
  const q = h('input', { type: 'search', placeholder: 'Search…', 'aria-label': `Search ${label}`, oninput: () => { st.q = q.value.toLowerCase(); st.page = 0; draw(); } });
  if (search.length) tools.append(h('label', { class: 'search' }, q));
  for (const f of filters) {
    const sel = h('select', { 'aria-label': f.label, onchange: () => { st.f[f.key] = sel.value; st.page = 0; draw(); } },
      h('option', { value: '' }, `All ${f.label.toLowerCase()}`), f.options.map((o) => h('option', { value: o }, o)));
    tools.append(sel);
  }
  const count = h('span', { class: 'muted small dt-count' });
  tools.append(count);
  const table = h('table');
  const scroller = h('div', { class: 'dt-scroll', tabindex: '0', role: 'region', 'aria-label': label }, table);
  const pager = h('div', { class: 'dt-pager' });
  box.append(tools, scroller, pager);
  function list() {
    let r = rows();
    if (st.q) r = r.filter((x) => search.some((k) => String(typeof k === 'function' ? k(x) : x[k] ?? '').toLowerCase().includes(st.q)));
    for (const f of filters) if (st.f[f.key]) r = r.filter((x) => String(f.get ? f.get(x) : x[f.key]) === st.f[f.key]);
    if (st.sort) { const c = cols.find((c) => c.key === st.sort); const g = c.sort || ((x) => x[c.key]); r = [...r].sort((a, b) => (g(a) > g(b) ? 1 : g(a) < g(b) ? -1 : 0) * st.dir); }
    return r;
  }
  function draw() {
    const all = list(), pages = Math.max(1, Math.ceil(all.length / pageSize));
    st.page = Math.min(st.page, pages - 1);
    const slice = all.slice(st.page * pageSize, st.page * pageSize + pageSize);
    count.textContent = `${all.length} of ${rows().length}`;
    table.replaceChildren(
      h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col', 'aria-sort': st.sort === c.key ? (st.dir > 0 ? 'ascending' : 'descending') : 'none' },
        c.nosort ? c.label : h('button', { class: 'th-btn', onclick: () => { st.dir = st.sort === c.key ? -st.dir : 1; st.sort = c.key; draw(); } }, c.label, h('span', { class: 'sort-ind', 'aria-hidden': 'true' }, st.sort === c.key ? (st.dir > 0 ? '▲' : '▼') : '↕')))))),
      h('tbody', {}, slice.length ? slice.map((x) => h('tr', onRow ? { tabindex: '0', class: 'clickable', onclick: () => onRow(x), onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRow(x)) } : {},
        cols.map((c) => h('td', { 'data-label': c.label }, c.render ? c.render(x) : x[c.key] ?? '—')))) : h('tr', {}, h('td', { colspan: cols.length }, empty('Nothing here', emptyText)))));
    pager.replaceChildren(
      h('button', { class: 'btn ghost sm', disabled: st.page === 0 || null, onclick: () => { st.page--; draw(); } }, '← Prev'),
      h('span', { class: 'muted small' }, `Page ${st.page + 1} / ${pages}`),
      h('button', { class: 'btn ghost sm', disabled: st.page >= pages - 1 || null, onclick: () => { st.page++; draw(); } }, 'Next →'));
  }
  draw();
  box.redraw = draw;
  return box;
}

// Staggered card reveal
export function reveal(root) {
  const items = [...root.querySelectorAll('[data-reveal]')];
  if (quiet || reduced()) { items.forEach((e) => e.classList.add('in')); return; }
  items.forEach((e, i) => { e.style.setProperty('--d', `${Math.min(i, 12) * 55}ms`); });
  requestAnimationFrame(() => requestAnimationFrame(() => items.forEach((e) => e.classList.add('in'))));
}

export function tabs(items, onChange, current) {
  const bar = h('div', { class: 'tabs', role: 'tablist' });
  const btns = items.map((it, i) => h('button', { role: 'tab', class: 'tab', 'aria-selected': String(it.id === current), tabindex: it.id === current ? '0' : '-1',
    onclick: () => select(it.id), onkeydown: (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { const n = btns[(i + d + btns.length) % btns.length]; n.focus(); n.click(); } } }, it.label));
  function select(id) { btns.forEach((b, i) => { const on = items[i].id === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }); onChange(id); }
  bar.append(...btns);
  return bar;
}
