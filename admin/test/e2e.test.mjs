// Drives the built dashboard in a real browser against the real backend code. Firebase's own sign-in address is answered here.
// Needs the private backend beside it: NEARVOLT_BACKEND=/path/to/nearvolt-ev-v14-backend npm run test:e2e
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname, backend = process.env.NEARVOLT_BACKEND, shots = process.env.SHOTS;
const [WEB, API, CONTROL] = [4391, 4392, 4393], site = `http://localhost:${WEB}`;
const skip = backend && existsSync(`${backend}/src/app.ts`) ? false : 'NEARVOLT_BACKEND is not set';
const STAFF = ['boss', 'ops', 'fin', 'sup', 'ro'];
let server, web, browser;

const control = async (name, q = {}) => { const r = await fetch(`http://127.0.0.1:${CONTROL}/${name}?${new URLSearchParams(q)}`); const t = await r.text(); assert.ok(r.ok, t); return JSON.parse(t); };
const viaApp = (as, path, method = 'GET', body) => control('app', { as, path, method, ...(body && { body: JSON.stringify(body) }) });

before(async () => {
  if (skip) return;
  const b = spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, ADMIN_ENVIRONMENT: 'development', ADMIN_API_URL: `http://localhost:${API}`, ADMIN_FIREBASE_API_KEY: 'test', ADMIN_FIREBASE_AUTH_DOMAIN: 'demo-test.firebaseapp.com', ADMIN_FIREBASE_PROJECT_ID: 'demo-test', ADMIN_FIREBASE_APP_ID: '1:1:web:1', ADMIN_APP_CHECK_SITE_KEY: '' } });
  assert.equal(b.status, 0, b.stderr);
  // The backend's test helpers import vitest for their own checks. Nothing here runs those.
  await build({ entryPoints: [`${root}test/backend.ts`], outfile: `${backend}/node_modules/.cache/admin-e2e.mjs`, bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'warning', plugins: [{ name: 'backend', setup(x) {
    x.onResolve({ filter: /^@backend\// }, (a) => ({ path: a.path.replace('@backend', backend).replace(/\.js$/, '.ts') }));
    x.onResolve({ filter: /^vitest$/ }, () => ({ path: 'vitest', namespace: 'stub' }));
    x.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'const n=()=>{};export{n as beforeEach,n as afterEach,n as describe,n as expect,n as it}' }));
  } }] });
  server = spawn(process.execPath, [`${backend}/node_modules/.cache/admin-e2e.mjs`, API, CONTROL, site], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes('ready') && ok()); server.on('exit', (c) => no(new Error(`backend stopped: ${c}`))); });
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff': 'font/woff' };
  web = createServer((q, r) => { const p = q.url.split('?')[0], f = `${root}dist-admin${p === '/' ? '/index.html' : p}`; if (!existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', TYPES[extname(f)] ?? 'text/plain'); r.setHeader('x-frame-options', 'DENY'); return createReadStream(f).pipe(r); }).listen(WEB);
  browser = await chromium.launch();
  if (shots) await mkdir(shots, { recursive: true });
});
after(async () => { await browser?.close(); web?.close(); server?.kill(); });

const jwt = (p) => `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify(p)).toString('base64url')}.x`;
/** A browser window with Firebase's sign-in service answered from here. */
async function visit({ width = 1440, height = 900, authAge = 0, theme = 'dark', people = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce', deviceScaleFactor: shots ? 2 : 1, acceptDownloads: true });
  const page = await ctx.newPage(), problems = [], known = { ...Object.fromEntries(STAFF.map((u) => [u, { claim: true, totp: true, verified: true }])), ...people };
  page.on('pageerror', (e) => problems.push(`page: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && problems.push(`console: ${m.text()}`));
  let age = authAge;
  const token = (uid, second) => { const now = Math.floor(Date.now() / 1000); return jwt({ sub: uid, user_id: uid, email: `${uid}@example.test`, email_verified: known[uid].verified, ...(known[uid].claim && { role: 'admin' }), auth_time: now - age, iat: now, exp: now + 3600, firebase: { sign_in_provider: 'password', ...(second && { sign_in_second_factor: 'totp' }) } }); };
  const answer = (uid, second) => ({ idToken: token(uid, second), refreshToken: `${uid}:${second ? 1 : 0}`, expiresIn: '3600', localId: uid, email: `${uid}@example.test` });
  await ctx.route(/googleapis\.com|firebaseapp\.com|apis\.google\.com/, async (r) => {
    const u = new URL(r.request().url()), raw = r.request().postData() ?? '';
    const say = (json, status = 200) => r.fulfill({ status, json, headers: { 'access-control-allow-origin': '*' } }), refuse = (message) => say({ error: { code: 400, message, errors: [] } }, 400);
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    if (u.hostname === 'securetoken.googleapis.com') { const [uid, second] = new URLSearchParams(raw).get('refresh_token').split(':'), a = answer(uid, second === '1'); return say({ id_token: a.idToken, access_token: a.idToken, refresh_token: a.refreshToken, expires_in: '3600', user_id: uid }); }
    const body = raw ? JSON.parse(raw) : {}, uidOf = () => JSON.parse(Buffer.from(body.idToken.split('.')[1], 'base64url')).sub;
    if (u.pathname.endsWith('accounts:signInWithPassword')) {
      const uid = body.email.split('@')[0];
      if (!known[uid] || body.password !== 'right') return refuse('INVALID_LOGIN_CREDENTIALS');
      return known[uid].totp ? say({ localId: uid, email: body.email, mfaPendingCredential: uid, mfaInfo: [{ mfaEnrollmentId: 'e1', displayName: 'App', enrolledAt: new Date().toISOString(), totpInfo: {} }] }) : say(answer(uid, false));
    }
    if (u.pathname.endsWith('mfaSignIn:finalize')) { if (body.totpVerificationInfo.verificationCode !== '123456') return refuse('INVALID_CODE'); age = 0; return say(answer(body.mfaPendingCredential, true)); }
    if (u.pathname.endsWith('accounts:lookup')) { const uid = uidOf(), k = known[uid]; return say({ users: [{ localId: uid, email: `${uid}@example.test`, emailVerified: k.verified, providerUserInfo: [{ providerId: 'password', email: `${uid}@example.test`, federatedId: uid, rawId: uid }], ...(k.totp && { mfaInfo: [{ mfaEnrollmentId: 'e1', enrolledAt: new Date().toISOString(), totpInfo: {} }] }) }] }); }
    if (u.pathname.endsWith('mfaEnrollment:start')) return say({ totpSessionInfo: { sharedSecretKey: 'JBSWY3DPEHPK3PXP', verificationCodeLength: 6, hashingAlgorithm: 'SHA1', periodSec: 30, sessionInfo: 's', finalizeEnrollmentTime: new Date(Date.now() + 300_000).toISOString() } });
    if (u.pathname.endsWith('mfaEnrollment:finalize')) { const uid = uidOf(); if (body.totpVerificationInfo.verificationCode !== '123456') return refuse('INVALID_CODE'); known[uid].totp = true; return say(answer(uid, true)); }
    if (u.pathname.endsWith('accounts:sendOobCode')) { known[body.idToken ? uidOf() : 'x'] && (known[uidOf()].verified = true); return say({ email: 'x' }); }
    return refuse(`NOT_EXPECTED ${u.pathname}`);
  });
  await page.goto(site);
  const signIn = async (uid, { code = true } = {}) => { await page.getByLabel('Email address').fill(`${uid}@example.test`); await page.getByLabel('Password').fill('right'); await page.getByRole('button', { name: 'Continue', exact: true }).click(); if (code) { await page.getByLabel('6-digit code').fill('123456'); await page.getByRole('button', { name: 'Sign in' }).click(); await page.locator('.side').waitFor({ state: 'attached' }); } };
  const go = async (hash) => { await page.evaluate((x) => { location.hash = x; }, `#/${hash}`); await settled(); };
  const settled = async () => { await page.waitForTimeout(80); await page.waitForFunction(() => !document.querySelector('.live[aria-busy="true"]')); };
  const kpi = (label) => page.locator('.kpi', { has: page.locator('.kpi-label', { hasText: new RegExp(`^${label}$`) }) }).locator('b').first().innerText();
  return { ctx, page, problems, known, signIn, go, settled, kpi, shot: (name) => shots && page.screenshot({ path: `${shots}/${name}.png` }) };
}
const DENIED = 'Access denied: This account is not authorized for the NEARVOLT EV Admin Portal.';
const signedIn = (page) => page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('firebase:authUser')));
const VIEWS = ['overview', 'command', 'hosts', 'drivers', 'operations', 'cases', 'finance', 'transactions', 'payouts', 'reports', 'catalogue', 'volt', 'pricing', 'security', 'launch', 'notifications'];

test('sign-in needs the right password and the code, then shows the real figures', { skip }, async () => {
  const v = await visit(), { page } = v;
  await v.shot('sign-in');
  await page.getByLabel('Email address').fill('boss@example.test'); await page.getByLabel('Password').fill('wrong'); await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByText('The email address or password is not correct.').waitFor();
  await v.signIn('boss', { code: false });
  await page.getByLabel('6-digit code').fill('000000'); await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('That code is not correct.').waitFor();
  await v.shot('sign-in-code');
  await page.getByLabel('6-digit code').fill('123456'); await page.getByRole('button', { name: 'Sign in' }).click();
  await page.locator('.side').waitFor(); await v.settled();
  const o = (await viaApp('boss+admin', '/v1/admin/overview')).body;
  assert.equal(await v.kpi('Accounts'), String(o.people.users)); assert.equal(await v.kpi('Chargers to review'), '1');
  assert.equal(await v.kpi('This month'), `₹${o.money.month.grossPaise / 100}`); assert.ok(o.money.month.grossPaise > 0);
  await page.locator('.conn-state[data-s="live"]').waitFor();
  assert.match(await page.locator('.conn-state small').innerText(), /Last synced/);
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

for (const [name, width, height, theme] of [['desktop', 1440, 900, 'dark'], ['tablet', 820, 1180, 'light'], ['phone', 390, 844, 'dark']]) {
  test(`every page works on a ${name}`, { skip }, async () => {
    const v = await visit({ width, height, theme }); await v.signIn('boss');
    for (const id of VIEWS) {
      await v.go(id);
      assert.equal(await v.page.locator('.err-state, .stale:visible').count(), 0, `${id} shows an error`);
      const wide = await v.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 1, `${id} is ${wide}px too wide`);
      await v.shot(`${name}-${id}`);
    }
    assert.equal(await v.page.evaluate(() => window.hacked), undefined);
    assert.deepEqual(v.problems, []); await v.ctx.close();
  });
}

test('each role sees its own pages, and typing an address does not help', { skip }, async () => {
  const want = { ops: ['overview', 'command', 'hosts', 'drivers', 'operations', 'cases', 'reports', 'catalogue', 'volt', 'launch', 'notifications'], fin: ['overview', 'command', 'operations', 'finance', 'transactions', 'payouts', 'reports', 'catalogue', 'volt', 'pricing', 'notifications'], sup: ['overview', 'command', 'hosts', 'drivers', 'operations', 'cases', 'reports', 'catalogue', 'volt', 'notifications'], ro: ['overview', 'command', 'finance', 'reports', 'catalogue', 'volt', 'pricing', 'launch', 'notifications'] };
  await Promise.all(Object.entries(want).map(async ([who, pages]) => {
    const v = await visit(); await v.signIn(who); await v.settled();
    assert.deepEqual(await v.page.locator('.side-nav a').evaluateAll((a) => a.map((x) => x.dataset.id)), pages, who);
    for (const id of pages) { await v.go(id); assert.equal(await v.page.locator('.err-state').count(), 0, `${who} ${id}`); }
    await v.go('security'); await v.page.getByText('Your role does not include this page.').waitFor();
    if (who === 'ro') { await v.go('pricing'); assert.equal(await v.page.getByRole('button', { name: 'Set a new price rule' }).count(), 0); }
    assert.deepEqual(v.problems, []); await v.ctx.close();
  }));
});

test('an approved charger reaches the app, and the change is in the audit log', { skip }, async () => {
  const { pending, attack } = await control('ids'), v = await visit(), { page } = v;
  await v.signIn('boss'); await v.go(`hosts/${pending}`);
  await page.locator('.modal').waitFor(); assert.match(await page.locator('.modal').innerText(), /=1\+1<img/);
  await v.shot('host-detail');
  await page.locator('.modal').getByRole('button', { name: /^Approve/ }).click();
  const box = page.locator('.modal').last();
  for (const i of await box.locator('input:not([type=checkbox]), textarea').all()) if (await i.isVisible() && !(await i.inputValue())) await i.fill('Checked on site');
  for (const c of await box.locator('input[type=checkbox]').all()) await c.check();
  await box.locator('button[type=submit]').click();
  await page.waitForFunction(async () => document.querySelectorAll('.modal form').length === 0);
  const mine = (await viaApp('newhost', '/v1/host/listings')).body.items.find((x) => x.id === pending);
  assert.equal(mine.title, attack); assert.match(JSON.stringify(mine), /"(status|state)":"(approved|verified)"/);
  await v.go('security'); await page.getByRole('tab', { name: 'Audit log' }).click(); await v.settled();
  await page.getByText(/listing\.\w+/).first().waitFor(); assert.match(await page.locator('table').innerText(), new RegExp(pending));
  await v.shot('audit-log');
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

test('a booking made in the app shows up by itself', { skip }, async () => {
  const v = await visit(); await v.signIn('ops'); await v.settled();
  const was = Number(await v.kpi("Today's bookings")), all = Number(await v.page.locator('.bell .badge').innerText() || 0);
  await control('book');
  await v.page.waitForFunction((n) => [...document.querySelectorAll('.kpi')].some((k) => k.textContent.startsWith("Today's bookings") && Number(k.querySelector('b').textContent) === n), was + 1, { timeout: 20_000 });
  assert.ok(Number(await v.page.locator('.bell .badge').innerText() || 0) >= all);
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

test('when the server is gone it says so and keeps no made-up figures', { skip }, async () => {
  const v = await visit(); await v.signIn('boss'); await v.settled();
  await control('stop');
  try {
    await v.page.locator('.conn-state:not([data-s="live"])').waitFor({ timeout: 20_000 });
    await v.go('drivers'); await v.page.getByText('This could not be loaded.').waitFor(); assert.equal(await v.page.locator('.kpi').count(), 0);
    await v.shot('server-gone');
    await v.page.locator('.conn-state[data-s="offline"]').waitFor({ timeout: 60_000 });
  } finally { await control('start'); }
  await v.page.getByRole('button', { name: 'Try again' }).first().click(); await v.settled();
  assert.ok(await v.page.locator('table tbody tr').count() > 1); await v.ctx.close();
});

test('a server that is still waking is asked again, and a real refusal is shown at once', { skip }, async () => {
  const v = await visit(), { page } = v; let calls = 0, mode = 'waking';
  await v.ctx.route('**/v1/admin/session', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fallback();
    calls++;
    if (mode === 'closed') return r.fulfill({ status: 503, headers: { 'access-control-allow-origin': site }, json: { error: { code: 'ADMIN_NOT_CONFIGURED', message: 'The staff area is not set up.' } } });
    if (calls === 1) return r.abort('failed');
    if (calls === 2) return r.fulfill({ status: 502, headers: { 'access-control-allow-origin': site }, body: 'Bad gateway' });
    return r.fallback();
  });
  await v.signIn('boss'); assert.equal(calls, 3);
  mode = 'closed'; calls = 0; await page.reload();
  await page.getByRole('heading', { name: 'The control centre cannot be opened' }).waitFor(); await page.getByText('The staff area is not set up.').waitFor();
  assert.equal(calls, 1); assert.equal(await page.locator('.side').count(), 0);
  await v.ctx.close();
});

test('money work asks for a new sign-in, and a refund lands in the ledger', { skip }, async () => {
  const v = await visit({ authAge: 0 }), { page } = v;
  await v.signIn('fin'); await v.settled();
  const before = (await viaApp('fin+admin', '/v1/admin/refunds')).body.items.length;
  await v.go('transactions'); await page.locator('tbody tr').first().click(); await page.locator('.modal').waitFor(); await v.settled(); await v.shot('payment-detail');
  // Make the browser's next token one from an hour ago.
  await v.ctx.route(/securetoken\.googleapis\.com/, (r) => { const now = Math.floor(Date.now() / 1000); const t = jwt({ sub: 'fin', email: 'fin@example.test', role: 'admin', auth_time: now - 3600, iat: now, exp: now + 3600, firebase: { sign_in_second_factor: 'totp' } }); return r.fulfill({ json: { id_token: t, access_token: t, refresh_token: 'fin:1', expires_in: '3600' }, headers: { 'access-control-allow-origin': '*' } }); });
  await page.route(`http://localhost:${API}/v1/admin/refunds`, async (r) => { if (r.request().method() !== 'POST' || page.stale) return r.fallback(); page.stale = true; return r.fulfill({ status: 403, json: { error: { code: 'REAUTH_REQUIRED', message: 'Sign in again.' } }, headers: { 'access-control-allow-origin': site } }); });
  await v.ctx.unroute(/securetoken\.googleapis\.com/);
  await page.locator('.modal').getByRole('button', { name: /refund/i }).first().click();
  const form = page.locator('.modal').last(); const amount = form.locator('input[type=number]').first(); await amount.fill('10');
  await form.locator('textarea').fill('Agreed with the driver'); await form.locator('button[type=submit]').click();
  await page.getByRole('dialog', { name: 'Confirm it is you' }).waitFor(); await v.shot('confirm-again');
  const again = page.getByRole('dialog', { name: 'Confirm it is you' }); await again.getByLabel('Password').fill('right'); await again.getByRole('button', { name: 'Continue' }).click(); await again.getByLabel('6-digit code').fill('123456'); await again.getByRole('button', { name: 'Confirm' }).click();
  await page.waitForFunction(() => !document.querySelector('.modal form')); 
  const now = (await viaApp('fin+admin', '/v1/admin/refunds')).body.items; assert.equal(now.length, before + 1); assert.equal(now[0].amountPaise, 1000);
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

test('a price rule set here changes what the app is told, and past payments keep their amounts', { skip }, async () => {
  const v = await visit(), { page } = v; await v.signIn('boss');
  const past = (await viaApp('boss+admin', '/v1/admin/ledger')).body.items[0];
  await v.go('pricing'); await page.getByRole('button', { name: 'Set a new price rule' }).click();
  const f = page.locator('.modal'); await f.getByLabel('Highest host price').fill('13'); await f.getByLabel('NEARVOLT share').fill('15'); await f.getByLabel('Reason').fill('Test of the pricing page'); await f.getByRole('button', { name: 'Set this rule' }).click();
  await f.waitFor({ state: 'detached' }); await page.getByText('Test of the pricing page').waitFor();
  assert.match(JSON.stringify((await viaApp(null, '/v1/status')).body), /13/);
  assert.deepEqual((await viaApp('boss+admin', '/v1/admin/ledger')).body.items[0], past);
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

test('reports download as CSV and Excel, with formulas disarmed', { skip }, async () => {
  const v = await visit(), { page } = v; await v.signIn('boss'); await v.go('reports');
  await page.getByLabel('Report', { exact: true }).selectOption('host_earnings'); await v.settled();
  const take = async (label) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: label }).click()]); return readFile(await d.path()); };
  const csv = (await take('CSV')).toString(); assert.ok(csv.split('\r\n').length > 2); assert.doesNotMatch(csv, /(^|,)=/m);
  assert.equal((await take('Excel')).subarray(0, 2).toString(), 'PK');
  await page.evaluate(() => { window.print = () => { window.printed = true; }; });
  await page.getByRole('button', { name: 'Print or save as PDF' }).click(); await page.waitForFunction(() => window.printed);
  await page.emulateMedia({ media: 'print' }); assert.equal(await page.locator('.side').isVisible(), false); assert.match(await page.locator('.print-only').innerText(), /Host earnings[\s\S]*Test Host/);
  const pdf = await page.pdf({ ...(shots && { path: `${shots}/report.pdf` }), preferCSSPageSize: true }); assert.ok(pdf.length > 1000);
  await page.emulateMedia({ media: null }); await page.evaluate(() => window.dispatchEvent(new Event('afterprint'))); await page.locator('.side').waitFor();
  assert.match(JSON.stringify((await viaApp('boss+admin', '/v1/admin/audit?action=report')).body), /xlsx/);
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

test('strangers stay out, and a new colleague must set up an authenticator app first', { skip }, async () => {
  const v = await visit({ people: { d3: { claim: false, verified: true }, someone: { claim: true, verified: false } } }), { page } = v;
  const asked = []; page.on('request', (r) => r.url().startsWith(`http://localhost:${API}/`) && r.method() !== 'OPTIONS' && asked.push(new URL(r.url()).pathname));
  await v.signIn('d3', { code: false }); await page.getByText(DENIED, { exact: true }).waitFor(); assert.equal(await page.locator('.side').count(), 0);
  // The one question asked was "who is this?". No figures were requested, and nothing is left that could sign in again.
  assert.deepEqual(asked, ['/v1/admin/session']); assert.equal(await signedIn(page), false); await v.shot('access-denied');
  await page.reload(); await page.getByRole('heading', { name: 'Sign in' }).waitFor(); await v.signIn('d3', { code: false }); await page.getByText(DENIED, { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Use another account' }).click();
  await v.signIn('someone', { code: false }); await page.getByText('Verify your email address').waitFor();
  await page.getByRole('button', { name: 'Send the link' }).click(); await page.getByText('Link sent', { exact: true }).waitFor(); await page.getByRole('button', { name: 'I have opened the link' }).click();
  await page.locator('.qr svg').waitFor(); await page.getByText('JBSWY3DPEHPK3PXP').waitFor(); await v.shot('authenticator-set-up');
  await page.getByLabel('6-digit code').fill('123456'); await page.getByRole('button', { name: 'Finish set-up' }).click(); await page.locator('.side').waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click(); await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await page.reload(); await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  assert.deepEqual(v.problems, []); await v.ctx.close();
});

test('losing access while the dashboard is open closes it at once', { skip }, async () => {
  const v = await visit(); await v.signIn('boss'); await v.settled();
  await v.page.route(`http://localhost:${API}/v1/admin/pulse`, (r) => r.fulfill({ status: 403, json: { error: { code: 'ADMIN_ONLY', message: DENIED } }, headers: { 'access-control-allow-origin': site } }));
  await v.page.getByText(DENIED, { exact: true }).waitFor({ timeout: 20_000 }); assert.equal(await v.page.locator('.side, .kpi').count(), 0); assert.equal(await signedIn(v.page), false); await v.ctx.close();
});

test('a session past its limit ends', { skip }, async () => {
  const v = await visit({ authAge: 0 }); await v.signIn('boss'); await v.settled();
  await v.page.route(`http://localhost:${API}/v1/admin/pulse`, (r) => r.fulfill({ status: 401, json: { error: { code: 'ADMIN_SESSION_EXPIRED', message: 'Your session reached its time limit. Sign in again.' } }, headers: { 'access-control-allow-origin': site } }));
  await v.page.getByText('Your session reached its time limit.').waitFor({ timeout: 20_000 }); assert.equal(await v.page.locator('.side').count(), 0); await v.ctx.close();
});

test('an unattended session warns, then ends', { skip }, async () => {
  const v = await visit(); await v.page.clock.install(); await v.signIn('boss');
  await v.page.clock.fastForward('18:10'); await v.page.getByRole('dialog', { name: 'Still there?' }).waitFor(); await v.page.getByRole('button', { name: 'Stay signed in' }).click();
  await v.page.clock.fastForward('10:00'); assert.equal(await v.page.locator('.side').count(), 1);
  await v.page.clock.fastForward('10:10'); await v.page.getByText('nothing happened for 20 minutes').waitFor(); assert.equal(await v.page.locator('.side').count(), 0); await v.ctx.close();
});
