// Keeps every open view current. The server gives a number that changes whenever anything was saved; when it does, open views read again.
import * as api from './api.js';

export const sync = { state: 'reconnecting', at: null, unread: 0 };
const EVERY = 8_000, FAILURES = 3;
let revision = null, failures = 0, timer = null, running = false, busy = false;

function tell(state) { sync.state = state; document.dispatchEvent(new Event('nv:sync')); }
export async function beat() {
  if (busy) return;
  busy = true;
  try {
    const p = await api.get('/pulse');
    if (!running) return;
    failures = 0; sync.at = p.at; sync.unread = p.unread;
    const changed = revision !== null && p.revision !== revision;
    revision = p.revision;
    tell('live');
    if (changed) document.dispatchEvent(new Event('nv:changed'));
  } catch (e) {
    if (!running) return;
    // Too many requests is not an outage; the next beat will do.
    if (e.code !== 'RATE_LIMITED') failures++;
    tell(!navigator.onLine || failures >= FAILURES ? 'offline' : 'reconnecting');
  } finally { busy = false; }
}
function schedule() {
  clearTimeout(timer);
  if (running && !document.hidden) timer = setTimeout(async () => { await beat(); schedule(); }, failures ? Math.min(EVERY * failures, 60_000) : EVERY);
}
const wake = async () => { if (running && !document.hidden) { await beat(); schedule(); } };
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);
window.addEventListener('offline', () => running && tell('offline'));
document.addEventListener('nv:saved', () => { if (running) { document.dispatchEvent(new Event('nv:changed')); void wake(); } });
export function start() { running = true; revision = null; failures = 0; void wake(); }
export function stop() { running = false; clearTimeout(timer); revision = null; sync.at = null; sync.unread = 0; }
