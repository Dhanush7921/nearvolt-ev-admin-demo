// The shell: sign-in, navigation, connection state and session end. Every figure on every screen comes from the server.
import qrcode from 'qrcode-generator';
import './styles.css';
import mark from './mark.svg';
import * as api from './api.js';
import { icon, loader, mascot, shield } from './art.js';
import * as auth from './auth.js';
import * as sync from './sync.js';
import { field, fmtTime, h, modal, reveal, svgFrom, toast, words } from './ui.js';
import { forget, may, me } from './view.js';
import { health, notifications, pricing, security } from './views/govern.js';
import { catalogue, command, overview, reports, volt } from './views/insight.js';
import { finance, payouts, transactions } from './views/money.js';
import { drivers, hosts } from './views/people.js';
import { cases, operations } from './views/work.js';

/* global __CONFIG__, __PASSWORD__ */
// __PASSWORD__ is true only in development builds. Staging and production open with Google only, and the server refuses anything else.
const CONFIG = __CONFIG__;
const DENIED = 'Access denied: This account is not authorized for the NEARVOLT EV Admin Portal.';
const ROUTES = [
  ['overview', 'Executive overview', 'Operations', overview, 'dashboard.read'], ['command', 'Vizag command centre', 'Operations', command, 'dashboard.read'], ['hosts', 'Host management', 'Operations', hosts, 'hosts.read'], ['drivers', 'Driver management', 'Operations', drivers, 'users.read'], ['operations', 'Charging operations', 'Operations', operations, 'bookings.read'], ['cases', 'Support and safety', 'Operations', cases, 'cases.read', 'incidents.read'],
  ['finance', 'Profit and loss', 'Finance', finance, 'money.read'], ['transactions', 'Transactions', 'Finance', transactions, 'ledger.read'], ['payouts', 'Host payouts', 'Finance', payouts, 'ledger.read'],
  ['reports', 'Reports', 'Intelligence', reports, 'dashboard.read'], ['catalogue', 'EV catalogue', 'Intelligence', catalogue, 'dashboard.read'], ['volt', 'VOLT AI', 'Intelligence', volt, 'dashboard.read'],
  ['pricing', 'Pricing', 'Governance', pricing, 'money.read'], ['security', 'Staff and audit log', 'Governance', security, 'admins.write', 'audit.read'], ['launch', 'System health', 'Governance', health, 'health.read'], ['notifications', 'Notifications', 'Governance', notifications, 'dashboard.read'],
].map(([id, label, group, view, ...needs]) => ({ id, label, group, view, needs }));
const NOTES = { Operations: 'People, chargers and live charging', Finance: 'Payments, payouts and profit', Intelligence: 'Reports, vehicles and answers', Governance: 'Prices, access and health' };
const GROUPS = Object.keys(NOTES);
const open = (g) => ROUTES.filter((r) => (!g || r.group === g) && r.needs.some(may));
const root = document.getElementById('app');
const brandMark = () => h('span', { class: 'mark' }, h('img', { src: mark, alt: '', width: 30, height: 30 }));

/* ---------- theme ---------- */
const getTheme = () => { try { return localStorage.getItem('nv-admin-theme') || 'system'; } catch { return 'system'; } };
function applyTheme(pref = getTheme()) {
  const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#071B17' : '#F4F8F6');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => getTheme() === 'system' && applyTheme());
function themeSwitch() {
  const g = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Theme' });
  const draw = () => g.replaceChildren(...[['light', '☀', 'Light'], ['dark', '☾', 'Dark'], ['system', '◐', 'System']].map(([v, ic, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(getTheme() === v), title: `${l} theme`, 'aria-label': `${l} theme`, onclick: () => { try { localStorage.setItem('nv-admin-theme', v); } catch { /* private window */ } applyTheme(v); draw(); } }, ic)));
  draw();
  return g;
}

/* ---------- sign-in ---------- */
function entry(step, title, text, ...body) {
  const steps = ['Your NEARVOLT staff account', 'A code from your authenticator app', 'Your role decides what you can open'];
  root.replaceChildren(h('main', { class: 'entry' },
    h('section', { class: 'entry-hero' }, h('div', { class: 'entry-art' }, step === 2 ? shield(150) : mascot(150, 'wave')),
      h('div', { class: 'entry-copy stagger' }, h('div', { class: 'brand-row' }, brandMark(), h('span', {}, 'NEARVOLT EV')), h('h1', { class: 'display' }, 'Admin Control ', h('span', { class: 'grad' }, 'Centre')),
        h('p', { class: 'muted' }, 'Visakhapatnam’s peer-to-peer emergency EV charging network, for authorised staff only.'),
        h('ol', { class: 'entry-steps' }, steps.map((t, i) => h('li', { class: step === i + 1 ? 'active' : null }, h('span', {}, i + 1), t))))),
    h('section', { class: 'entry-panel' }, h('div', { class: 'entry-card glass stagger' }, h('h2', { tabindex: '-1' }, title), text ? h('p', { class: 'muted' }, text) : null, body))));
  (root.querySelector('.entry-card input') ?? root.querySelector('.entry-card h2')).focus();
}
const busy = (text) => root.replaceChildren(h('div', { class: 'boot', role: 'status' }, loader(), h('p', { class: 'muted' }, text)));
/** One form that runs one step and shows why it did not work. */
function stepForm(fields, submit, run, ...more) {
  const list = fields.map(field), err = h('p', { class: 'err', role: 'alert' }), go = h('button', { class: 'btn primary xl', type: 'submit' }, submit);
  const attempt = async (fn) => { err.textContent = ''; const all = [...form.querySelectorAll('button')]; all.forEach((b) => (b.disabled = true)); try { await fn(); } catch (e) { err.textContent = e.code?.startsWith?.('auth/') || !(e instanceof api.ApiError) ? auth.explain(e) : e.message; for (const f of list) if (f.el.type === 'password' || f.name === 'code') f.el.value = ''; } finally { all.forEach((b) => (b.disabled = false)); } };
  const form = h('form', { class: 'stack', novalidate: true, onsubmit: (e) => { e.preventDefault(); const bad = list.filter((f) => !f.check()); if (bad.length) return bad[0].el.focus(); return attempt(() => run(Object.fromEntries(list.map((f) => [f.name, f.value])))); } }, list.map((f) => f.box), err, go, more.map((m) => (typeof m === 'function' ? m(attempt, list) : m)));
  return form;
}
const other = (label, run) => (attempt, list) => h('button', { class: 'btn ghost', type: 'button', onclick: () => attempt(() => run(list)) }, label);
const CODE = { name: 'code', label: '6-digit code', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', required: true, maxlength: 6, class: 'code-input' };

function signIn(message, tone = 'warn') {
  const next = async (r) => (r.resolver ? codeStep(r.resolver) : enter());
  const note = message ? h('div', { class: `notice ${tone}`, role: 'status' }, message) : null;
  if (!__PASSWORD__) return entry(1, 'Sign in', 'Use the Google account that was authorised for this portal.', note, stepForm([], 'Continue with Google', async () => next(await auth.withGoogle())));
  return entry(1, 'Sign in', null, note,
    stepForm([{ name: 'email', label: 'Email address', type: 'email', required: true, autocomplete: 'username' }, { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }], 'Continue', async (v) => next(await auth.withPassword(v.email, v.password)),
      other('Continue with Google', async () => next(await auth.withGoogle())),
      other('Forgot password', async ([email]) => { if (!email.check()) return email.el.focus(); await auth.resetPassword(email.value).catch((e) => { if (e.code !== 'auth/user-not-found') throw e; }); toast('Check your email', 'If the address has an account, a link to set a new password is on its way.'); return null; })));
}
function codeStep(resolver) {
  entry(2, 'Enter your code', 'Open your authenticator app and type the code for NEARVOLT EV Admin.', stepForm([CODE], 'Sign in', async (v) => { await auth.withCode(resolver, v.code); await enter(); }, other('Use another account', async () => signIn())));
}
async function enrolStep() {
  if (!auth.user().emailVerified) {
    return entry(2, 'Verify your email address', `Before an authenticator app can be added, open the link sent to ${auth.user().email}.`, stepForm([], 'I have opened the link', async () => { await auth.user().reload(); await auth.token(true); if (!auth.user().emailVerified) throw new api.ApiError('EMAIL', 'The address is not verified yet.'); await enrolStep(); }, other('Send the link', async () => { await auth.verifyEmail(); toast('Link sent', 'Look in your spam folder too.'); }), other('Use another account', out)));
  }
  let s;
  try { s = await auth.newSecret(); } catch (e) { if (e.code === 'auth/requires-recent-login') { await auth.leave(); return signIn('Sign in again to set up your authenticator app.'); } return entry(2, 'The authenticator app step is not ready', auth.explain(e), h('button', { class: 'btn primary xl', type: 'button', onclick: enrolStep }, 'Try again'), h('button', { class: 'btn ghost', type: 'button', onclick: () => out() }, 'Use another account')); }
  const qr = qrcode(0, 'M'); qr.addData(s.link); qr.make();
  const picture = svgFrom(qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })); picture.setAttribute('role', 'img'); picture.setAttribute('aria-label', 'QR code for your authenticator app');
  return entry(2, 'Set up your authenticator app', 'Scan this with Google Authenticator, Microsoft Authenticator or a similar app. You need a code from it each time you sign in.', h('div', { class: 'qr' }, picture),
    h('p', { class: 'muted small' }, 'Cannot scan? Type this key: ', h('code', { class: 'secret' }, s.key)),
    stepForm([CODE], 'Finish set-up', async (v) => { await auth.enrol(s.secret, v.code); await auth.token(true); await enter(true); }, other('Use another account', out)));
}
/** For an account the server refused. It is signed out before this is shown. */
function denied() { entry(1, 'No access', null, h('div', { class: 'notice bad', role: 'alert' }, DENIED), h('p', { class: 'muted small' }, 'You have been signed out. The attempt was recorded.'), h('button', { class: 'btn primary xl', type: 'button', onclick: () => signIn() }, 'Use another account')); }
async function out() { await auth.leave(); signIn(); }
/** Asks the server who this is. It alone decides what is shown next. */
async function enter(enrolled = false) {
  busy('Opening the control centre. The server can need a minute to wake.');
  try { me.session = await api.patient('/session'); } catch (e) {
    if (e.code === 'MFA_REQUIRED') {
      if (!auth.hasCode()) return enrolStep();
      await auth.leave();
      return signIn(enrolled ? 'Your authenticator app is set up. Sign in with a code from it.' : 'Sign in again and enter a code from your authenticator app.', enrolled ? '' : 'warn');
    }
    if (e.code === 'ADMIN_ONLY') { await auth.leave(); return denied(); }
    if (e.code === 'ADMIN_SESSION_EXPIRED' || e.code === 'UNAUTHENTICATED') { await auth.leave(); return signIn('Your session has ended. Sign in again.'); }
    return entry(1, 'The control centre cannot be opened', e.message, h('p', { class: 'muted small' }, e.requestId ? `Request ${e.requestId}.` : ''), h('button', { class: 'btn primary xl', type: 'button', onclick: () => enter() }, 'Try again'), h('button', { class: 'btn ghost', type: 'button', onclick: () => out() }, 'Sign out'));
  }
  return start();
}

/** Before dangerous work: prove it is still you. Resolves when done, or fails with CANCELLED. */
let proving = null;
function reauth() {
  proving ??= new Promise((ok, no) => {
    const box = h('div', { class: 'stack' }), close = modal('Confirm it is you', box, []);
    let done = false;
    close.whenClosed(() => { proving = null; done ? ok() : no(new api.ApiError('CANCELLED', 'Cancelled.')); });
    const finish = async () => { await auth.token(true); done = true; close(); };
    const next = async (r) => { if (!r.resolver) return finish(); box.replaceChildren(h('p', { class: 'muted' }, 'Now the code from your authenticator app.'), stepForm([CODE], 'Confirm', async (v) => { await auth.withCode(r.resolver, v.code); await finish(); })); return box.querySelector('input').focus(); };
    const google = other('Confirm with Google', async () => next(await auth.againWithGoogle()));
    box.replaceChildren(h('p', { class: 'muted' }, 'This changes something important, and your last sign-in was more than 10 minutes ago.'),
      __PASSWORD__ && auth.usesPassword() ? stepForm([{ name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }], 'Continue', async (v) => next(await auth.againWithPassword(v.password)), ...(auth.usesGoogle() ? [google] : [])) : stepForm([], 'Confirm with Google', async () => next(await auth.againWithGoogle())));
  });
  return proving;
}

/* ---------- session end ---------- */
const IDLE = 20 * 60_000, WARN = 2 * 60_000;
let lastTouch = 0, watch = null, warning = null;
for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { if (!warning) lastTouch = Date.now(); }, { passive: true, capture: true });
async function end(message, tell = true, refused = false) {
  if (!me.session) return;
  if (tell) await api.raw('POST', '/session/end').catch(() => {});
  me.session = null; sync.stop(); clearInterval(watch); forget(); warning = null;
  document.querySelectorAll('.modal-wrap, .toasts, .print-only').forEach((e) => e.remove());
  await auth.leave(); return refused ? denied() : signIn(message, message ? 'warn' : '');
}
function guard() {
  const now = Date.now();
  if (now >= Date.parse(me.session.endsAt)) return end('Your session reached its time limit. Sign in again.');
  if (now - lastTouch >= IDLE) return end('You were signed out because nothing happened for 20 minutes.');
  if (!warning && now - lastTouch >= IDLE - WARN) { warning = modal('Still there?', h('p', {}, 'You will be signed out in 2 minutes.'), [{ label: 'Stay signed in', tone: 'primary' }]); warning.whenClosed(() => { warning = null; lastTouch = Date.now(); }); }
  return null;
}

/* ---------- morphing modules menu ---------- */
function modulesMenu() {
  const groups = GROUPS.filter((g) => open(g).length), dd = h('div', { class: 'dd glass', id: 'dd', role: 'menu' });
  const panels = Object.fromEntries(groups.map((g) => [g, h('div', { class: 'dd-panel', 'data-g': g }, h('p', { class: 'muted small' }, NOTES[g]), open(g).map((r) => h('a', { href: `#/${r.id}`, role: 'menuitem', class: 'dd-item' }, icon(r.id), h('span', {}, r.label))))]));
  dd.append(...Object.values(panels));
  let cur = null, t = null;
  const triggers = groups.map((g) => h('button', { class: 'trigger', type: 'button', 'aria-expanded': 'false', 'aria-haspopup': 'true', onclick: (e) => (cur === g && e.detail === 0 ? close() : show(g)), onpointerenter: (e) => e.pointerType === 'mouse' && show(g) }, g, svgFrom('<svg viewBox="0 0 8 5" width="8" height="5" aria-hidden="true"><path d="M1 1l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>')));
  const nav = h('nav', { class: 'topnav', 'aria-label': 'Modules' }, triggers, dd);
  function place(g) {
    const p = panels[g], nr = nav.getBoundingClientRect(), r = triggers[groups.indexOf(g)].getBoundingClientRect(), w = p.offsetWidth;
    dd.style.setProperty('--x', `${Math.max(0, Math.min(r.left - nr.left - 16, nr.width - w))}px`); dd.style.setProperty('--w', `${w}px`); dd.style.setProperty('--h', `${p.offsetHeight}px`);
  }
  function show(g) {
    clearTimeout(t); if (cur === g) return;
    const prev = cur;
    if (!prev) { dd.classList.add('instant'); place(g); void dd.offsetWidth; dd.classList.add('open'); requestAnimationFrame(() => dd.classList.remove('instant')); }
    else { const on = groups.indexOf(g) > groups.indexOf(prev); panels[prev].dataset.state = on ? 'exit-l' : 'exit-r'; panels[g].dataset.state = on ? 'enter-r' : 'enter-l'; void panels[g].offsetWidth; place(g); }
    Object.values(panels).forEach((p) => p !== panels[prev] && delete p.dataset.state);
    panels[g].dataset.state = 'active';
    triggers.forEach((tr, i) => tr.setAttribute('aria-expanded', String(groups[i] === g)));
    cur = g;
  }
  function close() { dd.classList.remove('open'); Object.values(panels).forEach((p) => delete p.dataset.state); triggers.forEach((tr) => tr.setAttribute('aria-expanded', 'false')); cur = null; }
  nav.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') t = setTimeout(close, 160); });
  nav.addEventListener('pointerenter', () => clearTimeout(t));
  nav.addEventListener('focusout', (e) => !nav.contains(e.relatedTarget) && close());
  nav.addEventListener('click', (e) => e.target.closest('.dd-item') && close());
  nav.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) { const i = groups.indexOf(cur); close(); triggers[i].focus(); } });
  return nav;
}

/* ---------- shell ---------- */
let host, main, bell, conn, sideLinks = [], first = true;
const STATES = { live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' };
function shell() {
  sideLinks = [];
  const production = CONFIG.environment === 'production';
  const side = h('aside', { class: 'side glass', id: 'side', 'aria-label': 'Primary' }, h('div', { class: 'side-brand' }, brandMark(), h('span', {}, 'NEARVOLT', h('small', {}, 'Admin Control Centre'))),
    h('nav', { class: 'side-nav', 'aria-label': 'Sections' }, GROUPS.filter((g) => open(g).length).map((g) => [h('p', { class: 'side-group' }, g), open(g).map((r) => { const a = h('a', { href: `#/${r.id}`, 'data-id': r.id }, icon(r.id), h('span', {}, r.label)); sideLinks.push(a); return a; })])),
    h('p', { class: 'side-foot' }, `${me.session.name}, ${words(me.session.role)}`));
  bell = h('button', { class: 'icon-btn bell', type: 'button', onclick: () => { location.hash = '#/notifications'; } }, svgFrom('<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>'), h('i', { class: 'badge', hidden: true }));
  const closeNav = () => { document.body.classList.remove('nav-open'); burger.setAttribute('aria-expanded', 'false'); };
  const burger = h('button', { class: 'icon-btn burger', type: 'button', 'aria-label': 'Open navigation', 'aria-controls': 'side', 'aria-expanded': 'false', onclick: () => burger.setAttribute('aria-expanded', String(document.body.classList.toggle('nav-open'))) }, svgFrom('<svg viewBox="0 0 16 16" width="18" height="18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2 5.5h12M2 10.5h12"/></svg>'));
  conn = h('span', { class: 'conn-state', role: 'status' }, h('i'), h('b', {}), h('small', {}));
  const leave = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Sign out', title: 'Sign out', onclick: () => end('') }, svgFrom('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4H6v16h8M10 12h10M17 8.5l3.5 3.5-3.5 3.5"/></svg>'));
  host = h('div', { class: 'view-host' });
  main = h('main', { class: 'main', id: 'main', tabindex: '-1' }, host, h('footer', { class: 'foot liquid' }, h('div', {}, h('b', {}, 'NEARVOLT EV Admin'), h('p', { class: 'muted small' }, 'Confidential. For authorised staff. What you change is recorded with your name.')), h('p', { class: 'muted small' }, `Build ${CONFIG.build}. Fonts: Unbounded and Instrument Sans (SIL OFL). Area positions: OpenStreetMap contributors.`)));
  const skip = h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); main.focus(); } }, 'Skip to content');
  root.replaceChildren(h('div', { class: `app${production ? '' : ' has-banner'}` }, skip, production ? null : h('div', { class: 'env-banner', role: 'note' }, h('b', {}, words(CONFIG.environment)), h('span', {}, 'Not the production dashboard')),
    side, h('div', { class: 'scrim', onclick: closeNav }), h('div', { class: 'col' }, h('header', { class: 'top glass' }, burger, modulesMenu(), h('div', { class: 'top-right' }, conn, h('span', { class: 'who' }, h('b', {}, me.session.name), h('small', {}, words(me.session.role))), themeSwitch(), bell, leave)), main)));
}
function status() {
  if (!me.session) return;
  const { state, at, unread } = sync.sync;
  if (conn.dataset.s !== state) { conn.dataset.s = state; conn.querySelector('b').textContent = STATES[state]; conn.setAttribute('aria-label', STATES[state]); }
  conn.querySelector('small').textContent = at ? `Last synced ${fmtTime(at)}` : ''; conn.title = at ? `Last synced ${fmtTime(at)}` : 'Not synced yet';
  const b = bell.querySelector('.badge'); b.textContent = unread > 99 ? '99+' : unread || ''; b.hidden = !unread; bell.setAttribute('aria-label', unread ? `Notifications, ${unread} unread` : 'Notifications');
}
document.addEventListener('nv:sync', status);

function route() {
  if (!me.session) return;
  const [name = '', id, sub] = location.hash.replace(/^#\/?/, '').split('/').map((x) => { try { return decodeURIComponent(x); } catch { return ''; } });
  const want = name === 'bookings' ? 'operations' : name || 'overview', r = open().find((x) => x.id === want);
  document.querySelectorAll('.modal-wrap').forEach((m) => m.remove());
  document.body.classList.remove('nav-open');
  sideLinks.forEach((a) => (a.dataset.id === r?.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = `${r?.label ?? 'Not available'} · NEARVOLT EV Admin`;
  let v;
  if (!r) v = h('div', { class: 'view' }, h('div', { class: 'card glass err-state stack' }, h('b', {}, 'Your role does not include this page.'), h('a', { class: 'btn', href: `#/${open()[0].id}` }, 'Go back')));
  else try { v = r.view({ id, sub }); } catch (e) { console.error(e); v = h('div', { class: 'view' }, h('div', { class: 'card glass err-state stack', role: 'alert' }, h('b', {}, 'This page could not be shown.'), h('button', { class: 'btn', type: 'button', onclick: route }, 'Try again'))); }
  v.classList.add('enter'); host.replaceChildren(v); reveal(v);
  requestAnimationFrame(() => v.classList.add('in'));
  if (!first) main.focus({ preventScroll: true });
  first = false; scrollTo({ top: 0 });
}
addEventListener('hashchange', route);

function start() {
  first = true; lastTouch = Date.now();
  shell(); route(); sync.start(); status();
  clearInterval(watch); watch = setInterval(() => me.session && guard(), 5000);
}

applyTheme();
document.documentElement.classList.add('ready');
// Firebase serves the same page at a second address, which the server refuses. Go to the one it knows.
if (location.hostname.endsWith('.firebaseapp.com')) { location.replace(`https://${location.hostname.replace('.firebaseapp.com', '.web.app')}/${location.hash}`); await new Promise(() => {}); }
busy('Starting…');
try {
  const known = await auth.init(CONFIG.firebase);
  api.connect(CONFIG.api, { token: auth.token, appCheck: auth.appCheckToken, reauth, ended: (message, code) => void end(message, false, code === 'ADMIN_ONLY') });
  await (known ? enter() : signIn());
} catch (e) {
  console.error(e);
  entry(1, 'The control centre cannot start', 'Sign-in could not be set up. Reload the page. If it keeps happening, tell the technical team.', h('button', { class: 'btn primary xl', type: 'button', onclick: () => location.reload() }, 'Reload'));
}
