// Overview, area performance, reports, the vehicle catalogue and VOLT AI.
import * as api from '../api.js';
import { CONNECTOR, emptyArt, isoCity, mascot, vizagMap } from '../art.js';
import { areaChart, bars, donut } from '../charts.js';
import knowledge from '../data/knowledge.json';
import sources from '../data/sources.json';
import { csv, download, print, xlsx } from '../export.js';
import { ask, dataTable, empty, fmtDate, h, inr, kpi, modal, money, num, pill, REASON, section, toast, words } from '../ui.js';
import { button, live, may, period, table } from '../view.js';
import { Volt } from '../volt.js';
import { facts, head } from './people.js';

const dm = (day) => `${day.slice(8)}/${day.slice(5, 7)}`;

/* ================= Overview ================= */
export function overview() {
  return h('div', { class: 'view' },
    h('section', { class: 'hero-banner glass', 'data-reveal': '' },
      h('div', { class: 'hb-copy' }, h('p', { class: 'eyebrow' }, 'Executive overview · Visakhapatnam'), h('h2', { class: 'display' }, 'Emergency charging, ', h('span', { class: 'grad' }, 'one street away.')),
        h('p', { class: 'muted' }, 'Drivers running low, and checked homeowners nearby who can help. Every figure here comes from the live platform.'),
        h('div', { class: 'row' }, may('bookings.read') ? h('a', { class: 'btn primary', href: '#/operations' }, 'See live sessions') : null, h('a', { class: 'btn ghost', href: '#/command' }, 'Open the Vizag map'))),
      h('div', { class: 'hb-art' }, isoCity({ compact: true }))),
    live(() => api.get('/overview'), (o) => {
      const { people: p, chargers: c, sessions: s, cases: k, money: m, trend: t } = o, both = Math.max(0, p.drivers + p.hosts - p.users);
      const failed = s.today.cancelled + s.today.declined + s.today.noShows;
      return h('div', { class: 'stack' },
        h('div', { class: 'grid kpis' },
          kpi('Accounts', p.users, { note: `${num(p.newUsers30)} new in 30 days` }), kpi('Active drivers', p.activeDrivers30, { note: `Booked in 30 days, of ${num(p.drivers)}` }), kpi('Active hosts', p.activeHosts30, { note: `Charged someone in 30 days, of ${num(p.hosts)}` }),
          kpi('Chargers to review', c.submitted, { tone: c.submitted ? 'warn' : '' }), kpi('Charging now', s.live, { tone: 'accent', note: `${num(s.requested)} waiting for a host` }), kpi('Emergency now', s.emergency, { tone: s.emergency ? 'alert' : '' }),
          kpi("Today's bookings", s.today.bookings), kpi('Completed today', s.today.completed, { note: `${num(s.month.completed)} this month` }), kpi('Did not happen today', failed, { note: 'Cancelled, declined or no-show' }),
          kpi('Open support requests', k.tickets, { tone: k.tickets ? 'warn' : '' }), kpi('Open claims', k.claims, { tone: k.claims ? 'warn' : '' }), kpi('Open safety reports', k.incidents, { tone: k.incidents ? 'alert' : '' }),
          kpi('Host compliance', c.compliancePercent == null ? 'No review yet' : `${c.compliancePercent}%`, { note: 'Reviewed chargers in good standing' })),
        m ? [h('h3', {}, 'Money'), h('div', { class: 'grid kpis' },
          kpi("Today's driver payments", money(m.todayPaise)), kpi('This month', money(m.month.grossPaise), { tone: 'accent' }), kpi('NEARVOLT share', money(m.month.commissionPaise), { note: 'This month, taxes included' }), kpi('Host part', money(m.month.hostPaise), { note: 'This month' }), kpi('Refunds', money(m.month.refundPaise), { note: 'This month' }), kpi('Operating costs', money(m.month.expensesPaise), { note: 'This month' }),
          kpi('Net profit', money(m.month.netPaise), { tone: m.month.netPaise < 0 ? 'alert' : 'accent', note: m.month.marginPercent == null ? 'No income this month' : `${m.month.marginPercent}% of the share` }), kpi('Average payment', m.averagePaise == null ? 'None yet' : money(m.averagePaise)), kpi('Payments that worked', m.paymentSuccessPercent == null ? 'None tried' : `${m.paymentSuccessPercent}%`, { note: 'Last 30 days' }))] : null,
        h('div', { class: 'grid two' },
          section('Bookings per day', 'Last 30 days', areaChart({ labels: t.map((d) => dm(d.day)), series: [{ name: 'Bookings', values: t.map((d) => d.bookings) }, { name: 'Completed', values: t.map((d) => d.completed), tone: 'mint' }, { name: 'Emergency', values: t.map((d) => d.emergencies), tone: 'amber' }], ariaLabel: 'Bookings, completed sessions and emergencies per day' })),
          section('Accounts', 'How people use the app', donut([{ label: 'Drivers only', value: Math.max(0, p.drivers - both), tone: 'em' }, { label: 'Hosts only', value: Math.max(0, p.hosts - both), tone: 'mint' }, { label: 'Both', value: both, tone: 'amber' }], { label: 'roles chosen' }))),
        h('div', { class: 'grid two' },
          section('Bookings by area', 'Last 30 days', o.areas.length ? bars(o.areas.map((a) => ({ label: a.name, value: a.bookings })), { ariaLabel: 'Bookings by area' }) : empty('No booking in the last 30 days', '', emptyArt())),
          section('Chargers by state', '', bars([['Open for drivers', c.accepting, 'mint'], ['Approved', c.verified, 'em'], ['Waiting for review', c.submitted, 'amber'], ['Corrections required', c.changes_requested, 'amber'], ['Draft', c.draft, 'em'], ['Suspended', c.suspended, 'amber'], ['Rejected', c.rejected, 'amber']].map(([label, value, tone]) => ({ label, value, tone })), { ariaLabel: 'Chargers by state' }))));
    }));
}

/* ================= Vizag map and areas ================= */
export function command({ id }) {
  let q, view = null;
  const openArea = (a) => modal(a.name, h('div', { class: 'stack' }, facts([['Zone', a.zone], ['Active hosts', num(a.activeHosts)], ['Chargers', num(a.chargers)], ['Open for drivers', num(a.available)], ['Waiting for review', num(a.pending)], ['Charging now', num(a.liveSessions)], ['Bookings', num(a.bookings)], ['Completed', num(a.completed)], a.grossPaise != null && ['Driver payments', money(a.grossPaise)], ['Average price', a.averageRate == null ? 'No charger' : `${inr(a.averageRate, 1)} per kWh`], ['Complaints and safety reports', num(a.complaints)], ['Host compliance', a.compliancePercent == null ? 'No review yet' : `${a.compliancePercent}%`]], true),
    h('p', { class: 'muted small' }, `Bookings, payments and complaints are for ${q.from} to ${q.to}. The rest is as of now.`)));
  const choose = period((p) => { q = p; view?.reload(); });
  const cover = (a) => (a.available ? ['Covered', 'ok'] : a.chargers ? ['Approved, none open', 'warn'] : a.pending ? ['In review', 'warn'] : ['No charger', 'plain']);
  view = live(() => api.get('/areas', q), (d) => {
    if (id) { const a = d.items.find((x) => x.areaId === id); id = null; if (a) openArea(a); }
    const total = (k) => d.items.reduce((n, a) => n + a[k], 0), rows = [...d.items].sort((a, b) => b.bookings - a.bookings || b.chargers - a.chargers || a.name.localeCompare(b.name));
    return h('div', { class: 'stack' }, h('div', { class: 'grid map-grid' },
      section('Service area', 'Every NEARVOLT area. The glow shows where bookings were made.', h('div', { class: 'map-box' }, vizagMap(d.items, { label: 'Map of the Visakhapatnam areas and their chargers', onPin: openArea, pin: (a) => ({ tone: a.liveSessions ? 'live' : a.available ? 'avail' : a.chargers ? 'approved' : a.pending ? 'pending' : 'none', size: a.chargers || a.pending ? 1.3 : 0.7, name: !!(a.chargers || a.bookings), text: `${num(a.chargers)} chargers, ${num(a.available)} open, ${num(a.liveSessions)} charging` }) }),
        h('p', { class: 'map-note' }, 'Pins stand for whole areas, never for a home. The coastline is simplified. Area positions: OpenStreetMap contributors.'))),
      h('div', { class: 'stack' }, section('Now', '', h('div', { class: 'grid kpis mini' }, kpi('Open chargers', total('available'), { tone: 'accent' }), kpi('Approved', total('chargers')), kpi('In review', total('pending'), { tone: total('pending') ? 'warn' : '' }), kpi('Charging', total('liveSessions')))),
        section('Demand', 'Bookings in the chosen period', total('bookings') ? bars(rows.slice(0, 10).filter((a) => a.bookings).map((a) => ({ label: a.name, value: a.bookings })), { ariaLabel: 'Bookings by area' }) : empty('No booking in this period', '', emptyArt())))),
    section('All areas', '', dataTable({ rows: () => rows, label: 'Areas', search: ['name', 'zone'], pageSize: 12, onRow: openArea, filters: [{ key: 'zone', label: 'Zones', options: [...new Set(rows.map((a) => a.zone))] }],
      cols: [{ key: 'name', label: 'Area' }, { key: 'zone', label: 'Zone' }, { key: 'activeHosts', label: 'Hosts' }, { key: 'chargers', label: 'Chargers' }, { key: 'available', label: 'Open' }, { key: 'liveSessions', label: 'Charging' }, { key: 'bookings', label: 'Bookings' }, ...(may('money.read') ? [{ key: 'grossPaise', label: 'Driver payments', render: (a) => money(a.grossPaise) }] : []), { key: 'averageRate', label: 'Average price', render: (a) => (a.averageRate == null ? '—' : inr(a.averageRate, 1)) }, { key: 'complaints', label: 'Complaints' }, { key: 'compliancePercent', label: 'Compliance', render: (a) => (a.compliancePercent == null ? '—' : `${a.compliancePercent}%`) }, { key: 'cover', label: 'Coverage', nosort: true, render: (a) => pill(...cover(a)) }] })));
  });
  return h('div', { class: 'view' }, head('Vizag command centre', 'Visakhapatnam, area by area', 'The same area list as the Android app.'), choose, view);
}

/* ================= Reports ================= */
const REPORTS = [
  ['daily_revenue', 'Daily revenue', 'money.read'], ['monthly_revenue', 'Monthly revenue', 'money.read'], ['profit_loss', 'Profit and loss', 'money.read'], ['bookings', 'Bookings', 'bookings.read'], ['sessions', 'Charging sessions', 'bookings.read'], ['host_earnings', 'Host earnings', 'ledger.read'],
  ['payouts', 'Payouts', 'ledger.read'], ['refunds', 'Refunds', 'ledger.read'], ['coins', 'Coins', 'ledger.read'], ['driver_activity', 'Driver activity', 'users.read'], ['user_growth', 'User growth', 'dashboard.read'], ['area_performance', 'Area performance', 'dashboard.read'], ['vehicle_demand', 'Vehicle demand', 'dashboard.read'],
  ['complaints', 'Complaints', 'cases.read'], ['safety_incidents', 'Safety incidents', 'incidents.read'], ['admin_activity', 'Staff activity', 'audit.read'],
];
export function reports() {
  const mine = REPORTS.filter(([, , p]) => may(p));
  let type = mine[0][0], q, view = null;
  const name = () => mine.find(([t]) => t === type)[1];
  const pick = h('select', { 'aria-label': 'Report', onchange: () => { type = pick.value; view.reload(); } }, mine.map(([t, label]) => h('option', { value: t }, label)));
  const choose = period((p) => { q = p; view?.reload(); });
  const err = h('p', { class: 'err', role: 'alert' });
  const take = async (format) => {
    err.textContent = '';
    try {
      const r = await api.postQuiet('/reports', { type, ...q, format }), file = `nearvolt-${type.replaceAll('_', '-')}-${q.from}-to-${q.to}`;
      if (format === 'csv') download(`${file}.csv`, new Blob([csv(r)], { type: 'text/csv;charset=utf-8' }));
      if (format === 'xlsx') download(`${file}.xlsx`, xlsx(r));
      if (format === 'pdf') print(`NEARVOLT EV: ${name()}`, `${q.from} to ${q.to}. Made ${fmtDate(r.madeAt)}.`, r); else toast('Report downloaded', 'The export is in the audit log.');
    } catch (e) { err.textContent = e.message; }
  };
  view = live(() => api.postQuiet('/reports', { type, ...q, format: 'view' }), (r) => h('div', { class: 'stack' }, r.note ? h('p', { class: 'muted small' }, r.note) : null,
    table({ label: name(), none: 'Nothing in this period.', rows: r.rows.slice(0, 200), cols: r.columns.map((label, i) => ({ label, render: (row) => (typeof row[i] === 'number' ? num(row[i]) : row[i]) })) }), r.rows.length > 200 ? h('p', { class: 'muted small' }, `Showing 200 of ${num(r.rows.length)} rows. The files hold them all.`) : null));
  return h('div', { class: 'view' }, head('Reports', 'Take the figures with you', 'Each download is written to the audit log with your name.'), choose,
    section('Report', '', h('div', { class: 'dt-tools' }, pick, h('span', { class: 'row', style: { marginLeft: 'auto' } }, button(null, 'CSV', () => take('csv')), button(null, 'Excel', () => take('xlsx')), button(null, 'Print or save as PDF', () => take('pdf')))), err, view));
}

/* ================= Vehicle catalogue ================= */
const wheels = (...x) => x.map((cx) => `<circle cx="${cx}" cy="46" r="9" class="ca-wheel"/>`).join('');
// One plain drawing per kind of vehicle. The maker's pictures are not ours to show.
const SHAPES = {
  CAR: `<path d="M10 42 q2-12 16-14 l12-12 q4-5 12-5 h34 q8 0 14 6 l10 10 q18 2 22 10 v7 h-120z" class="ca-body"/><path d="M42 27 l9-9 h16 v9zM71 18h14 q5 0 9 4 l5 5H71z" class="ca-glass"/>${wheels(36, 104)}`,
  SCOOTER: `<path d="M40 40 q0-12 14-14 h20 l4 12 h10 l8-24 h-7 v-4 h13 l8 32 h-6 l-4-14 -4 15 h-42z" class="ca-body"/>${wheels(46, 108)}`,
  BIKE: `<path d="M34 26 h24 l8 5 q4-10 14-10 h10 l-3-7 h-8 v-3 h12 l13 33 h-5 l-7-15 -10 13 h-26 l-12-11 -10 13 h-5 l9-16z" class="ca-body"/>${wheels(36, 104)}`,
  ECYCLE: `<path d="M36 46 L54 24 H90 L104 46 M54 24 L70 46 L90 24 M70 46 H36 M48 18 H60 M54 24 L52 18 M90 24 L87 13 H96" fill="none" stroke="var(--emerald)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 26 h16 v5 h-16z" class="ca-body"/>${wheels(36, 104)}`,
  THREE_WHEELER: `<path d="M22 44 V16 q0-6 6-6 h52 q8 0 13 8 l9 14 q8 2 9 12z" class="ca-body"/><path d="M34 16 h24 v14 h-24zM64 16 h16 q4 0 7 5 l5 9 h-28z" class="ca-glass"/>${wheels(40, 100)}`,
  COMMERCIAL: `<path d="M12 44 V22 h62 v-10 h20 q6 0 9 6 l8 13 q10 2 10 13z" class="ca-body"/><path d="M80 18 h13 q4 0 6 4 l5 9 h-24z" class="ca-glass"/>${wheels(36, 102)}`,
};
const art = (type) => h('span', { class: 'car-art', html: `<svg viewBox="0 0 140 60" aria-hidden="true">${SHAPES[type] ?? SHAPES.CAR}</svg>` });
const TYPES = ['CAR', 'SCOOTER', 'BIKE', 'ECYCLE', 'THREE_WHEELER', 'COMMERCIAL'];
const spec = (v, unit) => (v == null ? h('span', { class: 'unknown' }, 'Not published') : `${v}${unit}`);
function vehicleForm(v) {
  const n = (name, label, max) => ({ name, label, type: 'number', min: 0, max, value: v?.[name] });
  ask({
    title: v ? `Change ${v.brand} ${v.model}` : 'Add a vehicle', submit: v ? 'Save' : 'Add', wide: true, intro: 'Leave a figure empty when the maker has not published it. Never guess one.',
    fields: [{ name: 'type', label: 'Kind of vehicle', type: 'select', options: TYPES, value: v?.type, required: true }, { name: 'kind', label: 'Commercial kind', type: 'select', options: [{ value: '', label: 'Not commercial' }, 'E_CART', 'CARGO_AUTO', 'LOADER', 'E_RICKSHAW', 'PASSENGER_AUTO'], value: v?.kind }, { name: 'brand', label: 'Brand', required: true, value: v?.brand, maxlength: 60 }, { name: 'model', label: 'Model', required: true, value: v?.model, maxlength: 80 }, { name: 'variant', label: 'Variant', value: v?.variant, maxlength: 80 },
      { name: 'connector', label: 'Connector', type: 'select', options: Object.entries(CONNECTOR).map(([value, label]) => ({ value, label })), value: v?.connector, required: true }, n('batteryKwh', 'Battery in kWh', 300), { ...n('claimedRangeKm', 'Claimed range in km', 2000), step: 1 }, { name: 'rangeStandard', label: 'Range measured by', value: v?.rangeStandard, maxlength: 120 }, n('acKw', 'Highest AC power in kW', 50), n('dcKw', 'Highest DC power in kW', 1000),
      { name: 'chargeTime', label: 'Charging time', value: v?.chargeTime, maxlength: 160 }, { name: 'chargingNote', label: 'Charging note', value: v?.chargingNote, maxlength: 400, full: true }, { name: 'specSource', label: 'Where the figures come from', required: true, value: v?.specSource, maxlength: 300, full: true }, { name: 'imageUrl', label: 'Picture address (https)', type: 'url', value: v?.imageUrl, maxlength: 500 }, { name: 'imageCredit', label: 'Picture by, and licence', value: v?.imageCredit, maxlength: 300 }, { name: 'active', label: 'Show in the app', type: 'checkbox', value: v?.active ?? true }, REASON],
    run: (x) => { const body = { ...x, kind: x.kind || null, imageUrl: x.imageUrl || null }; return v ? api.put(`/catalogue/${v.id}`, body) : api.post('/catalogue', body); }, done: () => toast('Catalogue saved', 'New versions of the app read this list from the server.'),
  });
}
const vehicle = (v) => modal(`${v.brand} ${v.model}`, h('div', { class: 'detail stack' }, h('div', { class: 'row' }, pill(v.active ? 'Active' : 'Switched off', v.active ? 'ok' : 'plain'), h('span', {}, v.variant)), facts([['Kind', words(v.type)], ['Battery', spec(v.batteryKwh, ' kWh')], ['Claimed range', spec(v.claimedRangeKm, ` km ${v.rangeStandard ? `(${v.rangeStandard})` : ''}`)], ['Connector', CONNECTOR[v.connector] ?? v.connector], ['AC power', spec(v.acKw, ' kW')], ['DC power', spec(v.dcKw, ' kW')], ['Charging time', v.chargeTime || 'Not published'], ['Note', v.chargingNote || 'None'], ['Source', v.specSource || 'Not recorded'], ['Picture', v.imageCredit || v.image?.credit || 'None'], ['Changed here', v.changedAt ? fmtDate(v.changedAt) : 'Never']])),
  may('catalogue.write') ? [{ label: 'Change', tone: 'primary', run: () => { setTimeout(() => vehicleForm(v)); } }] : []);
export function catalogue() {
  const f = { q: '', type: '', brand: '', active: '' };
  return h('div', { class: 'view' }, head('EV catalogue', 'Vehicles drivers can choose', 'The list that ships with the Android app, with changes made here on top.', button('catalogue.write', 'Add a vehicle', () => vehicleForm(null), 'primary')),
    live(() => api.get('/catalogue'), (d) => {
      const grid = h('div', { class: 'veh-grid' }), count = h('span', { class: 'muted small dt-count' });
      const draw = () => {
        const list = d.items.filter((v) => (!f.type || v.type === f.type) && (!f.brand || v.brand === f.brand) && (!f.active || String(v.active) === f.active) && `${v.brand} ${v.model} ${v.variant ?? ''}`.toLowerCase().includes(f.q));
        count.textContent = `${list.length} of ${d.items.length}`;
        grid.replaceChildren(...(list.length ? list.map((v) => h('button', { class: 'veh-card glass', type: 'button', onclick: () => vehicle(v) }, art(v.type), h('b', {}, `${v.brand} ${v.model}`), h('span', { class: 'muted small' }, v.variant || words(v.type)), v.active ? null : h('span', {}, pill('Switched off', 'plain')), h('dl', { class: 'mini-spec' }, h('dt', {}, 'Battery'), h('dd', {}, spec(v.batteryKwh, ' kWh')), h('dt', {}, 'AC'), h('dd', {}, spec(v.acKw, ' kW')), h('dt', {}, 'Range'), h('dd', {}, spec(v.claimedRangeKm, ' km'))))) : [empty('No vehicle matches', 'Clear the filters to see them all.', emptyArt())]));
      };
      const sel = (key, label, options) => { const s = h('select', { 'aria-label': label, onchange: () => { f[key] = s.value; draw(); } }, h('option', { value: '' }, `${label}: all`), options.map(([value, text]) => h('option', { value, selected: f[key] === value || null }, text))); return s; };
      const q = h('input', { type: 'search', placeholder: 'Search brand, model or variant', 'aria-label': 'Search the catalogue', value: f.q, oninput: () => { f.q = q.value.toLowerCase(); draw(); } });
      draw();
      return h('div', { class: 'stack' }, h('div', { class: 'grid kpis' }, kpi('Vehicles', d.items.length), kpi('Shown in the app', d.items.filter((v) => v.active).length, { tone: 'accent' }), kpi('Brands', new Set(d.items.map((v) => v.brand)).size), kpi('Changed here', d.items.filter((v) => v.changedAt).length)),
        section('Vehicles', 'Select one for its full details', h('div', { class: 'dt-tools' }, h('span', { class: 'search' }, q), sel('type', 'Kind', TYPES.map((t) => [t, words(t)])), sel('brand', 'Brand', [...new Set(d.items.map((v) => v.brand))].sort().map((b) => [b, b])), sel('active', 'State', [['true', 'Shown'], ['false', 'Switched off']]), count), grid));
    }));
}

/* ================= VOLT AI ================= */
const engine = new Volt(knowledge, sources);
export function volt() {
  let ctx = { vehicle: {}, calculation: {} };
  const thread = h('div', { class: 'thread', 'aria-live': 'polite' }, h('div', { class: 'msg bot' }, h('p', {}, `Hello, I am VOLT AI. I answer from ${knowledge.length} checked facts and a few calculators. I cannot see accounts or change anything.`)));
  const input = h('textarea', { class: 'composer-input', rows: 2, maxlength: 1200, placeholder: 'Ask about charging safety, battery care or charging time…', 'aria-label': 'Ask VOLT AI' });
  const send = () => {
    const q = input.value.trim(); if (!q) return;
    thread.append(h('div', { class: 'msg me' }, h('p', {}, q)));
    const r = engine.respond(q, ctx); ctx = r.context;
    thread.append(h('div', { class: `msg bot${r.intent === 'emergency' ? ' danger' : r.intent === 'safety' ? ' warn' : ''}` }, h('p', {}, r.text), h('div', { class: 'msg-meta' }, r.sourceIds.map((s) => (sources[s] ? h('a', { href: sources[s].url, target: '_blank', rel: 'noopener noreferrer' }, sources[s].title) : null)))));
    input.value = ''; thread.scrollTop = thread.scrollHeight;
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  const chip = (label, q) => h('button', { class: 'cchip', type: 'button', onclick: () => { input.value = q; send(); } }, label);
  const composer = h('form', { class: 'composer glass', onsubmit: (e) => { e.preventDefault(); send(); } }, input, h('div', { class: 'composer-tools' },
    h('div', { class: 'cchips' }, chip('Driver safety', 'Is it safe to charge in the rain?'), chip('Host safety', 'Can I use an extension cord for charging?'), chip('Charging time', 'calculate charging time for 40 kWh from 20% to 80% at 7.2 kW')),
    h('div', { class: 'composer-right' }, h('span', { class: 'model' }, 'Runs in this browser'), h('button', { class: 'send', type: 'submit', 'aria-label': 'Send question' }, h('span', { html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 4l7 7-1.4 1.4L13 7.8V20h-2V7.8l-4.6 4.6L5 11z"/></svg>' })))));
  return h('div', { class: 'view' }, head('VOLT AI', 'EV answers for staff', 'Fixed rules and checked facts, not a generative model. Useful while answering drivers and hosts.'),
    h('div', { class: 'grid volt-grid' }, h('section', { class: 'card glass volt-stage', 'data-reveal': '' }, h('div', { class: 'volt-mascot' }, mascot(120, 'idle')), thread, composer),
      section('What comes first', 'Checked before any fact is looked up', h('ol', { class: 'steps' }, ['Emergency words: move away and call 112. It never calls by itself.', 'Unsafe wiring: it refuses and sends the person to an electrician.', 'Questions about passwords or codes: it refuses.', 'Then greetings, low battery, compatibility, calculators and facts.'].map((t) => h('li', {}, t))))),
    section('Knowledge', 'The facts VOLT AI answers from', dataTable({ rows: () => knowledge, label: 'Knowledge', search: ['id', 'answer', (k) => k.patterns.join(' ')], filters: [{ key: 'category', label: 'Categories', options: [...new Set(knowledge.map((k) => k.category))].sort() }, { key: 'safety', label: 'Safety levels', options: ['general', 'caution', 'critical'] }], pageSize: 8,
      cols: [{ key: 'id', label: 'ID' }, { key: 'category', label: 'Category', render: (k) => words(k.category) }, { key: 'answer', label: 'Answer', render: (k) => h('span', { class: 'clamp' }, k.answer) }, { key: 'safety', label: 'Safety', render: (k) => pill(k.safety, k.safety === 'critical' ? 'bad' : k.safety === 'caution' ? 'warn' : 'ok') }, { key: 'source', label: 'Source', render: (k) => sources[k.source]?.title || k.source }] })));
}
