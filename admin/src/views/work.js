// Live sessions, bookings, and the three kinds of case: support requests, claims and safety reports.
import * as api from '../api.js';
import { CONNECTOR, emptyArt, roleArt } from '../art.js';
import { ask, empty, fmtDate, h, inr, kpi, modal, money, pill, REASON, section, tabs, toast, words } from '../ui.js';
import { areaOptions, button, live, may, me, pages } from '../view.js';
import { openPayment } from './money.js';
import { facts, head, history, link, openHost, openUser } from './people.js';

const STATES = ['requested', 'accepted', 'arrived', 'charging', 'completed', 'cancelled', 'declined', 'no_show', 'expired', 'disputed', 'under_review'];
const LANES = [['requested', 'Requested'], ['accepted', 'Accepted'], ['arrived', 'Arrived'], ['charging', 'Charging']];
const person = (id, name) => (id === 'deleted' ? 'Deleted account' : may('users.read') ? link(name, () => openUser(id)) : name);
const minutes = (n) => (n == null ? '—' : n < 60 ? `${n} min` : `${Math.floor(n / 60)} h ${n % 60} min`);

/* ================= Live sessions and bookings ================= */
export function operations({ id }) {
  if (id) queueMicrotask(() => openBooking(id));
  const counts = live(() => api.get('/sessions/live'), (d) => {
    const n = (s) => d.items.filter((x) => x.state === s).length;
    return h('div', { class: 'grid kpis' }, kpi('Waiting for the host', n('requested'), { tone: n('requested') ? 'warn' : '' }), kpi('Accepted', n('accepted')), kpi('Arrived', n('arrived')), kpi('Charging now', n('charging'), { tone: 'accent' }), kpi('Emergency', d.items.filter((x) => x.emergency).length, { tone: d.items.some((x) => x.emergency) ? 'alert' : '' }));
  });
  const card = (x) => h('button', { class: `op-card${x.emergency ? ' emerg' : ''}`, type: 'button', onclick: () => openBooking(x.id) }, h('b', {}, x.driver ?? 'Driver'), h('span', {}, `${x.listing}`), h('small', { class: 'muted' }, `${x.area} · ${x.vehicle}`),
    h('small', { class: 'muted' }, x.state === 'charging' ? `Charging for ${minutes(x.minutes)}` : `Starts ${fmtDate(x.startAt)}`), h('span', { class: 'row tight' }, x.emergency ? pill('Emergency') : null, x.flag ? pill(x.flag) : null));
  const board = () => live(() => api.get('/sessions/live'), (d) => (d.items.length
    ? h('div', { class: 'board live', tabindex: '0', role: 'region', 'aria-label': 'Open bookings by stage' }, LANES.map(([k, label]) => { const items = d.items.filter((x) => x.state === k); return h('div', { class: `lane ${k}` }, h('header', {}, h('span', {}, label), h('b', {}, items.length)), h('div', { class: 'lane-body' }, items.length ? items.map(card) : h('p', { class: 'muted small' }, 'None'))); }))
    : empty('No booking is open right now', 'New requests appear here by themselves.', emptyArt())));
  const list = async () => pages({
    path: '/bookings', label: 'Bookings', onRow: (x) => openBooking(x.id), none: 'No booking matches.',
    filters: [{ name: 'q', label: 'Search driver, host, vehicle or ID' }, { name: 'state', label: 'State', options: STATES }, { name: 'areaId', label: 'Area', options: await areaOptions() }, { name: 'emergency', label: 'Type', options: [{ value: 'true', label: 'Emergency' }, { value: 'false', label: 'Planned' }] }, { name: 'from', label: 'Made from', type: 'date' }, { name: 'to', label: 'Made until', type: 'date' }],
    cols: [
      { label: 'Start', render: (b) => fmtDate(b.startAt) }, { label: 'Driver', render: (b) => b.driver }, { label: 'Host', render: (b) => b.host }, { label: 'Area', render: (b) => b.area }, { label: 'Vehicle', render: (b) => b.vehicle }, { label: 'Price', render: (b) => `${inr(b.ratePerKwh)}/kWh` },
      { label: 'Energy', render: (b) => (b.energyKwh == null ? '—' : `${b.energyKwh} kWh`) }, { label: 'Bill', render: (b) => (b.amountPaise == null ? '—' : money(b.amountPaise)) }, { label: 'Paid', render: (b) => (b.status !== 'completed' ? '—' : pill(b.paid ? 'Yes' : 'No', b.paid ? 'ok' : 'warn')) },
      { label: 'State', render: (b) => h('span', { class: 'row tight' }, pill(b.state), b.emergency ? pill('Emergency') : null) },
    ],
  });
  const body = h('div');
  const show = async (t) => body.replaceChildren(t === 'board' ? board() : await list().catch((e) => h('p', { class: 'err' }, e.message)));
  void show(id ? 'table' : 'board');
  return h('div', { class: 'view' }, head('Charging operations', 'Live sessions and bookings', 'Chargers have no meter link, so energy is known only when the host enters the meter reading at the end.'), counts,
    section('Bookings', '', tabs([{ id: 'board', label: 'Live board' }, { id: 'table', label: 'All bookings' }], show, id ? 'table' : 'board'), body),
    h('div', { class: 'grid two' }, section('Driver journey', 'In the Android app', roleArt('driver')), section('Host journey', 'In the Android app', roleArt('host'))));
}

const STAGES = [['requested', 'Requested'], ['accepted', 'Accepted'], ['arrived', 'Arrived'], ['charging', 'Charging'], ['completed', 'Completed']];
function lifecycle(b) {
  const now = b.startedAt ? (b.completedAt ? 4 : 3) : STAGES.findIndex(([k]) => k === b.state);
  const over = ['cancelled', 'declined', 'no_show', 'expired'].includes(b.state);
  return h('ol', { class: 'lifecycle', 'data-term': over ? 'cancelled' : null }, STAGES.map(([, label], i) => h('li', { class: over ? '' : i < now ? 'done' : i === now ? 'now' : '' }, h('span', { class: 'lc-dot' }), label)));
}
export function openBooking(id) {
  modal('Booking', live(() => api.get(`/bookings/${encodeURIComponent(id)}`), (b) => h('div', { class: 'detail stack' },
    h('div', { class: 'row' }, h('h3', {}, b.listing), pill(b.state), b.emergency ? pill('Emergency') : null), lifecycle(b),
    ['requested', 'accepted'].includes(b.status) ? h('div', { class: 'row' }, button('bookings.write', 'Cancel booking', () => ask({
      title: 'Cancel this booking', intro: 'Nobody is charged. The driver and the host both see your reason.', submit: 'Cancel booking', tone: 'danger', fields: [REASON], run: (v) => api.post(`/bookings/${b.id}/cancel`, v), done: () => toast('Booking cancelled', 'Both people have been told.'),
    }), 'danger')) : null,
    facts([
      ['Booking ID', h('span', { class: 'secret small' }, b.id)], ['Area', b.area], ['Driver', person(b.driverId, b.driver)], ['Host', person(b.hostId, b.host)], ['Charger', may('hosts.read') ? link(b.listing, () => openHost(b.listingId)) : b.listing], ['Vehicle', b.vehicle],
      ['Connector', `${CONNECTOR[b.connector] ?? b.connector}, ${b.powerKw} kW`], ['Booked time', `${fmtDate(b.startAt)} to ${fmtDate(b.endAt)}`], ['Charging started', fmtDate(b.startedAt)], ['Charging ended', fmtDate(b.completedAt)], ['Charging time', minutes(b.minutes)], ['Price', `${inr(b.ratePerKwh)} per kWh`],
      ['Energy', b.energyKwh == null ? `Not entered yet (${b.energyEstimateKwh} kWh planned)` : `${b.energyKwh} kWh`], ['Bill', b.amountPaise == null ? `Not made yet (about ${money(b.estimatePaise)})` : money(b.amountPaise)], ['Paid', b.status === 'completed' ? (b.paid ? 'Yes' : 'No') : '—'], ['Rating', b.rating ? `${b.rating.stars} of 5${b.rating.comment ? `: ${b.rating.comment}` : ''}` : 'None'],
    ], true),
    b.payment ? [h('h4', {}, 'Payment'), facts([['Status', pill(b.payment.status)], ['Method', b.payment.method ? words(b.payment.method) : 'Not known'], ['Refunded', money(b.payment.refundedPaise)], ['Coins earned', b.payment.coins], may('ledger.read') && ['Details', link('Open the transaction', () => openPayment(b.payment.id))]], true)] : null,
    b.cases.length ? [h('h4', {}, 'Cases'), h('ul', { class: 'docs' }, b.cases.map((c) => h('li', {}, may('cases.read') ? link(`${words(c.kind)}: ${words(c.title)}`, () => openCase(c.kind, c.id)) : `${words(c.kind)}: ${words(c.title)}`, pill(c.status))))] : null,
    h('h4', {}, 'History'), history(b.history))), [], { wide: true });
}

/* ================= Cases ================= */
const KINDS = [['ticket', 'Support requests', 'cases.read'], ['claim', 'Claims', 'cases.read'], ['incident', 'Safety reports', 'incidents.read']];
export function cases({ id, sub }) {
  const mine = KINDS.filter(([, , p]) => may(p)), first = mine.some(([k]) => k === id) ? id : mine[0][0];
  if (id && sub) queueMicrotask(() => openCase(id, sub));
  const body = h('div');
  const show = (kind) => body.replaceChildren(pages({
    path: '/cases', fixed: { kind }, start: { open: 'true' }, label: KINDS.find(([k]) => k === kind)[1], none: 'No case here.', onRow: (c) => openCase(kind, c.id),
    filters: [{ name: 'q', label: 'Search text or ID' }, { name: 'open', label: 'Show', options: [{ value: 'true', label: 'Open only' }, { value: 'false', label: 'Open and closed' }] }],
    cols: [{ label: 'Received', render: (c) => fmtDate(c.createdAt) }, { label: 'About', render: (c) => h('b', {}, words(c.type)) }, { label: 'From', render: (c) => c.user }, { label: 'Host', render: (c) => c.host }, { label: 'What they wrote', render: (c) => h('span', { class: 'clamp' }, c.text) },
      { label: 'Priority', render: (c) => pill(c.priority) }, { label: 'Assigned', render: (c) => (c.assignee ? (c.assignee === me.session.uid ? 'You' : 'Someone') : 'Nobody') }, { label: 'Status', render: (c) => pill(c.status) }],
  }));
  show(first);
  return h('div', { class: 'view' }, head('Support, claims and safety', 'Every case, with who is dealing with it', 'Answers go to the person as an alert in the app. Notes stay with staff.'), section('Cases', '', tabs(mine.map(([k, label]) => ({ id: k, label })), show, first), body));
}

const ANSWERS = {
  ticket: { label: 'Answer', ask: (c) => ({ title: 'Answer this request', submit: 'Send answer', fields: [{ name: 'message', label: 'Your answer', type: 'textarea', rows: 5, required: true, maxlength: 1000, hint: 'The person gets this in the app.' }, { name: 'close', label: 'Close the request', type: 'checkbox' }], run: (v) => api.post(`/support/tickets/${c.id}`, v) }) },
  claim: { label: 'Decide', ask: (c) => ({ title: 'Update this claim', submit: 'Save', intro: 'Sessions with an open claim are kept out of payouts until the claim is closed.', fields: [{ name: 'status', label: 'Decision', type: 'select', required: true, options: ['in_review', 'resolved', 'rejected'], value: 'in_review' }, { name: 'note', label: 'Note to the person', type: 'textarea', required: true, maxlength: 500 }], run: (v) => api.post(`/claims/${c.id}`, v) }) },
  incident: { label: 'Update', ask: (c) => ({ title: 'Update this safety report', submit: 'Save', fields: [{ name: 'status', label: 'Status', type: 'select', required: true, options: ['in_review', 'resolved'], value: 'in_review' }, { name: 'note', label: 'Note to the person who reported it', type: 'textarea', required: true, maxlength: 500 }], run: (v) => api.post(`/incidents/${c.id}`, v) }) },
};
const OVER = ['closed', 'resolved', 'rejected'];
export function openCase(kind, id) {
  const write = kind === 'incident' ? 'incidents.write' : 'cases.write';
  // Names for the notes and the assignee. Without them, IDs are shown.
  const staff = may('cases.write') ? api.get('/staff').then((r) => r.items, () => []) : Promise.resolve([]);
  modal(KINDS.find(([k]) => k === kind)?.[1] ?? 'Case', live(async () => ({ c: await api.get(`/cases/${encodeURIComponent(id)}`, { kind }), staff: await staff }), ({ c, staff: people }) => {
    const name = (uid) => people.find((p) => p.id === uid)?.name ?? uid;
    const change = (what) => api.post(`/cases/${c.id}?kind=${kind}`, what);
    return h('div', { class: 'detail stack' },
      h('div', { class: 'row' }, h('h3', {}, words(c.type)), pill(c.status), pill(c.priority)),
      h('div', { class: 'row' },
        OVER.includes(c.status) ? null : button(write, ANSWERS[kind].label, () => ask({ ...ANSWERS[kind].ask(c), done: () => toast('Saved', 'The person has been told.') }), 'primary'),
        button(write, 'Assign', () => ask({ title: 'Assign this case', submit: 'Assign', fields: [{ name: 'assignee', label: 'Staff member', type: 'select', value: c.assignee ?? me.session.uid, options: [{ value: '', label: 'Nobody' }, ...people.map((p) => ({ value: p.id, label: `${p.name} (${words(p.role)})` }))] }], run: (v) => change({ assignee: v.assignee || null }), done: () => toast('Assigned') })),
        button(write, 'Priority', () => ask({ title: 'Set the priority', submit: 'Save', fields: [{ name: 'priority', label: 'Priority', type: 'select', value: c.priority, options: ['low', 'medium', 'high'] }], run: change, done: () => toast('Priority saved') })),
        button(write, 'Add a staff note', () => ask({ title: 'Add a staff note', intro: 'Only staff see this.', submit: 'Add', fields: [{ name: 'note', label: 'Note', type: 'textarea', required: true, maxlength: 1000 }], run: change, done: () => toast('Note added') }))),
      facts([['Case ID', h('span', { class: 'secret small' }, c.id)], ['From', person(c.userId, c.user)], ['Host', c.hostId ? person(c.hostId, c.host) : 'None'], ['Booking', c.bookingId ? link('Open the booking', () => openBooking(c.bookingId)) : 'None'], ['Assigned to', c.assignee ? name(c.assignee) : 'Nobody'], ['Received', fmtDate(c.createdAt)], ['Closed', c.resolvedAt ? fmtDate(c.resolvedAt) : OVER.includes(c.status) ? fmtDate(c.updatedAt) : 'Not yet']], true),
      h('h4', {}, 'What they wrote'), h('div', { class: 'chat' }, h('p', {}, c.text)),
      c.transcript.length ? h('details', {}, h('summary', {}, 'Chat with the assistant before this'), h('div', { class: 'chat' }, c.transcript.map((m) => h('p', { class: m.role === 'user' ? '' : 'mine' }, m.text)))) : null,
      c.replies.length ? [h('h4', {}, 'Messages'), h('div', { class: 'chat' }, c.replies.map((r) => h('p', { class: r.from === 'support' ? 'mine' : '' }, r.text, h('small', { class: 'muted', style: { display: 'block' } }, fmtDate(r.at)))))] : c.answer ? [h('h4', {}, 'Answer'), h('div', { class: 'chat' }, h('p', { class: 'mine' }, c.answer))] : null,
      h('h4', {}, 'Staff notes'), c.staff.notes.length ? h('ul', { class: 'feed' }, c.staff.notes.map((n) => h('li', {}, h('span', {}, n.text), h('span', { class: 'muted small' }, `${name(n.by)} · ${fmtDate(n.at)}`)))) : h('p', { class: 'muted small' }, 'No note yet.'),
      h('p', { class: 'muted small' }, 'The app does not take photos or files as evidence yet.'),
      h('h4', {}, 'History'), history(c.history));
  }), [], { wide: true });
}
