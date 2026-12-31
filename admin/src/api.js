// The only way this dashboard reaches data. Nothing here falls back to made-up values: a failed request is an error the person sees.
export class ApiError extends Error {
  constructor(code, message, status = 0, extra = {}) { super(message); this.code = code; this.status = status; this.fields = extra.fields; this.requestId = extra.requestId; }
}
let base = '', session = null;
/** session: { token(force) → string|null, appCheck() → string|null, reauth() → Promise, ended(why) } */
export function connect(url, s) { base = url.replace(/\/$/, '') + '/v1/admin'; session = s; }

/** The free server sleeps when nobody uses it and needs up to a minute to wake. */
const TIMEOUT = 75_000;
async function once(method, path, body, force) {
  const token = await session.token(force);
  if (!token) throw new ApiError('UNAUTHENTICATED', 'You are signed out.', 401);
  const appCheck = await session.appCheck();
  let r;
  try {
    r = await fetch(base + path, {
      method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(TIMEOUT),
      headers: { authorization: `Bearer ${token}`, ...(appCheck && { 'x-firebase-appcheck': appCheck }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch { throw new ApiError('OFFLINE', navigator.onLine ? 'The server did not answer. Try again in a moment.' : 'You are offline.'); }
  if (r.status === 204) return null;
  const jpeg = r.headers.get('content-type')?.startsWith('image/');
  if (r.ok && jpeg) return r.blob();
  const out = await r.json().catch(() => null);
  if (r.ok && out) return out;
  throw new ApiError(out?.error?.code ?? 'SERVER', out?.error?.message ?? 'The server answered with an error.', r.status, out?.error);
}

const ENDED = ['ADMIN_SESSION_EXPIRED', 'ADMIN_ONLY', 'MFA_REQUIRED'];
async function send(method, path, body) {
  try { return await once(method, path, body, false); }
  catch (e) {
    // A token can run out between two requests. Ask for a new one once.
    if (e.code === 'UNAUTHENTICATED' && e.status === 401) {
      try { return await once(method, path, body, true); }
      catch (again) { if (again.code === 'UNAUTHENTICATED') session.ended('Your session has ended. Sign in again.'); throw again; }
    }
    if (ENDED.includes(e.code)) { session.ended(e.message, e.code); throw e; }
    if (e.code === 'REAUTH_REQUIRED') { await session.reauth(); return once(method, path, body, true); }
    throw e;
  }
}
const query = (q) => { const s = new URLSearchParams(Object.entries(q ?? {}).filter(([, v]) => v !== '' && v != null)).toString(); return s ? `?${s}` : ''; };
export const get = (path, q) => send('GET', path + query(q));
/** Saves, then tells every open view to read again. */
const save = async (method, path, body) => { const out = await send(method, path, body); document.dispatchEvent(new Event('nv:saved')); return out; };
export const post = (path, body) => save('POST', path, body);
export const put = (path, body) => save('PUT', path, body);
/** For reads that use POST, such as reports. */
export const postQuiet = (path, body) => send('POST', path, body);
/** For the session checks in auth.js, which handle every refusal themselves. */
export const raw = (method, path) => once(method, path, undefined, false);
/** The first read after a quiet spell. While the server starts, requests can fail at once with no usable answer, so ask again
 *  for a while. A real answer from the server, a refusal included, is passed on at once. */
export async function patient(path, { wait = 90_000, gap = 3000 } = {}) {
  const until = Date.now() + wait;
  for (;;) {
    try { return await raw('GET', path); }
    catch (e) { if (!(e.code === 'OFFLINE' || (e.code === 'SERVER' && e.status >= 502)) || !navigator.onLine || Date.now() + gap > until) throw e; }
    await new Promise((ok) => setTimeout(ok, gap));
  }
}
