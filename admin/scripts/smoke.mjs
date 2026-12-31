// Checks a published dashboard and its API from outside, without signing in. node scripts/smoke.mjs https://dashboard https://api
const [site, api] = process.argv.slice(2).map((x) => x?.replace(/\/$/, ''));
if (!site || !api) { console.error('Use: node scripts/smoke.mjs DASHBOARD_ADDRESS API_ADDRESS'); process.exit(2); }
let bad = 0;
const check = (name, ok, seen = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${seen}`}`); if (!ok) bad++; };
const get = (u, o = {}) => fetch(u, { signal: AbortSignal.timeout(90_000), redirect: 'manual', ...o });

const page = await get(`${site}/`), html = await page.text(), h = (n) => page.headers.get(n) ?? '';
check('the page answers', page.status === 200, page.status);
check('it may not be framed', h('x-frame-options') === 'DENY' && h('content-security-policy').includes("frame-ancestors 'none'"));
check('it is kept out of search engines', h('x-robots-tag').includes('noindex'));
check('it calls only this API', html.includes(`connect-src 'self' ${api} `));
for (const [, f] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) { const r = await get(site + f); check(`${f} loads`, r.status === 200, r.status); }
const ready = await get(`${api}/ready`); check('the API is ready', ready.status === 200, ready.status);
const open = await get(`${api}/v1/admin/overview`); check('the API refuses strangers', open.status === 401, open.status);
const pre = (origin) => get(`${api}/v1/admin/overview`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } }).then((r) => r.headers.get('access-control-allow-origin'));
check('the API accepts this dashboard', (await pre(site)) === site, 'Set CORS_ORIGINS on the server to this address.');
check('the API refuses other websites', !(await pre('https://not-nearvolt.example')));
if (bad) { console.error(`${bad} checks failed`); process.exit(1); }
