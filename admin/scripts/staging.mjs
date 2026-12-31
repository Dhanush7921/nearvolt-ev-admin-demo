// Publishes the dashboard to the STAGING project from your own computer and puts the first Super Admin on the staff list.
//   node scripts/staging.mjs "C:\path\staging-key.json"
// Safe to run again: each step checks what is already there. The key stays on this computer: it is not printed, copied or uploaded.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const PROJECT = 'nearvolt-ev-v14-staging', API = 'https://nearvolt-ev-v14-api-staging.onrender.com', SITE = `https://${PROJECT}.web.app`, DOMAIN = 'admin-staging.nearvoltev.com';
const APP = 'NEARVOLT EV Admin', TOOLS = 'npx -y firebase-tools@15';
const admin = fileURLToPath(new URL('..', import.meta.url)), backend = process.env.NEARVOLT_BACKEND ?? fileURLToPath(new URL('../../../backend', import.meta.url));
const stop = (text) => { console.error(`\nSTOPPED: ${text}`); process.exit(1); };
const say = (n, text) => console.log(`\n[${n}/8] ${text}`);

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) stop(`Node.js 22.12 or newer is needed. This is ${process.versions.node}. Get it from https://nodejs.org`);
const file = process.argv[2];
if (!file || !existsSync(file)) stop('Give the path of the staging key file, in quotes: node scripts/staging.mjs "C:\\path\\staging-key.json"');
let key;
try { key = JSON.parse(readFileSync(file, 'utf8')); } catch { stop('That file is not a Firebase key (JSON).'); }
if (key.project_id !== PROJECT || !key.private_key) stop(`That key belongs to "${key.project_id ?? 'no project'}". Only the key of ${PROJECT} is accepted, so production cannot be changed by mistake.`);
if (!existsSync(`${backend}/firestore.rules`)) stop(`The server's code was not found in ${backend}.`);
const KEY = { FIREBASE_SERVICE_ACCOUNT_B64: Buffer.from(JSON.stringify(key)).toString('base64') };

// Every command below is fixed text, so the shell (needed for npm and npx on Windows) never sees anything typed in.
const run = (command, { cwd = admin, env = {}, may = false } = {}) => {
  const r = spawnSync(command, { cwd, shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0 && !may) stop(`"${command}" did not finish. The reason is just above. Fix it and run this again.`);
  return r.status === 0;
};
const ask = (command) => {
  const r = spawnSync(`${TOOLS} ${command} --json`, { cwd: admin, shell: true, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] });
  try { return JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))).result ?? null; } catch { return null; }
};
const node = (args, options) => {
  const r = spawnSync(process.execPath, args, { cwd: admin, stdio: 'inherit', ...options, env: { ...process.env, ...options?.env } });
  return r.status === 0;
};

say(1, 'Installing what the dashboard and the server scripts need');
run('npm ci --no-audit --no-fund'); run('npm ci --no-audit --no-fund', { cwd: backend });

say(2, 'Signing in to Firebase (a browser window may open)');
const mine = () => (ask('projects:list') ?? []).some((p) => p.projectId === PROJECT);
if (!mine()) { run(`${TOOLS} login --reauth`); if (!mine()) stop(`That Google account cannot open ${PROJECT}. Run this again and choose the account that made the project.`); }

say(3, 'Publishing the closed database rules and the indexes');
run(`${TOOLS} deploy --only firestore --project ${PROJECT} --non-interactive`, { cwd: backend });

say(4, 'Finding the web app of the dashboard');
// A web app made by hand in the console has any name: the only one there is used, rather than making a second.
const app = () => { const all = ask(`apps:list WEB --project ${PROJECT}`) ?? []; return all.find((a) => a.displayName === APP) ?? (all.length === 1 ? all[0] : undefined); };
if (!app()) { console.log(`If it asks for a Hosting site, press Enter to accept "${PROJECT}".`); run(`${TOOLS} apps:create WEB "${APP}" --project ${PROJECT}`); }
const chosen = app(), appId = chosen?.appId;
if (!/^[\w:]+$/.test(appId ?? '')) stop('The web app was not found after making it. Run this again.');
const web = ask(`apps:sdkconfig WEB ${appId} --project ${PROJECT}`)?.sdkConfig;
if (web?.projectId !== PROJECT) stop('Firebase did not give the settings of the web app. Run this again.');
console.log(`Using the web app "${chosen.displayName ?? appId}". Its settings go to the build as environment variables and are not saved in a file.`);

say(5, 'Building and publishing the dashboard');
const settings = { ADMIN_ENVIRONMENT: 'staging', ADMIN_API_URL: API, ADMIN_FIREBASE_API_KEY: web.apiKey, ADMIN_FIREBASE_AUTH_DOMAIN: web.authDomain, ADMIN_FIREBASE_PROJECT_ID: web.projectId, ADMIN_FIREBASE_APP_ID: web.appId };
if (!node(['scripts/build.mjs'], { env: settings })) stop('The dashboard was not built.');
run(`${TOOLS} deploy --only hosting --project ${PROJECT}`);
let smoke = node(['scripts/smoke.mjs', SITE, API]);
// Google sign-in opens a hidden Firebase page in a frame. It must not have picked up this site's "may not be framed" rule.
const frame = await fetch(`https://${web.authDomain}/__/auth/iframe`).catch(() => null);
const framed = !!frame?.ok && !frame.headers.get('x-frame-options') && !/frame-ancestors 'none'/.test(frame.headers.get('content-security-policy') ?? '');
console.log(framed ? 'ok   Google sign-in can open' : 'FAIL Google sign-in page cannot be framed. Send this line to Claude.');

say(6, 'Allowing authenticator codes');
if (!node(['scripts/enable-totp.mjs'], { cwd: backend, env: KEY })) stop('Authenticator codes were not allowed. Check that Authentication was upgraded to Identity Platform, then run this again.');

say(7, `Connecting ${DOMAIN}`);
const connected = node(['scripts/admin-domain.mjs', DOMAIN], { cwd: backend, env: KEY });
const live = !!(await fetch(`https://${DOMAIN}/`, { signal: AbortSignal.timeout(20_000) }).catch(() => null))?.ok;
if (live) smoke = node(['scripts/smoke.mjs', `https://${DOMAIN}`, API]) && smoke;
else console.log(`https://${DOMAIN} does not open yet. After the DNS records are added, the certificate can take up to 24 hours.`);

say(8, 'First Super Admin');
console.log(`Open ${SITE} and choose Google, with the account you want for staff work.\nIt will say "Access denied": that is right, the account is not on the list yet. Do not use an account you need in the Android app.`);
const io = createInterface({ input: process.stdin, output: process.stdout });
let done = false;
for (let i = 0; i < 5 && !done; i++) {
  const email = (await io.question('\nThen type the email address of that account here. Already have a Super Admin? Press Enter to skip: ')).trim();
  if (!email) { done = true; break; }
  const name = (await io.question('Full name to show in the dashboard: ')).trim();
  done = /^\S+@\S+$/.test(email) && !!name && node(['scripts/grant-admin.mjs', email, 'super_admin', name], { cwd: backend, env: KEY });
  if (!done) console.log('Not added. Sign in on the page once with that account, then try again.');
}
io.close();
if (!done) stop('No Super Admin was added. Run this again when the account has signed in once.');
console.log(`\nFinished. The server lets in only the address in ADMIN_EMAIL (Render > nearvolt-ev-v14-api-staging > Environment).\nSign in at ${SITE}. The first time, scan the picture with an authenticator app.`);
if (!connected) stop(`The dashboard is published, but ${DOMAIN} needs the steps by hand that are shown under [7/8].`);
if (!smoke || !framed) stop('The dashboard is published, but a check marked FAIL needs attention. Send those lines to Claude.');
