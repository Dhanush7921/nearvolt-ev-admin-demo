// Pricing, staff access and the audit log, system health with its switches, and the notifications centre.
import * as api from '../api.js';
import { architecture, shield } from '../art.js';
import { sync } from '../sync.js';
import { ask, empty, fmtDate, h, inr, kpi, num, pill, REASON, section, tabs, toast, words } from '../ui.js';
import { button, diff, live, may, me, pages, table } from '../view.js';
import { facts, head, link } from './people.js';

/* ================= Pricing ================= */
const range = (t) => `${inr(t.min)} to ${inr(t.max)}`;
function priceForm(now) {
  const n = (name, label, extra) => ({ name, label, type: 'number', required: true, value: now[name], min: 0, ...extra });
  ask({
    title: 'Set a new price rule', submit: 'Set this rule', wide: true, intro: 'It applies to prices hosts set and bookings made after it starts. Bookings already made, and every past payment, keep their own terms.',
    fields: [n('min', 'Lowest host price, ₹ per kWh', { step: 1 }), n('max', 'Highest host price, ₹ per kWh', { step: 1 }), n('default', 'Suggested price, ₹ per kWh', { step: 1 }), n('sharePercent', 'NEARVOLT share of the host part, %', { max: 50 }), n('coinsPer100Rupees', 'Coins per ₹100 paid', { step: 1, max: 100 }), { name: 'at', label: 'Starts at (your clock). Empty means now.', type: 'datetime-local' }, REASON],
    run: ({ at, ...x }) => api.post('/pricing', { ...x, ...(at && { effectiveAt: new Date(at).toISOString() }) }), done: () => toast('Price rule saved', 'It is in the audit log.'),
  });
}
export function pricing() {
  return h('div', { class: 'view' }, head('Pricing', 'Price rules', 'Rules are added, never changed, so any past amount can be explained.'),
    live(() => api.get('/pricing'), ({ now, rules }) => {
      const at = Date.now();
      return h('div', { class: 'stack' }, h('div', { class: 'grid kpis' }, kpi('Host price per kWh', range(now), { tone: 'accent', note: 'Whole rupees' }), kpi('Suggested price', inr(now.default)), kpi('NEARVOLT share', `${now.sharePercent}%`, { note: 'Of the host part, all taxes and charges included' }), kpi('Coins', now.coinsPer100Rupees, { note: 'Per ₹100 paid by a driver' })),
        section('All rules', 'Newest first', may('settings.write') ? h('div', { class: 'dt-tools' }, button('settings.write', 'Set a new price rule', () => priceForm(now), 'primary')) : null,
          table({ label: 'Price rules', none: 'No rule has been set here. The built-in rule applies.', rows: rules, cols: [{ label: 'Starts', render: (r) => fmtDate(r.effectiveAt) }, { label: 'State', render: (r) => { const next = rules.filter((x) => Date.parse(x.effectiveAt) <= at)[0]; return Date.parse(r.effectiveAt) > at ? pill('Planned', 'info') : r === next ? pill('In force', 'ok') : pill('Ended', 'plain'); } }, { label: 'Host price', render: range }, { label: 'Suggested', render: (r) => inr(r.default) }, { label: 'Share', render: (r) => `${r.sharePercent}%` }, { label: 'Coins', render: (r) => r.coinsPer100Rupees }, { label: 'Reason', render: (r) => r.reason }] })));
    }));
}

/* ================= Staff and audit log ================= */
const ROLES = [['super_admin', 'Super Admin', 'Everything, including staff, prices and switches.'], ['operations', 'Operations', 'Hosts, bookings, areas, the catalogue and safety reports.'], ['finance', 'Finance', 'Payments, payouts, refunds and profit.'], ['support', 'Support', 'Drivers, support requests and claims.'], ['read_only', 'Read-only', 'Sees figures and records. Changes nothing.']];
const roleName = (r) => ROLES.find(([id]) => id === r)?.[1] ?? words(r);
function staffForm(a) {
  ask({
    title: a ? `Change access for ${a.name}` : 'Give someone access', submit: 'Save access', intro: 'The person must already have a NEARVOLT account with a verified email address. They set up their authenticator app the first time they sign in.',
    fields: [a ? null : { name: 'email', label: 'Email address of the account', type: 'email', required: true, full: true }, { name: 'name', label: 'Full name', required: true, value: a?.name, maxlength: 80 }, { name: 'role', label: 'Role', type: 'select', required: true, value: a?.role ?? 'read_only', options: ROLES.map(([value, label]) => ({ value, label })) }, { name: 'active', label: 'Access is on', type: 'checkbox', value: a?.active ?? true }, REASON].filter(Boolean),
    run: (x) => api.put('/admins', { email: a?.email, ...x }), done: () => toast('Access saved', 'The person is signed out and has to sign in again.'),
  });
}
const staffList = () => live(() => api.get('/admins'), (d) => h('div', { class: 'stack' },
  section('Staff', `${d.items.filter((a) => a.active).length} with access`, h('div', { class: 'dt-tools' }, button('admins.write', 'Give someone access', () => staffForm(null), 'primary')),
    table({ label: 'Staff', rows: d.items, cols: [{ label: 'Name', render: (a) => a.name }, { label: 'Email', render: (a) => a.email }, { label: 'Role', render: (a) => roleName(a.role) }, { label: 'Access', render: (a) => pill(a.active ? 'On' : 'Off', a.active ? 'ok' : 'bad') }, { label: 'Authenticator app', render: (a) => pill(a.mfa ? 'Set up' : 'Not set up', a.mfa ? 'ok' : 'warn') }, { label: 'Last sign-in', render: (a) => (a.lastSignInAt ? fmtDate(a.lastSignInAt) : 'Never') }, { label: '', render: (a) => (a.id === me.session.uid ? h('span', { class: 'muted small' }, 'You') : button('admins.write', 'Change', () => staffForm(a))) }] })),
  section('What each role can do', 'The server checks this on every request', h('div', { class: 'grid kpis' }, ROLES.map(([, name, text]) => h('div', { class: 'sec-item' }, h('b', {}, name), h('span', { class: 'muted small' }, text)))))));
const auditLog = () => section('Audit log', 'Every change by staff, and what the system did itself. Nobody can edit or delete an entry.', pages({
  path: '/audit', label: 'Audit log', start: { staff: 'true' }, size: 50,
  filters: [{ name: 'staff', label: 'By', options: [{ value: 'true', label: 'Staff' }, { value: 'false', label: 'Users and the system' }] }, { name: 'action', label: 'Action starts with, such as listing' }, { name: 'actor', label: 'User ID of the person' }, { name: 'refId', label: 'ID of the record' }],
  cols: [{ label: 'When', render: (a) => fmtDate(a.at) }, { label: 'Who', render: (a) => [h('code', {}, a.actor), a.role ? h('div', { class: 'muted small' }, roleName(a.role)) : null] }, { label: 'Action', render: (a) => a.action }, { label: 'Record', render: (a) => h('code', {}, a.refId) }, { label: 'Change', render: (a) => diff(a.before, a.after) }, { label: 'Reason', render: (a) => a.reason ?? a.note }, { label: 'From', render: (a) => (a.ip || a.requestId ? h('span', { class: 'muted small' }, a.ip, h('br'), a.device ? h('span', { class: 'clamp', title: a.device }, a.device) : null, `Request ${a.requestId ?? 'not kept'}`) : null) }],
}));
export function security() {
  const box = h('div', { class: 'stack' }), all = [may('admins.write') && { id: 'staff', label: 'Staff and roles', show: staffList }, may('audit.read') && { id: 'audit', label: 'Audit log', show: auditLog }].filter(Boolean);
  const pick = (id) => box.replaceChildren(all.find((t) => t.id === id).show());
  const v = h('div', { class: 'view' }, head('Security', 'Who can do what, and what they did', 'Password or Google, then a code from an authenticator app, for every member of staff.', h('span', { class: 'sec-shield' }, shield(96))), tabs(all, (id) => { pick(id); box.querySelectorAll('[data-reveal]').forEach((e) => e.classList.add('in')); }, all[0].id), box);
  pick(all[0].id);
  return v;
}

/* ================= System health ================= */
const span = (sec) => (sec < 3600 ? `${Math.floor(sec / 60)} min` : sec < 86400 ? `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min` : `${Math.floor(sec / 86400)} days`);
const state = (ok, yes = 'Working', no = 'Not working') => pill(ok ? yes : no, ok ? 'ok' : 'bad');
const setting = (on) => pill(on ? 'Set up' : 'Not set up', on ? 'ok' : 'warn');
function switches() {
  return live(() => api.get('/settings'), (s) => h('div', { class: 'grid two' },
    section('Switches', 'Stops a part of the service for everyone', h('div', { class: 'flags' }, Object.entries(s.flags).map(([id, on]) => h('div', { class: 'flag-row' }, h('span', {}, s.labels[id] ?? words(id)),
      h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': s.labels[id] ?? words(id), onclick: () => ask({ title: `${on ? 'Switch off' : 'Switch on'}: ${s.labels[id] ?? words(id)}`, submit: on ? 'Switch off' : 'Switch on', tone: on ? 'danger' : 'primary', run: (x) => api.post('/settings/flags', { flag: id, on: !on, ...x }), done: () => toast('Saved', 'It can take up to 15 seconds to apply everywhere.') }) }, h('i')))))),
    section('Android app versions', 'What the server tells the app', facts([['Latest', s.versions?.latest ?? 'Not set'], ['Oldest allowed', s.versions?.minimum ?? 'Not set']]),
      button('settings.write', 'Change', () => ask({ title: 'Android app versions', intro: 'Versions older than the oldest allowed one are asked to update.', fields: [{ name: 'latest', label: 'Latest version', required: true, value: s.versions?.latest, placeholder: '1.4.0' }, { name: 'minimum', label: 'Oldest allowed version', required: true, value: s.versions?.minimum, placeholder: '1.4.0' }, REASON], run: (x) => api.post('/settings/versions', x), done: () => toast('Versions saved') })))));
}
export function health() {
  return h('div', { class: 'view' }, head('System health', 'What is working right now', 'Counts are since the server last started.'),
    live(() => api.get('/health'), (x) => h('div', { class: 'stack' },
      x.missingSettings.length ? h('div', { class: 'notice bad', role: 'alert' }, `The server is missing settings: ${x.missingSettings.join(', ')}.`) : null,
      h('div', { class: 'grid kpis' }, kpi('Server', 'Answering', { tone: 'accent', note: `Version ${x.version}, ${x.environment}` }), kpi('Up for', span(x.uptimeSeconds), { note: `Since ${fmtDate(x.startedAt)}` }), kpi('Database', x.database.ok ? `${num(x.database.milliseconds)} ms` : 'Not answering', { tone: x.database.ok ? '' : 'alert', note: x.database.store }), kpi('Requests', x.requests.total), kpi('Server errors', x.requests.serverErrors, { tone: x.requests.serverErrors ? 'alert' : '' }), kpi('Refused sign-ins', x.signIn.refused, { tone: x.signIn.refused > 20 ? 'warn' : '' }), kpi('Memory', `${num(x.memoryMb)} MB`)),
      section('How it fits together', 'One server and one database behind the app and this dashboard', architecture({ api: true, database: x.database.ok, signIn: x.signIn.configured, payments: x.payments.configured })),
      h('div', { class: 'grid two' },
        section('Sign-in and protection', '', facts([['Firebase Authentication', setting(x.signIn.configured)], ['App Check', pill(x.signIn.appCheck ? 'Enforced' : 'Off', x.signIn.appCheck ? 'ok' : 'warn')], ['Authenticator code for staff', pill(x.signIn.staffMfa ? 'Required' : 'Off', x.signIn.staffMfa ? 'ok' : 'bad')], ['Websites allowed to call', num(x.browserOrigins)]])),
        section('Payments', '', facts([['Gateway', setting(x.payments.configured)], ['Mode', x.payments.configured ? (x.payments.testMode ? 'Test' : 'Real money') : 'None'], ['Switch', pill(x.payments.switchedOn ? 'On' : 'Off', x.payments.switchedOn ? 'ok' : 'warn')], ['Gateway messages', num(x.payments.webhooks)], ['Gateway messages refused', num(x.payments.webhookFailures)], ['Last message', x.payments.lastWebhookAt ? fmtDate(x.payments.lastWebhookAt) : 'None since start']])),
        section('Phone notifications', '', facts([['Service', setting(x.notifications.configured)], ['Sent', num(x.notifications.sent)], ['Failed', num(x.notifications.failures)]])),
        section('App assistant', '', facts([['Service', setting(x.assistant.configured)], ['Switch', pill(x.assistant.switchedOn ? 'On' : 'Off', x.assistant.switchedOn ? 'ok' : 'warn')]]))),
      x.notMeasured.length ? section('Not measured here', 'Look these up at the provider', h('ul', {}, x.notMeasured.map((t) => h('li', { class: 'muted small' }, t)))) : null)),
    may('settings.write') ? switches() : null);
}

/* ================= Notifications ================= */
const KINDS = { SAFETY_INCIDENT: 'Safety reports', SUSPICIOUS_ACCESS: 'Refused attempts to enter', HOST_APPLICATION: 'Host applications', BOOKING: 'Bookings', SUPPORT_TICKET: 'Support requests', CLAIM: 'Claims', PAYMENT_FAILURE: 'Failed payments', REFUND_AFTER_PAYOUT: 'Refunds after a payout', PAYOUT: 'Payouts', PRICING: 'Price changes', STAFF_CHANGE: 'Staff changes', ACCOUNT_DELETION: 'Deleted accounts' };
function preferences() {
  const muted = new Set(me.session.muted), err = h('p', { class: 'err', role: 'alert' });
  return section('What you are told about', 'For your account only', err, h('div', { class: 'flags' }, Object.entries(KINDS).map(([id, label]) => {
    const b = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(!muted.has(id)), 'aria-label': label, onclick: async () => {
      const next = new Set(muted); next.has(id) ? next.delete(id) : next.add(id); b.disabled = true; err.textContent = '';
      try { await api.put('/notifications/muted', { muted: [...next] }); muted.has(id) ? muted.delete(id) : muted.add(id); me.session.muted = [...muted]; b.setAttribute('aria-checked', String(!muted.has(id))); } catch (e) { err.textContent = e.message; } finally { b.disabled = false; }
    } }, h('i'));
    return h('div', { class: 'flag-row' }, h('span', {}, label), b);
  })));
}
export function notifications() {
  let only = false;
  const read = (n) => (n.read ? null : api.post(`/notifications/${n.id}/read`, {}).catch((e) => toast('Not marked as read', e.message)));
  const list = live(() => api.get('/notifications'), (d) => {
    const items = only ? d.items.filter((n) => !n.read) : d.items;
    return section(d.unread ? `${num(d.unread)} unread` : 'All read', 'Newest first', h('div', { class: 'dt-tools' }, h('button', { class: 'chip', type: 'button', 'aria-pressed': String(only), onclick: () => { only = !only; list.reload(); } }, 'Unread only'), d.unread ? button(null, 'Mark all as read', () => api.post('/notifications/read', {}).catch((e) => toast('Not saved', e.message))) : null),
      items.length ? h('ul', { class: 'feed' }, items.map((n) => h('li', { class: n.read ? null : 'unread' }, h('div', { class: 'spread' }, h('b', {}, n.title), n.priority === 'high' ? pill('High', 'bad') : null), h('span', {}, n.body), h('span', { class: 'muted small' }, `${KINDS[n.kind] ?? words(n.kind)}, ${fmtDate(n.createdAt)}`), h('div', { class: 'row' }, n.link ? link('Open', () => { read(n); location.hash = `#/${n.link}`; }) : null, n.read ? null : link('Mark as read', () => read(n)))))) : empty('Nothing to read', 'New events show up here by themselves.'));
  });
  return h('div', { class: 'view' }, head('Notifications', 'What needs a look', sync.at ? `Last checked ${fmtDate(sync.at)}.` : null), h('div', { class: 'grid two' }, list, preferences()));
}
