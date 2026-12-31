// Pieces every screen uses: a box that loads and stays current, tables that page on the server, period choice and permissions.
import * as api from './api.js';
import { emptyArt } from './art.js';
import { addDays, empty, fmtTime, h, quietly, reveal, today, words } from './ui.js';

export const me = { session: null };
export const may = (p) => !!me.session?.permissions.includes(p);
/** A button that exists only for people whose role includes the work. The server refuses everyone else in any case. */
export const button = (p, label, run, tone = 'ghost') => (!p || may(p) ? h('button', { class: `btn ${tone} sm`, type: 'button', onclick: run }, label) : null);

const boxes = new Set();
document.addEventListener('nv:changed', () => { for (const b of boxes) if (b.isConnected) b.refresh(); else if (b.dataset.seen) boxes.delete(b); });

/**
 * Shows what load() gives, through render(). Reads again whenever something was saved. When reading fails it says so:
 * with older data on screen it keeps that and names its age, otherwise it shows the error and a way to try again.
 */
export function live(load, render, { once = false } = {}) {
  const box = h('div', { class: 'live', 'aria-busy': 'true' }, h('div', { class: 'skel', 'aria-label': 'Loading' }, h('i'), h('i'), h('i')));
  let shown = null, run = 0, waiting = false;
  const strip = h('div', { class: 'notice warn stale', role: 'status', hidden: true });
  async function read(again) {
    const mine = ++run;
    box.setAttribute('aria-busy', 'true');
    try {
      const data = await load();
      if (mine !== run) return;
      const same = shown && JSON.stringify(data) === shown.text;
      const first = !shown;
      shown = { at: new Date().toISOString(), text: JSON.stringify(data) };
      strip.hidden = true;
      if (!same || !again) {
        const at = box.querySelector('.dt-scroll')?.scrollLeft ?? 0;
        const out = first ? render(data) : quietly(() => render(data));
        box.replaceChildren(strip, ...[out].flat().filter(Boolean));
        first ? reveal(box) : quietly(() => reveal(box));
        const sc = box.querySelector('.dt-scroll'); if (sc && at) sc.scrollLeft = at;
      }
    } catch (e) {
      if (mine !== run || e.code === 'UNAUTHENTICATED') return;
      const retry = h('button', { class: 'btn sm', type: 'button', onclick: () => read(true) }, 'Try again');
      if (shown) { strip.replaceChildren(h('div', { class: 'row' }, `Could not read newer data: ${e.message} This is from ${fmtTime(shown.at)}.`, retry)); strip.hidden = false; }
      else box.replaceChildren(h('div', { class: 'card glass err-state stack', role: 'alert' }, h('b', {}, 'This could not be loaded.'), h('p', { class: 'muted' }, e.message, e.requestId ? ` Request ${e.requestId}.` : ''), h('div', {}, retry)));
    } finally { if (mine === run) box.setAttribute('aria-busy', 'false'); }
  }
  // Redrawing under someone's fingers would lose what they type or the menu they have open.
  box.refresh = () => {
    if (once) return;
    if (box.contains(document.activeElement) && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) {
      if (!waiting) { waiting = true; document.activeElement.addEventListener('blur', () => { waiting = false; void read(true); }, { once: true }); }
      return;
    }
    void read(true);
  };
  box.reload = () => read(false);
  boxes.add(box);
  requestAnimationFrame(() => { box.dataset.seen = '1'; });
  void read(false);
  return box;
}

/** Rows as a table. cols: [{ label, render(row) }] */
export function table({ rows, cols, onRow, label, none = 'Nothing here yet.' }) {
  const body = rows.length
    ? rows.map((x) => h('tr', onRow ? { tabindex: '0', class: 'clickable', onclick: (e) => !e.target.closest('a,button') && onRow(x), onkeydown: (e) => e.key === 'Enter' && e.target.tagName === 'TR' && onRow(x) } : {}, cols.map((c) => h('td', { 'data-label': c.label }, c.render(x) ?? '—'))))
    : [h('tr', {}, h('td', { colspan: cols.length }, empty(none, '', emptyArt())))];
  return h('div', { class: 'dt-scroll', tabindex: '0', role: 'region', 'aria-label': label }, h('table', {}, h('thead', {}, h('tr', {}, cols.map((c) => h('th', { scope: 'col' }, c.label)))), h('tbody', {}, body)));
}

/**
 * A list the server searches, filters and pages. filters: [{ name, label, options:[value|{value,label}], type }]
 * type 'date', 'number' and 'search' make inputs. "Next" follows the server's own page mark.
 */
export function pages({ path, filters = [], cols, onRow, label, none, start = {}, size = 25, fixed = {}, convert = (x) => x }) {
  const q = { ...start };
  let marks = [null];
  const box = live(() => api.get(path, { ...fixed, ...convert(q), limit: size, cursor: marks.at(-1) }), (d) => [
    table({ rows: d.items, cols, onRow, label, none: none ?? 'Nothing matches.' }),
    h('div', { class: 'dt-pager' },
      h('button', { class: 'btn ghost sm', type: 'button', disabled: marks.length === 1 || null, onclick: () => { marks.pop(); box.reload(); } }, '← Newer'),
      h('span', { class: 'muted small' }, `Page ${marks.length} · ${d.items.length} shown`),
      h('button', { class: 'btn ghost sm', type: 'button', disabled: !d.cursor || null, onclick: () => { marks.push(d.cursor); box.reload(); } }, 'Older →')),
  ]);
  let wait;
  const set = (name, v) => { if ((q[name] ?? '') === v) return; q[name] = v; marks = [null]; box.reload(); };
  const tools = filters.length ? h('div', { class: 'dt-tools' }, filters.map((f) => {
    if (f.options) {
      const s = h('select', { 'aria-label': f.label, onchange: () => set(f.name, s.value) }, h('option', { value: '' }, `${f.label}: all`), f.options.map((o) => (typeof o === 'object' ? o : { value: o, label: words(o) })).map((o) => h('option', { value: o.value, selected: String(q[f.name] ?? '') === o.value || null }, o.label)));
      return s;
    }
    const i = h('input', { type: f.type ?? 'search', placeholder: f.label, 'aria-label': f.label, title: f.label, value: q[f.name] ?? null, min: f.min, oninput: () => { clearTimeout(wait); wait = setTimeout(() => set(f.name, i.value.trim()), f.type === 'date' ? 0 : 400); } });
    return f.type && f.type !== 'search' ? i : h('span', { class: 'search' }, i);
  })) : null;
  return h('div', { class: 'dt' }, tools, box);
}

const yearStart = (d) => (d.slice(5, 7) >= '04' ? `${d.slice(0, 4)}-04-01` : `${Number(d.slice(0, 4)) - 1}-04-01`);
const PERIODS = [['today', 'Today', () => today()], ['7', 'Last 7 days', () => addDays(today(), -6)], ['30', 'Last 30 days', () => addDays(today(), -29)], ['90', 'Last 90 days', () => addDays(today(), -89)], ['fy', 'This financial year', () => yearStart(today())], ['custom', 'Choose dates', null]];
/** Calls onChange({ from, to }) now and on each valid change. */
export function period(onChange, chosen = '30') {
  const from = h('input', { type: 'date', 'aria-label': 'From', max: today() }), to = h('input', { type: 'date', 'aria-label': 'To', max: today() });
  const custom = h('span', { class: 'period', hidden: true }, from, h('span', { class: 'muted' }, 'to'), to);
  const err = h('span', { class: 'err', role: 'alert' });
  const own = () => { err.textContent = ''; if (!from.value || !to.value) return; if (from.value > to.value) { err.textContent = 'The start is after the end.'; return; } if (Date.parse(to.value) - Date.parse(from.value) >= 400 * 864e5) { err.textContent = 'Choose at most 400 days.'; return; } onChange({ from: from.value, to: to.value }); };
  from.addEventListener('change', own); to.addEventListener('change', own);
  const chips = PERIODS.map(([id, label, start]) => h('button', { class: 'chip', type: 'button', 'data-id': id, 'aria-pressed': String(id === chosen), onclick: () => pick(id, start) }, label));
  function pick(id, start) {
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.id === id)));
    custom.style.display = start ? 'none' : ''; custom.hidden = !!start; err.textContent = '';
    if (start) { from.value = start(); to.value = today(); onChange({ from: from.value, to: to.value }); }
  }
  custom.style.display = 'none';
  const p = PERIODS.find(([id]) => id === chosen);
  from.value = p[2](); to.value = today();
  onChange({ from: from.value, to: to.value });
  return h('div', { class: 'period', role: 'group', 'aria-label': 'Period' }, chips, custom, err);
}

let areas = null;
/** The area list, from the server, for filters. Kept while the page is open. */
export async function areaOptions() {
  areas ??= api.get('/areas', { from: today(), to: today() }).then((r) => r.items.map((a) => ({ value: a.areaId, label: a.name })).sort((a, b) => a.label.localeCompare(b.label)));
  areas.catch(() => { areas = null; });
  return areas;
}
export const forget = () => { areas = null; boxes.clear(); };

const show = (v) => (v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
/** What changed, one line per field. */
export function diff(before, after) {
  if (before == null && after == null) return null;
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].filter((k) => show(before?.[k]) !== show(after?.[k]));
  return h('span', { class: 'diff' }, keys.slice(0, 12).map((k) => h('span', { style: { display: 'block' } }, `${words(k.replace(/([A-Z])/g, '_$1'))}: `, before ? [h('code', {}, show(before[k])), ' → '] : null, h('code', {}, show(after?.[k])))));
}
