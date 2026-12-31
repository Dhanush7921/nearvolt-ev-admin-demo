import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
/** Loads one source file with its imports, the way the build does. */
async function load(path) {
  const r = await build({ entryPoints: [root + path], bundle: true, format: 'esm', write: false, platform: 'neutral' });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
}
const make = (env) => spawnSync(process.execPath, ['scripts/build.mjs'], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env }, encoding: 'utf8' });
const GOOD = { ADMIN_ENVIRONMENT: 'staging', ADMIN_API_URL: 'https://api.example.test', ADMIN_FIREBASE_API_KEY: 'k', ADMIN_FIREBASE_AUTH_DOMAIN: 'x.firebaseapp.com', ADMIN_FIREBASE_PROJECT_ID: 'x', ADMIN_FIREBASE_APP_ID: '1:1:web:1' };

test('CSV quotes text and disarms formulas, and leaves numbers alone', async () => {
  const { csv } = await load('src/export.js');
  assert.equal(csv({ columns: ['A', 'B'], rows: [['x "y", z', -5], ['=1+1', null], ['-cmd', 3.5]] }), '\uFEFFA,B\r\n"x ""y"", z",-5\r\n\'=1+1,\r\n\'-cmd,3.5\r\n');
});
test('XLSX is a valid workbook with the same cells', async () => {
  const { xlsx } = await load('src/export.js');
  const file = `${process.env.TMPDIR ?? '/tmp'}/nearvolt-report-${process.pid}.xlsx`;
  await (await import('node:fs/promises')).writeFile(file, Buffer.from(await xlsx({ columns: ['Name', 'Paise'], rows: [['A & <b> ₹ తెలుగు', 12.5], ['=1+1', null]] }).arrayBuffer()));
  const out = execFileSync('python3', ['-I', '-c', 'import sys,zipfile,xml.dom.minidom as m\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\n[m.parseString(z.read(n)) for n in z.namelist()]\nprint(z.read("xl/worksheets/sheet1.xml").decode())', file], { encoding: 'utf8' });
  assert.match(out, /A &amp; &lt;b&gt; ₹ తెలుగు/); assert.match(out, /<v>12\.5<\/v>/); assert.match(out, /=1\+1/); assert.doesNotMatch(out, /<f>/);
});
test('money, unknown amounts and days in India', async () => {
  globalThis.document ??= { addEventListener() {} };
  const { money, today, addDays } = await load('src/ui.js');
  assert.equal(money(null), 'Not known'); assert.equal(money(0), '₹0'); assert.equal(money(1234567), '₹12,345.67'); assert.equal(money(-500), '−₹5');
  assert.match(today(), /^\d{4}-\d\d-\d\d$/); assert.equal(addDays('2028-02-28', 2), '2028-03-01');
});
test('the build stops, naming what is missing, and refuses secrets and plain http', () => {
  const r = make({ ...GOOD, ADMIN_API_URL: '', ADMIN_FIREBASE_APP_ID: '' });
  assert.equal(r.status, 1); assert.match(r.stderr, /ADMIN_API_URL, ADMIN_FIREBASE_APP_ID/);
  assert.equal(make({ ...GOOD, ADMIN_API_URL: 'http://api.example.test' }).status, 1);
  assert.equal(make({ ...GOOD, ADMIN_FIREBASE_API_KEY: 'rzp_live_x' }).status, 1);
});
test('staging and production open with Google only, and hold no email address', async () => {
  for (const ADMIN_ENVIRONMENT of ['staging', 'production', 'development']) {
    assert.equal(make({ ...GOOD, ADMIN_ENVIRONMENT }).status, 0);
    const files = execFileSync('find', ['dist-admin/assets', '-name', 'app-*.js'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
    const text = (await Promise.all(files.map((f) => readFile(root + f, 'utf8')))).join('\n');
    assert.equal(text.includes('Forgot password'), ADMIN_ENVIRONMENT === 'development'); assert.match(text, /Continue with Google/);
    assert.doesNotMatch(text, /@(gmail|nearvolt)|ADMIN_EMAIL/i);
  }
});
test('the source holds no internal share, no demonstration records and no way around sign-in', async () => {
  const files = execFileSync('find', ['src', '-name', '*.js'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  const text = (await Promise.all(files.map((f) => readFile(root + f, 'utf8')))).join('\n');
  assert.doesNotMatch(text, /share\D{0,20}20|synthetic|Math\.random|localhost|demo\.nearvolt/i);
});
