// Builds the dashboard into dist-admin/. It takes its settings from the environment and stops, naming what is missing,
// rather than make a page that cannot sign anyone in. None of these settings is a secret: a browser app cannot hold one.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), env = process.env;
const NEEDED = ['ADMIN_ENVIRONMENT', 'ADMIN_API_URL', 'ADMIN_FIREBASE_API_KEY', 'ADMIN_FIREBASE_AUTH_DOMAIN', 'ADMIN_FIREBASE_PROJECT_ID', 'ADMIN_FIREBASE_APP_ID'];
const stop = (text) => { console.error(text); process.exit(1); };
const missing = NEEDED.filter((n) => !env[n]?.trim());
if (missing.length) stop(`Not built. Set: ${missing.join(', ')}`);
const environment = env.ADMIN_ENVIRONMENT.trim();
if (!['development', 'staging', 'production'].includes(environment)) stop('ADMIN_ENVIRONMENT must be development, staging or production.');
const api = new URL(env.ADMIN_API_URL.trim());
if (api.protocol !== 'https:' && !(environment === 'development' && api.hostname === 'localhost')) stop('ADMIN_API_URL must start with https.');
if (/^(sk-|rzp_live_|rzp_test_|-----BEGIN)/.test(NEEDED.map((n) => env[n]).join('\n')) || NEEDED.some((n) => /PRIVATE KEY|"private_key"|^sk-|^rzp_/.test(env[n]))) stop('One of the settings looks like a secret. Secrets belong only on the server.');

let commit = env.GITHUB_SHA?.slice(0, 7);
try { commit ??= execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: at('.') }).toString().trim(); } catch { commit ??= 'local'; }
const appCheckKey = env.ADMIN_APP_CHECK_SITE_KEY?.trim() || null, authDomain = env.ADMIN_FIREBASE_AUTH_DOMAIN.trim();
const config = { environment, build: commit, api: api.origin, firebase: { apiKey: env.ADMIN_FIREBASE_API_KEY.trim(), authDomain, projectId: env.ADMIN_FIREBASE_PROJECT_ID.trim(), appId: env.ADMIN_FIREBASE_APP_ID.trim(), appCheckKey } };

const out = at('dist-admin');
await rm(out, { recursive: true, force: true }); await mkdir(out);
const r = await build({
  entryPoints: [at('src/main.js')], outdir: `${out}/assets`, bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, metafile: true, legalComments: 'linked', entryNames: 'app-[hash]', chunkNames: 'part-[hash]', assetNames: '[name]-[hash]', publicPath: '/assets',
  loader: { '.svg': 'file', '.woff': 'file' }, define: { __CONFIG__: JSON.stringify(config), __PASSWORD__: String(environment === 'development') }, logLevel: 'warning',
});
const [js, o] = Object.entries(r.metafile.outputs).find(([, x]) => x.entryPoint?.endsWith('src/main.js'));
const url = (p) => `/assets/${p.split('/').at(-1)}`;

const google = 'https://apis.google.com', captcha = 'https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/';
const csp = [
  "default-src 'none'", `script-src 'self' ${google}${appCheckKey ? ` ${captcha}` : ''}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
  `connect-src 'self' ${api.origin} https://identitytoolkit.googleapis.com https://securetoken.googleapis.com${appCheckKey ? ' https://content-firebaseappcheck.googleapis.com https://www.google.com/recaptcha/' : ''}`,
  `frame-src https://${authDomain}${appCheckKey ? ' https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/' : ''}`, "object-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');
const page = (await readFile(at('src/page.html'), 'utf8')).replace('%CSP%', csp).replace('%CSS%', url(o.cssBundle)).replace('%JS%', url(js));
await writeFile(`${out}/index.html`, page);
await cp(at('src/theme-init.js'), `${out}/theme-init.js`); await cp(at('src/mark.svg'), `${out}/favicon.svg`); await writeFile(`${out}/robots.txt`, 'User-agent: *\nDisallow: /\n');

// The last guard: made-up records from the demonstration, or a secret, must never be in what is published.
for (const f of await readdir(out, { recursive: true })) {
  if (!/\.(js|css|html|txt|svg)$/.test(f)) continue;
  const text = await readFile(`${out}/${f}`, 'utf8');
  const bad = ['NV_CEO_DEMO_ONLY', 'SYNTHETIC DATA', 'demo.nearvolt.invalid', '-----BEGIN PRIVATE KEY', 'rzp_live_', 'rzp_test_', 'sk-ant-'].find((w) => text.includes(w));
  if (bad) stop(`Not published: ${f} contains "${bad}".`);
}
console.log(`Built ${environment} dashboard ${commit} for ${api.origin} into dist-admin/`);
