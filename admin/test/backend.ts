// The real NEARVOLT backend for the end-to-end test, with its memory store and one finished day of made-up test records.
// Only the sign-in service and the payment gateway are stand-ins. Never part of what is built or published.
import { createServer } from 'node:http';
import { arriveAndStart, FakeGateway, sign } from '@backend/test/flows.js';
import { booking, call, clock, listing, liveListing, register, security, testApp } from '@backend/test/helpers.js';
import { MemoryStore } from '@backend/src/store.js';

const [apiPort, controlPort, origin] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]!];
let shift = 0;
Object.defineProperty(clock, 't', { get: () => Date.now() + shift, set: (v: number) => { shift = v - Date.now(); } });

// Browser tokens are unsigned test tokens. The backend's own test tokens still work for the app side.
const plain = security.verifyUser.bind(security);
const authenticator = new Set(['boss', 'ops', 'fin', 'sup', 'ro']);
security.verifyUser = async (t, strict) => {
  if (t.split('.').length !== 3) return plain(t, strict);
  const p = JSON.parse(Buffer.from(t.split('.')[1]!, 'base64url').toString());
  if (p.exp * 1000 < Date.now()) throw new Error('expired');
  return { uid: p.sub, email: p.email, contactVerified: true, emailVerified: p.email_verified === true, provider: p.firebase?.sign_in_provider ?? '', admin: p.role === 'admin', mfa: p.firebase?.sign_in_second_factor === 'totp', authTime: p.auth_time };
};
const accounts = security.accounts.bind(security);
security.accounts = async (ids) => (await accounts(ids)).map((a) => ({ ...a, mfa: authenticator.has(a.uid) }));

const gateway = new FakeGateway(), store = new MemoryStore();
const app = await testApp({ CORS_ORIGINS: origin, RATE_LIMIT_PER_MINUTE: '10000' }, store, { gateway });
const ok = async (p: Promise<{ status: number; body: any }>) => { const r = await p; if (r.status >= 300) throw new Error(JSON.stringify(r.body)); return r.body; };
async function finished(listingId: string, driver = 'd', pay = true) {
  const was = shift;
  const b = await ok(call(app, `${driver}+verified`, 'POST', '/v1/bookings', await booking(app, listingId, { startsIn: 0, energyKwh: 30 })));
  await ok(call(app, 'host', 'POST', `/v1/bookings/${b.id}/accept`));
  await ok(arriveAndStart(app, b.id, (await call(app, driver, 'GET', `/v1/bookings/${b.id}`)).body.arrivalCode));
  clock.t += 3_540_000;
  await ok(call(app, 'host', 'POST', `/v1/bookings/${b.id}/complete`, { energyKwh: 36 }));
  shift = was;
  if (pay) {
    const { orderId } = await ok(call(app, driver, 'POST', `/v1/bookings/${b.id}/pay`));
    const paymentId = gateway.pay(orderId, { feePaise: 850, method: 'upi' });
    await ok(call(app, driver, 'POST', `/v1/bookings/${b.id}/pay/confirm`, { paymentId, signature: sign('key', `${orderId}|${paymentId}`) }));
  }
  return b.id as string;
}
const live = await liveListing(app, 'host+verified', { powerKw: 40 });
const paid = await finished(live);
await ok(call(app, 'd1+verified', 'POST', '/v1/support/tickets', { topic: 'OTHER', message: 'I cannot find the charger', transcript: [] }));
await ok(call(app, 'd+verified', 'POST', '/v1/claims', { bookingId: paid, kind: 'WRONG_AMOUNT', description: 'The meter reading looks wrong to me' }));
await ok(call(app, 'd2+verified', 'POST', '/v1/incidents', { category: 'OTHER', description: 'A loose cover near the socket' }));
await register(app, 'newhost+verified', 'host');
// A title that would run as code if any screen put it on the page as HTML, or as a formula in a spreadsheet.
const attack = '=1+1<img src=x onerror="window.hacked=1">';
const pending = (await ok(call(app, 'newhost+verified', 'POST', '/v1/host/listings', listing({ title: attack })))).id as string;
await ok(call(app, 'newhost+verified', 'POST', `/v1/host/listings/${pending}/submit`));

let server = '';
const actions: Record<string, (q: URLSearchParams) => Promise<unknown>> = {
  async ids() { return { live, paid, pending, attack }; },
  /** The same calls the Android app makes. */
  async app(q) { return call(app, q.get('as'), q.get('method') ?? 'GET', q.get('path')!, q.get('body') ? JSON.parse(q.get('body')!) : undefined); },
  async book() { return ok(call(app, 'd3+verified', 'POST', '/v1/bookings', await booking(app, live, { startsIn: 120 + Math.floor(Math.random() * 20) * 90 }))); },
  async stop() { await new Promise((r) => { app.server.close(r); app.server.closeAllConnections(); }); return {}; },
  async start() { await new Promise<void>((r) => app.server.listen(apiPort, '127.0.0.1', r)); return {}; },
};
createServer((q, r) => {
  const u = new URL(q.url!, 'http://x');
  void actions[u.pathname.slice(1)]!(u.searchParams).then((x) => r.end(JSON.stringify(x)), (e) => { r.statusCode = 500; r.end(String(e)); });
}).listen(controlPort, '127.0.0.1');
server = await app.listen({ host: '127.0.0.1', port: apiPort });
console.log('ready', server);
