// Host applications and chargers, and every account.
import * as api from '../api.js';
import { CONNECTOR, connector } from '../art.js';
import { ask, fmtDate, h, inr, modal, money, num, pill, REASON, section, tabs, toast, words } from '../ui.js';
import { areaOptions, button, diff, live, may, pages, table } from '../view.js';
import { openPayment } from './money.js';
import { openBooking, openCase } from './work.js';

export const link = (label, run) => h('button', { class: 'link', type: 'button', onclick: run }, label ?? '—');
export const head = (eyebrow, title, text, ...right) => h('div', { class: 'view-head' }, h('div', {}, h('p', { class: 'eyebrow' }, eyebrow), h('h2', {}, title), text ? h('p', { class: 'muted' }, text) : null), h('div', { class: 'row' }, right));
export const facts = (rows, cols) => h('dl', { class: cols ? 'cols' : null }, rows.filter(Boolean).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v ?? 'Not given')]));
/** The audit entries about one record. */
export const history = (rows) => rows.length
  ? h('ul', { class: 'feed' }, rows.map((a) => h('li', {}, h('b', {}, words(a.action.replaceAll('.', ' '))), diff(a.before, a.after), a.reason || a.note ? h('span', {}, a.reason || a.note) : null, h('span', { class: 'muted small' }, `${a.staff ? `Staff (${words(a.role)})` : 'Account'} ${a.actor} · ${fmtDate(a.at)}`))))
  : h('p', { class: 'muted small' }, 'Nothing recorded yet.');

const STATES = ['draft', 'submitted', 'under_review', 'corrections_required', 'approved', 'active', 'suspended', 'rejected', 'deactivated'];
const SAFETY = { earthing: 'Earthing', rcdOrRccb: 'RCD or RCCB', mcb: 'MCB', weatherProtected: 'Protected from weather', ownerPermission: "Owner's permission" };
const perKwh = (r) => `${inr(r)} per kWh`;

/* ================= Hosts ================= */
export function hosts({ id }) {
  if (id) queueMicrotask(() => openHost(id));
  const body = h('div');
  const list = async () => pages({
    path: '/hosts', label: 'Host applications and chargers', none: 'No charger matches.', onRow: (x) => openHost(x.id),
    filters: [{ name: 'q', label: 'Search charger, host or ID' }, { name: 'state', label: 'State', options: STATES }, { name: 'areaId', label: 'Area', options: await areaOptions() }],
    cols: [
      { label: 'Charger', render: (x) => h('b', {}, x.title) }, { label: 'Host', render: (x) => x.host || 'No name yet' }, { label: 'Phone', render: (x) => x.phone }, { label: 'Area', render: (x) => x.area },
      { label: 'Connector', render: (x) => `${CONNECTOR[x.connector] ?? x.connector}, ${x.powerKw} kW` }, { label: 'Price', render: (x) => perKwh(x.ratePerKwh) },
      { label: 'Safety list', render: (x) => pill(x.safetyComplete ? 'Complete' : 'Incomplete', x.safetyComplete ? 'ok' : 'bad') },
      { label: 'State', render: (x) => h('span', { class: 'row tight' }, pill(x.state), x.hostStatus === 'suspended' ? pill('Host suspended', 'bad') : null, x.photosPending ? pill('New photo', 'warn') : null) }, { label: 'Updated', render: (x) => fmtDate(x.updatedAt) },
    ],
  });
  const photos = () => live(() => api.get('/photos/review'), (d) => table({
    label: 'Photos waiting', none: 'No photo is waiting.', rows: d.items, onRow: (x) => openHost(x.listingId), cols: [{ label: 'Charger', render: (x) => x.title }, { label: 'Photos waiting', render: (x) => x.pendingPhotoIds.length }],
  }));
  const show = async (t) => body.replaceChildren(t === 'photos' ? photos() : await list().catch((e) => h('p', { class: 'err' }, e.message)));
  void show('list');
  return h('div', { class: 'view' }, head('Host management', 'Registration and electrical safety review', 'A charger is shown to drivers only after a person has approved it. Select a row to review it.'),
    section('Chargers', '', tabs([{ id: 'list', label: 'All chargers' }, { id: 'photos', label: 'Photos to review' }], show, 'list'), body));
}

/** Photos need the sign-in header, so they are fetched and shown from memory. */
function photo(id) {
  const box = h('span', { class: 'ph' });
  api.get(`/photos/${id}`).then((blob) => {
    const url = URL.createObjectURL(blob);
    box.replaceWith(h('img', { src: url, alt: 'Charger photo from the host', onload: () => URL.revokeObjectURL(url) }));
  }, () => { box.textContent = 'Could not load'; });
  return box;
}

const DECISIONS = {
  start_review: { label: 'Start review', when: ['submitted'], text: 'Marks this application as under review by you.' },
  approve: { label: 'Approve', tone: 'primary', when: ['submitted', 'under_review'], text: 'Drivers can see and book this charger once the host opens it. Approve only after an on-site electrical inspection.' },
  request_changes: { label: 'Ask for corrections', when: ['submitted', 'under_review'], text: 'The host gets your note and can send the application again.' },
  reject: { label: 'Reject', tone: 'danger', when: ['submitted', 'under_review'], text: 'The host gets your note as the reason.' },
  suspend: { label: 'Suspend charger', tone: 'danger', when: ['approved', 'active'], text: 'Drivers can no longer see or book it. The host gets your note.' },
  reactivate: { label: 'Reactivate', tone: 'primary', when: ['suspended', 'rejected'], text: 'A charger that had passed its inspection can be opened again by its host. Any other goes back to the host to correct and send again.' },
};
function decide(l, decision) {
  const d = DECISIONS[decision];
  ask({
    title: `${d.label}: ${l.title}`, intro: d.text, submit: d.label, tone: d.tone ?? 'primary',
    fields: [...(decision === 'approve' ? [{ name: 'inspectorName', label: 'Who inspected the charger', required: true, maxlength: 80 }] : []), { ...REASON, name: 'note', label: 'Note to the host', hint: 'The host sees this. It is also kept in the audit log.' }],
    run: (v) => api.post(`/listings/${l.id}/review`, { decision, ...v }), done: () => toast(`${l.title}: ${d.label.toLowerCase()} saved`, 'The host has been told.'),
  });
}
const reviewPhoto = (id, approve) => ask({
  title: approve ? 'Approve this photo' : 'Take this photo down', submit: approve ? 'Approve' : 'Take down', tone: approve ? 'primary' : 'danger',
  fields: [{ name: 'note', label: approve ? 'Note' : 'Reason for the host', type: 'textarea', required: !approve, maxlength: 300 }], run: (v) => api.post(`/photos/${id}/review`, { approve, ...v }), done: () => toast('Photo reviewed'),
});

export function openHost(id) {
  modal('Charger review', live(() => api.get(`/hosts/${encodeURIComponent(id)}`), (l) => h('div', { class: 'detail stack' },
    h('div', { class: 'row' }, h('h3', {}, l.title), pill(l.state), l.host?.status === 'suspended' ? pill('Host suspended', 'bad') : null),
    l.reviewNote ? h('p', { class: 'notice' }, `Last note to the host: ${l.reviewNote}`) : null,
    may('hosts.write') ? h('div', { class: 'row' }, Object.entries(DECISIONS).filter(([, d]) => d.when.includes(l.state)).map(([k, d]) => button('hosts.write', d.label, () => decide(l, k), d.tone))) : null,
    h('div', { class: 'grid two tight' },
      h('div', {}, h('h4', {}, 'Host'), facts([['Name', l.host ? link(l.host.name, () => openUser(l.host.id)) : 'Deleted account'], ['Phone', l.host?.phone], ['Email', l.host?.email], ['Here as', l.propertyRole && words(l.propertyRole)], ['Bank account', l.bank ? [`${l.bank.bankName}, ending ${l.bank.accountLast4} `, pill(l.bank.verified ? 'Checked' : 'Not checked', l.bank.verified ? 'ok' : 'warn')] : 'Not recorded']])),
      h('div', {}, h('h4', {}, 'Place'), facts([['Area', l.area], ['Address', l.address ?? 'Hidden for your role'], l.lat != null && ['Position', h('a', { href: `https://www.openstreetmap.org/?mlat=${Number(l.lat)}&mlon=${Number(l.lng)}#map=17/${Number(l.lat)}/${Number(l.lng)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Open on the map')], ['Parking', words(l.parking)], ['Hours', l.operatingHours || 'Not given'], ['Emergency requests', l.emergencyWilling ? 'Willing' : 'Not willing']]))),
    h('div', { class: 'grid two tight' },
      h('div', {}, h('h4', {}, 'Charger'), h('div', { class: 'conn-row' }, h('div', { class: 'conn-card' }, connector(l.connector, 64), h('small', {}, `${l.powerKw} kW · ${perKwh(l.ratePerKwh)}`))), l.notes ? h('p', { class: 'small' }, l.notes) : null),
      h('div', {}, h('h4', {}, 'Safety list, stated by the host'), h('ul', { class: 'gate' }, Object.entries(SAFETY).map(([k, t]) => h('li', { class: l.safety[k] ? 'ok' : 'no' }, h('span', { 'aria-hidden': 'true' }, l.safety[k] ? '✓' : '✕'), `${t}: ${l.safety[k] ? 'yes' : 'no'}`))))),
    h('h4', {}, `Photos (${l.photoIds.length})`),
    l.photoIds.length ? h('div', { class: 'photos' }, l.photoIds.map((p) => h('figure', {}, photo(p), l.pendingPhotoIds.includes(p) ? h('div', { class: 'row tight' }, pill('Waiting', 'warn'), button('hosts.write', 'Approve', () => reviewPhoto(p, true)), button('hosts.write', 'Take down', () => reviewPhoto(p, false), 'danger')) : pill('Approved', 'ok')))) : h('p', { class: 'muted small' }, 'The host has added no photos.'),
    h('p', { class: 'notice warn' }, 'Identity, ownership and address papers are not collected in the app yet, so check them outside this dashboard before you approve.'),
    h('h4', {}, 'Sessions'), facts([['Bookings', num(l.sessions.total)], ['Completed', num(l.sessions.completed)], ['Energy', `${num(l.sessions.energyKwh)} kWh`], ['Rating', l.rating ? `${l.rating.average} from ${l.rating.count}` : 'None yet']], true),
    bookingTable(l.bookings),
    l.payouts ? [h('h4', {}, 'Payouts to this host'), table({ label: 'Payouts', none: 'No payout yet.', rows: l.payouts, cols: [{ label: 'Made', render: (p) => fmtDate(p.createdAt) }, { label: 'Amount', render: (p) => money(p.amountPaise) }, { label: 'State', render: (p) => pill(p.status) }] })] : null,
    h('h4', {}, 'History'), history(l.history))), [], { wide: true });
}

const bookingTable = (rows) => table({ label: 'Bookings', none: 'No booking yet.', rows, onRow: may('bookings.read') ? (b) => openBooking(b.id) : null, cols: [
  { label: 'Start', render: (b) => fmtDate(b.startAt) }, { label: 'Driver', render: (b) => b.driver }, { label: 'Host', render: (b) => b.host }, { label: 'Vehicle', render: (b) => b.vehicle }, { label: 'Energy', render: (b) => (b.energyKwh == null ? '—' : `${b.energyKwh} kWh`) },
  { label: 'Bill', render: (b) => (b.amountPaise == null ? '—' : money(b.amountPaise)) }, { label: 'State', render: (b) => pill(b.state) },
] });

/* ================= Accounts ================= */
export function drivers({ id }) {
  if (id) queueMicrotask(() => openUser(id));
  const body = h('div');
  areaOptions().catch(() => []).then((areas) => body.replaceChildren(pages({
    path: '/users', label: 'Accounts', none: 'No account matches.', onRow: (x) => openUser(x.id),
    filters: [{ name: 'q', label: 'Search name, phone, email or user ID' }, { name: 'role', label: 'Uses the app as', options: [{ value: 'driver', label: 'Driver' }, { value: 'host', label: 'Host' }, { value: 'both', label: 'Driver and host' }, { value: 'none', label: 'Neither yet' }] }, { name: 'status', label: 'Status', options: ['active', 'suspended', { value: 'review', label: 'Marked for review' }, 'deleted'] }, { name: 'areaId', label: 'Home area', options: areas }],
    cols: [
      { label: 'Name', render: (x) => h('b', {}, x.name) }, { label: 'Email', render: (x) => x.email }, { label: 'Phone', render: (x) => x.phone }, { label: 'Area', render: (x) => x.area },
      { label: 'Uses the app as', render: roles }, { label: 'Status', render: (x) => pill(x.status) }, { label: 'Joined', render: (x) => fmtDate(x.createdAt) }, { label: 'Last sign-in', render: (x) => fmtDate(x.lastSignInAt) },
    ],
  })));
  return h('div', { class: 'view' }, head('Driver and user management', 'Every account in one place', 'One person has one account, and can use it as a driver, a host or both.'), section('Accounts', 'Search by exact email, by phone number, or by part of a name', body));
}
const roles = (x) => h('span', { class: 'row tight' }, x.driver ? pill('Driver', 'driver') : null, x.host ? pill('Host', 'host') : null, !x.driver && !x.host ? h('span', { class: 'muted' }, 'Neither yet') : null);

const STATUS = {
  active: { label: 'Reactivate', tone: 'primary', text: 'The person can use the app as before. A host opens their chargers again themselves.' },
  suspended: { label: 'Suspend', tone: 'danger', text: 'The person can no longer book or host, and their chargers close at once. They can still contact support. They see your reason.' },
  review: { label: 'Mark for review', text: 'A note for staff. The person keeps full use of the app and is not told.' },
};
const setStatus = (u, status) => ask({ title: `${STATUS[status].label}: ${u.name}`, intro: STATUS[status].text, submit: STATUS[status].label, tone: STATUS[status].tone, run: (v) => api.post(`/users/${u.id}/status`, { status, ...v }), done: () => toast(`${u.name} is now ${words(status).toLowerCase()}`) });

export function openUser(id) {
  modal('Account', live(() => api.get(`/users/${encodeURIComponent(id)}`), (u) => h('div', { class: 'detail stack' },
    h('div', { class: 'row' }, h('h3', {}, u.name), pill(u.status), roles(u)),
    u.statusReason ? h('p', { class: 'notice' }, `Reason: ${u.statusReason}`) : null,
    u.status === 'deleted' ? h('p', { class: 'notice' }, 'This person deleted their account in the app. The server has removed their personal details.') : h('div', { class: 'row' }, Object.keys(STATUS).filter((s) => s !== u.status).map((s) => button('users.write', STATUS[s].label, () => setStatus(u, s), STATUS[s].tone))),
    h('div', { class: 'grid two tight' },
      h('div', {}, h('h4', {}, 'Profile'), facts([['User ID', h('span', { class: 'secret small' }, u.id)], ['Email', u.email], ['Phone', u.phone], ['Home area', u.area], u.host && ['Hosts as', u.propertyRole && words(u.propertyRole)], ['Joined', fmtDate(u.createdAt)], ['Coins', num(u.coins)]])),
      h('div', {}, h('h4', {}, 'Sign-in and security'), u.security ? facts([['Signs in with', u.security.providers.map((p) => ({ password: 'Email and password', 'google.com': 'Google', phone: 'Phone' })[p] ?? p).join(', ')], ['Email verified', u.security.emailVerified ? 'Yes' : 'No'], ['Last sign-in', fmtDate(u.security.lastSignInAt)], ['Sign-in blocked', u.security.disabled ? 'Yes' : 'No'], u.consent && ['Agreed to terms', fmtDate(u.consent.at)]]) : h('p', { class: 'muted small' }, 'The sign-in service no longer knows this account.'))),
    h('h4', {}, 'Vehicles'), table({ label: 'Vehicles', none: 'No vehicle saved.', rows: u.vehicles, cols: [{ label: 'Name', render: (v) => v.nickname }, { label: 'Connector', render: (v) => CONNECTOR[v.connector] ?? v.connector }, { label: 'Registration', render: (v) => v.registration || '—' }] }),
    u.listings.length ? [h('h4', {}, 'Chargers'), table({ label: 'Chargers', rows: u.listings, onRow: may('hosts.read') ? (l) => openHost(l.id) : null, cols: [{ label: 'Charger', render: (l) => l.title }, { label: 'State', render: (l) => pill(l.state) }] })] : null,
    h('h4', {}, 'Bookings and sessions'), bookingTable(u.bookings),
    h('h4', {}, 'Payments'), table({ label: 'Payments', none: 'No payment yet.', rows: u.payments, onRow: may('ledger.read') ? (p) => openPayment(p.id) : null, cols: [{ label: 'When', render: (p) => fmtDate(p.createdAt) }, { label: 'Amount', render: (p) => money(p.amountPaise) }, { label: 'Refunded', render: (p) => money(p.refundedPaise) }, { label: 'Status', render: (p) => pill(p.status) }] }),
    u.refunds.length ? [h('h4', {}, 'Refunds'), table({ label: 'Refunds', rows: u.refunds, cols: [{ label: 'When', render: (r) => fmtDate(r.createdAt) }, { label: 'Amount', render: (r) => money(r.amountPaise) }, { label: 'Status', render: (r) => pill(r.status) }] })] : null,
    u.coinHistory.length ? [h('h4', {}, 'Coins'), table({ label: 'Coins', rows: u.coinHistory, cols: [{ label: 'When', render: (c) => fmtDate(c.createdAt) }, { label: 'Coins', render: (c) => num(c.coins) }, { label: 'For', render: (c) => words(c.reason) }] })] : null,
    h('h4', {}, 'Support, claims and safety'), table({ label: 'Cases', none: 'No case.', rows: u.cases, onRow: (c) => openCase(c.kind, c.id), cols: [{ label: 'When', render: (c) => fmtDate(c.createdAt) }, { label: 'Kind', render: (c) => words(c.kind) }, { label: 'About', render: (c) => words(c.title) }, { label: 'Status', render: (c) => pill(c.status) }] }),
    h('h4', {}, 'History'), history(u.history))), [], { wide: true });
}
