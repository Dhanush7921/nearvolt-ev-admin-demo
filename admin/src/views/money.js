// Transactions, host payouts, refunds, profit and loss. Every figure comes from the server; nothing is worked out from assumptions here.
import * as api from '../api.js';
import { areaChart } from '../charts.js';
import { ask, fmtDate, h, inr, kpi, modal, money, num, pill, REASON, section, tabs, toast, today, words } from '../ui.js';
import { areaOptions, button, live, may, pages, period, table } from '../view.js';
import { facts, head, history, link, openUser } from './people.js';
import { openBooking } from './work.js';

const STATES = ['created', 'payment_pending', 'paid', 'failed', 'partially_refunded', 'refunded', 'disputed', 'held', 'settled'];
const person = (id, name) => (id === 'deleted' ? 'Deleted account' : may('users.read') ? link(name, () => openUser(id)) : name);
const booking = (id) => (may('bookings.read') ? link('Open the booking', () => openBooking(id)) : id);
const rupees = { type: 'number', required: true, min: 1, step: 0.01, inputmode: 'decimal' };
const toPaise = (r) => Math.round(r * 100);

/* ================= Transactions ================= */
export function transactions({ id }) {
  if (id) queueMicrotask(() => openPayment(id));
  // The filters take rupees; the server counts in paise.
  const amount = ['minPaise', 'maxPaise'];
  const body = h('div');
  areaOptions().catch(() => []).then((areas) => body.replaceChildren(pages({
    path: '/ledger', label: 'Transactions', none: 'No transaction matches.', onRow: (p) => openPayment(p.id), convert: (q) => Object.fromEntries(Object.entries(q).map(([k, v]) => [k, amount.includes(k) && v !== '' ? toPaise(Number(v)) : v])),
    filters: [
      { name: 'q', label: 'Search booking, payment or charger' }, { name: 'state', label: 'State', options: STATES }, { name: 'areaId', label: 'Area', options: areas }, { name: 'method', label: 'Paid by', options: [{ value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card' }, { value: 'netbanking', label: 'Net banking' }, { value: 'wallet', label: 'Wallet' }] },
      { name: 'refund', label: 'Refund', options: [{ value: 'none', label: 'None' }, { value: 'partial', label: 'Part' }, { value: 'full', label: 'All' }] }, { name: 'minPaise', label: 'Least ₹', type: 'number', min: 0 }, { name: 'maxPaise', label: 'Most ₹', type: 'number', min: 0 }, { name: 'from', label: 'From', type: 'date' }, { name: 'to', label: 'Until', type: 'date' },
    ],
    cols: [
      { label: 'When', render: (p) => fmtDate(p.createdAt) }, { label: 'Driver', render: (p) => p.driver }, { label: 'Host', render: (p) => p.host }, { label: 'Area', render: (p) => p.area }, { label: 'Energy', render: (p) => (p.energyKwh == null ? '—' : `${p.energyKwh} kWh`) }, { label: 'Price', render: (p) => (p.ratePerKwh == null ? '—' : `${inr(p.ratePerKwh)}/kWh`) },
      { label: 'Driver total', render: (p) => h('b', {}, money(p.amountPaise)) }, { label: 'NEARVOLT share', render: (p) => money(p.commissionPaise) }, { label: 'Host part', render: (p) => money(p.hostPaise) }, { label: 'Refunded', render: (p) => money(p.refundedPaise) }, { label: 'Coins', render: (p) => num(p.coins) }, { label: 'Paid by', render: (p) => p.method && words(p.method) }, { label: 'State', render: (p) => pill(p.state) },
    ],
  })));
  return h('div', { class: 'view' }, head('Bookings and transactions', 'Transaction ledger', 'One row per payment. A past payment keeps the price and share it was made under, whatever the pricing is now.'), section('Transactions', '', body));
}

export function openPayment(id) {
  modal('Transaction', live(() => api.get(`/ledger/${encodeURIComponent(id)}`), (p) => {
    const waiting = p.refunds.filter((r) => r.status === 'approved').reduce((n, r) => n + r.amountPaise, 0), left = p.amountPaise - p.refundedPaise - waiting;
    return h('div', { class: 'detail stack' },
      h('div', { class: 'row' }, h('h3', {}, money(p.amountPaise)), pill(p.state)),
      p.paidAt && left > 0 ? h('div', { class: 'row' }, button('ledger.write', 'Approve a refund', () => ask({
        title: 'Approve a refund', submit: 'Approve refund', tone: 'danger', intro: `At most ${money(left)} can still be refunded. This records your approval. Send the money in the payment gateway: only the gateway's own report marks the refund as done.`,
        fields: [{ ...rupees, name: 'amountPaise', label: 'Amount in rupees', max: left / 100, value: left / 100 }, REASON], run: (v, requestId) => api.post('/refunds', { requestId, orderId: p.id, amountPaise: toPaise(v.amountPaise), reason: v.reason }), done: () => toast('Refund approved', 'Now send it in the payment gateway.'),
      }), 'danger')) : null,
      facts([
        ['Order ID', h('span', { class: 'secret small' }, p.id)], ['Payment ID', p.paymentId ?? 'None yet'], ['Driver', person(p.driverId, p.driver)], ['Host', person(p.hostId, p.host)], ['Booking', booking(p.bookingId)], ['Charger', p.listing],
        ['Energy', p.energyKwh == null ? 'Not known' : `${p.energyKwh} kWh`], ['Price', p.ratePerKwh == null ? 'Not known' : `${inr(p.ratePerKwh)} per kWh`], ['Made', fmtDate(p.createdAt)], ['Paid', fmtDate(p.paidAt)], ['Paid by', p.method ? words(p.method) : 'Not known'], ['Failed tries', num(p.failedAttempts)],
      ], true),
      h('h4', {}, 'How it is shared'), statement([['Driver total', p.amountPaise], ['Refunded', -p.refundedPaise], [`NEARVOLT share${p.sharePercent == null ? '' : ` (${p.sharePercent}%, taxes and charges included)`}`, p.commissionPaise], ['Host part', p.hostPaise], ['Payment gateway fee, paid by NEARVOLT', p.feePaise]]),
      h('p', { class: 'muted small' }, `${num(p.coins)} coins earned. ${p.payoutId ? `In a payout that is ${words(p.payoutStatus).toLowerCase()}.` : 'In no payout yet.'}`),
      p.refunds.length ? [h('h4', {}, 'Refunds'), refundTable(p.refunds)] : null, h('h4', {}, 'History'), history(p.history));
  }), [], { wide: true });
}
const statement = (rows, total) => h('table', { class: 'statement' }, h('tbody', {}, rows.map(([k, v]) => h('tr', { class: k === total ? 'total' : null }, h('td', {}, k), h('td', {}, money(v))))));

/* ================= Refunds and payouts ================= */
const refundTable = (rows) => table({ label: 'Refunds', none: 'No refund yet.', rows, cols: refundCols });
const refundCols = [
  { label: 'Approved', render: (r) => fmtDate(r.createdAt) }, { label: 'Amount', render: (r) => h('b', {}, money(r.amountPaise)) }, { label: 'Reason', render: (r) => h('span', { class: 'clamp' }, r.reason) }, { label: 'Status', render: (r) => pill(r.status === 'approved' ? 'Send in gateway' : r.status, r.status === 'approved' ? 'warn' : undefined) }, { label: 'Done', render: (r) => fmtDate(r.processedAt) },
  { label: '', render: (r) => (r.status === 'approved' ? button('ledger.write', 'Withdraw', () => ask({ title: 'Withdraw this refund', intro: 'Only if it was not sent in the payment gateway.', submit: 'Withdraw', tone: 'danger', run: (v) => api.post(`/refunds/${r.id}/cancel`, v), done: () => toast('Refund withdrawn') })) : '') },
];

const STEPS = {
  release: { label: 'Release', tone: 'primary', when: ['pending', 'held', 'failed'], text: 'Says the transfer may be made. Then send the money from the bank and record it here.' },
  hold: { label: 'Hold', when: ['pending', 'released'], text: 'Stops this payout until someone releases it.' },
  paid: { label: 'Record as paid', tone: 'primary', when: ['released'], text: "Only after the bank has confirmed the transfer. The bank's reference (UTR) is the proof, and the host is told." },
  fail: { label: 'Transfer failed', tone: 'danger', when: ['released'], text: 'The bank did not send the money. You can release it again.' },
  reject: { label: 'Reject', tone: 'danger', when: ['pending', 'held', 'failed'], text: 'The sessions go back to what this host is owed, so they can be paid later.' },
};
const stepPayout = (p, action) => { const s = STEPS[action]; ask({
  title: `${s.label}: ${money(p.amountPaise)} to ${p.host}`, intro: s.text, submit: s.label, tone: s.tone ?? 'primary', fields: [...(action === 'paid' ? [{ name: 'bankReference', label: 'Bank reference (UTR)', required: true, maxlength: 40 }] : []), REASON],
  run: (v) => api.post(`/payouts/${p.id}`, { action, ...v }), done: () => toast(`Payout ${words(action === 'paid' ? 'paid' : action).toLowerCase()}`),
}); };
const bankForm = (x) => ask({
  title: `Bank account of ${x.host}`, intro: 'Check the account with the host first. Only the last 4 digits are kept here, never the full number.', submit: 'Save',
  fields: [{ name: 'bankName', label: 'Bank', required: true, value: x.bank?.bankName, maxlength: 80 }, { name: 'accountLast4', label: 'Last 4 digits of the account', required: true, value: x.bank?.accountLast4, maxlength: 4, inputmode: 'numeric' }, { name: 'ifsc', label: 'IFSC', required: true, value: x.bank?.ifsc, maxlength: 11 }, { name: 'verified', label: 'I have checked that this account belongs to the host', type: 'checkbox', value: false }, REASON],
  run: (v) => api.put(`/payout-profiles/${x.hostId}`, v), done: () => toast('Bank details saved'),
});

export function payouts({ id }) {
  const VIEWS = {
    owed: () => live(() => api.get('/payouts/payable'), (d) => [d.complete ? null : h('p', { class: 'notice warn' }, 'There are more unpaid sessions than one page can add up. Pay some hosts first.'), table({
      label: 'What hosts are owed', none: 'No host is owed anything.', rows: d.items, cols: [
        { label: 'Host', render: (x) => person(x.hostId, x.host) }, { label: 'Sessions', render: (x) => num(x.sessions) }, { label: 'Earned', render: (x) => money(x.earnedPaise) }, { label: 'Taken back for refunds', render: (x) => money(x.recoverPaise) }, { label: 'To pay', render: (x) => h('b', {}, money(x.payablePaise)) },
        { label: 'Waiting on a claim', render: (x) => num(x.waitingSessions) }, { label: 'Bank account', render: (x) => (x.bank ? h('span', { class: 'row tight' }, `${x.bank.bankName} …${x.bank.accountLast4}`, pill(x.bank.verified ? 'Checked' : 'Not checked', x.bank.verified ? 'ok' : 'warn')) : pill('Missing', 'bad')) },
        { label: '', render: (x) => h('span', { class: 'row tight' }, button('ledger.write', 'Bank details', () => bankForm(x)), x.payablePaise > 0 && x.bank?.verified ? button('ledger.write', 'Make payout', () => ask({ title: `Make a payout to ${x.host}`, intro: `${money(x.payablePaise)} for ${x.sessions} sessions. It then waits for someone to release it.`, submit: 'Make payout', run: (v, requestId) => api.post('/payouts', { requestId, hostId: x.hostId, ...v }), done: () => { toast('Payout made', 'It waits for release.'); } }), 'primary') : null) },
      ],
    })]),
    payouts: () => pages({ path: '/payouts', label: 'Payouts', none: 'No payout yet.', cols: [
      { label: 'Made', render: (p) => fmtDate(p.createdAt) }, { label: 'Host', render: (p) => person(p.hostId, p.host) }, { label: 'Sessions', render: (p) => num(p.orderIds.length) }, { label: 'Amount', render: (p) => h('b', {}, money(p.amountPaise)) }, { label: 'State', render: (p) => pill(p.status) }, { label: 'Bank reference', render: (p) => p.bankReference }, { label: 'Paid', render: (p) => fmtDate(p.paidAt) }, { label: 'Last note', render: (p) => h('span', { class: 'clamp' }, p.note) },
      { label: '', render: (p) => h('span', { class: 'row tight' }, Object.entries(STEPS).filter(([, s]) => s.when.includes(p.status)).map(([k, s]) => button('ledger.write', s.label, () => stepPayout(p, k), s.tone))) },
    ] }),
    refunds: () => pages({ path: '/refunds', label: 'Refunds', none: 'No refund yet.', onRow: (r) => openPayment(r.orderId), cols: [{ label: 'Driver', render: (r) => r.driver }, { label: 'Host', render: (r) => r.host }, ...refundCols] }),
  };
  const body = h('div'), first = id ? 'payouts' : 'owed', show = (t) => body.replaceChildren(VIEWS[t]());
  show(first);
  return h('div', { class: 'view' }, head('Payouts and refunds', 'Money to hosts and back to drivers', 'This dashboard never moves money. It records who approved what, and a payout counts as paid only with the bank reference.'),
    section('Payouts and refunds', '', tabs([{ id: 'owed', label: 'Owed to hosts' }, { id: 'payouts', label: 'Payouts' }, { id: 'refunds', label: 'Refunds' }], show, first), body));
}

/* ================= Profit and loss ================= */
const CATEGORIES = ['HOSTING', 'STAFF', 'INSPECTION', 'MARKETING', 'SUPPORT', 'LEGAL', 'OTHER'];
export function finance() {
  let q, view = null;
  const choose = period((p) => { q = p; view?.reload(); });
  view = live(() => api.get('/finance', q), (d) => {
    const t = d.totals, days = d.days, label = (day) => `${day.slice(8)}/${day.slice(5, 7)}`;
    return h('div', { class: 'stack' },
      h('div', { class: 'grid kpis' }, kpi('Driver payments', money(t.grossPaise), { note: t.payments === 1 ? '1 payment' : `${num(t.payments)} payments` }), kpi('NEARVOLT share', money(t.commissionPaise), { tone: 'accent', note: 'After refunds, taxes included' }), kpi('Host part', money(t.hostPaise), { note: 'After refunds' }), kpi('Refunds', money(t.refundPaise), { tone: t.refundPaise ? 'warn' : '' }), kpi('Operating costs', money(t.expensesPaise)), kpi('Net profit', money(t.netPaise), { tone: t.netPaise < 0 ? 'alert' : 'accent' }), kpi('Profit margin', t.marginPercent == null ? 'No income' : `${t.marginPercent}%`, { note: 'Of the NEARVOLT share' })),
      t.paymentsWithoutFee ? h('p', { class: 'notice warn' }, `The payment gateway has not reported its fee for ${num(t.paymentsWithoutFee)} payments, so the real profit is lower than shown.`) : null,
      h('div', { class: 'grid two' },
        section('Payments and share per day', '', t.payments ? areaChart({ labels: days.map((x) => label(x.day)), series: [{ name: 'Driver payments', values: days.map((x) => x.grossPaise / 100) }, { name: 'NEARVOLT share', values: days.map((x) => x.commissionPaise / 100), tone: 'amber' }], format: (v) => inr(v), ariaLabel: 'Driver payments and NEARVOLT share per day, in rupees' }) : h('p', { class: 'muted' }, 'No payment in this period.')),
        section('Statement', `${d.from} to ${d.to}`, statement([['Driver payments', t.grossPaise], ['Refunds to drivers', -t.refundPaise], ['Host part', -t.hostPaise], ['NEARVOLT share, taxes included', t.commissionPaise], ['Payment gateway charges', -t.gatewayFeePaise], ['Discounts', -t.discountPaise], ['Operating costs', -t.expensesPaise], ['Net profit', t.netPaise]], 'Net profit'), h('p', { class: 'muted small' }, 'The share includes applicable taxes, so tax still has to be paid out of this result. Ask your accountant for the tax figures.'))),
      section('Operating costs', 'Recorded by hand. A wrong entry is crossed out, never deleted.', h('div', { class: 'row', style: { marginBottom: '.7rem' } }, button('ledger.write', 'Record a cost', () => ask({
        title: 'Record an operating cost', submit: 'Record', fields: [{ name: 'day', label: 'Day', type: 'date', required: true, max: today(), value: today() }, { name: 'category', label: 'Kind', type: 'select', options: CATEGORIES, required: true }, { ...rupees, name: 'amountPaise', label: 'Amount in rupees', min: 0.01 }, { name: 'note', label: 'What it was for', required: true, maxlength: 300 }],
        run: (v, requestId) => api.post('/expenses', { requestId, ...v, amountPaise: toPaise(v.amountPaise) }), done: () => toast('Cost recorded'),
      }), 'primary')), table({ label: 'Operating costs', none: 'No cost recorded in this period.', rows: d.expenses, cols: [{ label: 'Day', render: (e) => e.day }, { label: 'Kind', render: (e) => words(e.category) }, { label: 'Amount', render: (e) => money(e.amountPaise) }, { label: 'For', render: (e) => e.note }, { label: '', render: (e) => button('ledger.write', 'Cross out', () => ask({ title: 'Cross out this cost', submit: 'Cross out', tone: 'danger', run: (v) => api.post(`/expenses/${e.id}/void`, v), done: () => toast('Cost crossed out') })) }] })));
  });
  return h('div', { class: 'view' }, head('Profit and loss', 'What came in, what went out', 'Made from real payments, refunds and recorded costs.'), choose, view);
}
