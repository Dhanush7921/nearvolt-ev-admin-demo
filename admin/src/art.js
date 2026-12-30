// Original procedural SVG artwork (project-owned). All illustrations are stylised; none are photographs.
import { s, svgFrom } from './ui.js';

// A fixed sequence, so the drawn city always looks the same. It decorates only and never feeds a figure.
function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)); r.pick = (x) => x[Math.floor(r() * x.length)]; r.chance = (p) => r() < p;
  return r;
}

const defs = `
<linearGradient id="gEm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6BFFCB"/><stop offset="1" stop-color="#059669"/></linearGradient>
<linearGradient id="gGlass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="gGlow"><stop offset="0" stop-color="#6BFFCB" stop-opacity=".55"/><stop offset="1" stop-color="#6BFFCB" stop-opacity="0"/></radialGradient>`;

/* ---------- VOLT AI mascot: a rounded charging-pod character with 3D shading ---------- */
export function mascot(size = 160, mood = 'idle') {
  return svgFrom(`<svg class="mascot ${mood}" viewBox="0 0 200 220" width="${size}" height="${size * 1.1}" role="img" aria-label="VOLT AI mascot, an original friendly charging-pod character">
  <defs>${defs}
   <radialGradient id="mBody" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#E3F3EC"/><stop offset="1" stop-color="#9FC7B8"/></radialGradient>
   <radialGradient id="mVisor" cx=".4" cy=".35" r=".9"><stop offset="0" stop-color="#16463C"/><stop offset="1" stop-color="#05140F"/></radialGradient>
  </defs>
  <ellipse class="m-shadow" cx="100" cy="208" rx="46" ry="7" fill="#000" opacity=".22"/>
  <g class="m-bob">
   <path d="M100 14v20" stroke="#9FC7B8" stroke-width="5" stroke-linecap="round"/>
   <path class="m-bolt" d="M104 0l-12 14h8l-4 12 12-15h-8z" fill="url(#gEm)"/>
   <rect x="34" y="34" width="132" height="112" rx="52" fill="url(#mBody)"/>
   <rect x="34" y="34" width="132" height="112" rx="52" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>
   <rect x="50" y="58" width="100" height="62" rx="31" fill="url(#mVisor)"/>
   <path d="M62 66 q20 -8 46 -4" stroke="#fff" stroke-opacity=".28" stroke-width="5" fill="none" stroke-linecap="round"/>
   <g class="m-eyes" fill="#6BFFCB"><rect x="72" y="80" width="14" height="20" rx="7"/><rect x="114" y="80" width="14" height="20" rx="7"/></g>
   <path class="m-smile" d="M88 108 q12 8 24 0" stroke="#6BFFCB" stroke-width="4" fill="none" stroke-linecap="round"/>
   <circle cx="44" cy="96" r="9" fill="#BFE3D5"/><circle cx="156" cy="96" r="9" fill="#BFE3D5"/>
   <path d="M66 146 h68 v20 a14 14 0 0 1 -14 14 h-40 a14 14 0 0 1 -14 -14z" fill="url(#mBody)"/>
   <rect x="86" y="152" width="28" height="18" rx="5" fill="#0B2B26"/><path d="M101 154l-6 8h5l-2 6 7-9h-5z" fill="#6BFFCB"/>
   <path class="m-arm-l" d="M40 122 q-18 10 -14 30" stroke="#BFE3D5" stroke-width="10" fill="none" stroke-linecap="round"/>
   <path class="m-arm-r" d="M160 122 q20 -2 26 -22" stroke="#BFE3D5" stroke-width="10" fill="none" stroke-linecap="round"/>
  </g></svg>`);
}

/* ---------- Isometric coastal charging network (Vizag-inspired, illustrative) ---------- */
export function isoCity({ width = 760, compact = false } = {}) {
  const r = rng(2026), S = compact ? 15 : 18, c30 = Math.cos(Math.PI / 6), ox = 380, oy = 70;
  const P = (x, y, z = 0) => [ox + (x - y) * c30 * S, oy + (x + y) * 0.5 * S - z * S];
  const pts = (...a) => a.map((p) => p.join(',')).join(' ');
  let ground = '', sea = '', blocks = '', flows = '', cars = '';
  const N = 18;
  // land/sea split along a diagonal coastline (sea to the east, like the Bay of Bengal)
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
    const coast = x > 12 + Math.sin(y * 0.6) * 1.4 + (y > 12 ? 1 : 0);
    const poly = `<polygon points="${pts(P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1))}" class="${coast ? 'iso-sea' : (x + y) % 2 ? 'iso-land' : 'iso-land2'}"/>`;
    coast ? (sea += poly) : (ground += poly);
  }
  // hills to the west
  const hill = (x, y, w, hgt) => `<polygon class="iso-hill" points="${pts(P(x, y), P(x + w, y), P(x + w / 2, y + w / 2, hgt), P(x, y + w))}"/>`;
  ground += hill(0, 2, 4, 3.2) + hill(0, 7, 3, 2.2) + hill(1, 12, 3.5, 2.6);
  const box = (x, y, w, d, hgt, cls) => {
    const top = pts(P(x, y, hgt), P(x + w, y, hgt), P(x + w, y + d, hgt), P(x, y + d, hgt));
    const left = pts(P(x, y + d, 0), P(x + w, y + d, 0), P(x + w, y + d, hgt), P(x, y + d, hgt));
    const right = pts(P(x + w, y, 0), P(x + w, y + d, 0), P(x + w, y + d, hgt), P(x + w, y, hgt));
    return `<g class="${cls}"><polygon class="b-l" points="${left}"/><polygon class="b-r" points="${right}"/><polygon class="b-t" points="${top}"/></g>`;
  };
  const homes = [];
  const items = [];
  for (let x = 4; x < 12; x += 2) for (let y = 1; y < 17; y += 2) {
    if (r.chance(0.18)) continue;
    const tall = r.chance(0.22), hgt = tall ? 2 + r() * 3.2 : 0.7 + r() * 0.5;
    const isHome = !tall && r.chance(0.4);
    items.push({ x, y, hgt, tall, isHome });
  }
  items.sort((a, b) => a.x + a.y - (b.x + b.y));
  for (const it of items) {
    blocks += box(it.x + 0.2, it.y + 0.2, 1.3, 1.3, it.hgt, it.tall ? 'iso-tower' : it.isHome ? 'iso-home' : 'iso-house');
    if (it.isHome) { const [hx, hy] = P(it.x + 1.5, it.y + 0.85, 0.5); homes.push([hx, hy]); blocks += `<circle class="iso-pin" cx="${hx}" cy="${hy}" r="4"/><circle class="iso-pulse" cx="${hx}" cy="${hy}" r="4"/>`; }
  }
  // road loop + driving EVs
  const road = [P(3.2, 0.5), P(3.2, 17.5), P(12, 17.5)].map((p) => p.join(',')).join(' ');
  const coastRoad = `M${P(12.3, 0.5).join(',')} L${P(12.3, 17.5).join(',')}`;
  flows += `<polyline class="iso-road" points="${road}"/><path class="iso-road" d="${coastRoad}"/>`;
  cars += `<g class="iso-car"><rect x="-6" y="-3.5" width="12" height="7" rx="3"/><animateMotion dur="14s" repeatCount="indefinite" path="M${P(3.2, 0.5).join(',')} L${P(3.2, 17.5).join(',')} L${P(12, 17.5).join(',')}"/></g>`;
  cars += `<g class="iso-car alt"><rect x="-6" y="-3.5" width="12" height="7" rx="3"/><animateMotion dur="11s" repeatCount="indefinite" path="${coastRoad}"/></g>`;
  // energy links between nearby homes (peer-to-peer)
  for (let i = 0; i < homes.length - 1; i += 2) { const [a, b] = [homes[i], homes[i + 1]]; flows += `<path class="iso-flow" d="M${a[0]},${a[1]} Q${(a[0] + b[0]) / 2},${Math.min(a[1], b[1]) - 30} ${b[0]},${b[1]}"/>`; }
  const [lx, ly] = P(15.5, 9);
  return svgFrom(`<svg class="iso" viewBox="0 0 760 ${compact ? 420 : 470}" width="100%" role="img" aria-label="Illustrative isometric coastal city inspired by Visakhapatnam, showing home charging points connected by energy flows. Not a real map.">
   <defs>${defs}</defs>${sea}${ground}${flows}${blocks}${cars}
   <text class="iso-label" x="${lx}" y="${ly}">Bay of Bengal</text></svg>`);
}

/* ---------- Visakhapatnam map: real area positions, simplified coastline ---------- */
const SPAN = 0.5, WEST = 82.98, NORTH = 18.03, SHRINK = Math.cos((17.78 * Math.PI) / 180);
const at = (lat, lng) => [((lng - WEST) * SHRINK / SPAN) * 100, ((NORTH - lat) / SPAN) * 100];
/** Points along the shore, south to north: Gangavaram, Dolphin's Nose, RK Beach, Rushikonda, Bheemili. Rounded: for orientation only. */
const SHORE = [[17.53, 83.09], [17.62, 83.235], [17.68, 83.292], [17.714, 83.327], [17.745, 83.348], [17.782, 83.386], [17.85, 83.418], [17.89, 83.456], [18.03, 83.6]];
/** areas: rows of the server's area report. pin(area) gives { tone, size, text }. */
export function vizagMap(areas, { pin, onPin, label }) {
  const sea = `M${SHORE.map((p) => at(...p).map((n) => n.toFixed(1)).join(',')).join(' L')} L200,0 L200,100 Z`;
  const el = svgFrom(`<svg class="vmap" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" role="group">
   <defs>${defs}<radialGradient id="gHeat"><stop offset="0" stop-color="#F59E0B" stop-opacity=".55"/><stop offset=".5" stop-color="#059669" stop-opacity=".25"/><stop offset="1" stop-color="#059669" stop-opacity="0"/></radialGradient>
   <pattern id="grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" class="vm-grid"/></pattern></defs>
   <rect x="-100" width="300" height="100" class="vm-land"/><rect x="-100" width="300" height="100" fill="url(#grid)"/><path d="${sea}" class="vm-sea"/>
   <g class="vm-heat"></g><g class="vm-pins"></g><text x="84" y="72" class="vm-sea-label">Bay of Bengal</text></svg>`);
  el.setAttribute('aria-label', label);
  const heat = el.querySelector('.vm-heat'), pins = el.querySelector('.vm-pins'), most = Math.max(1, ...areas.map((a) => a.bookings));
  for (const a of areas) {
    const [x, y] = at(a.lat, a.lng), p = pin(a);
    if (a.bookings) heat.append(s('circle', { cx: x, cy: y, r: 4 + (a.bookings / most) * 9, fill: 'url(#gHeat)' }));
    const g = s('g', { class: `vm-pin ${p.tone}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, tabindex: '0', role: 'button', 'aria-label': `${a.name}: ${p.text}` }, s('circle', { r: p.size }), s('title', {}, `${a.name}: ${p.text}`));
    if (p.name) g.append(s('text', { y: -2.2 }, a.name));
    g.addEventListener('click', () => onPin(a)); g.addEventListener('keydown', (e) => e.key === 'Enter' && onPin(a));
    pins.append(g);
  }
  return el;
}

/* ---------- Animated electrical safety shield ---------- */
export function shield(size = 150) {
  return svgFrom(`<svg class="shield" viewBox="0 0 160 170" width="${size}" height="${size * 1.06}" role="img" aria-label="Animated electrical safety shield">
  <defs>${defs}</defs><circle cx="80" cy="82" r="72" fill="url(#gGlow)" class="sh-glow"/>
  <circle cx="80" cy="82" r="64" fill="none" stroke="url(#gEm)" stroke-width="2" stroke-dasharray="6 10" class="sh-ring"/>
  <path d="M80 18 L130 36 V82 C130 116 108 138 80 150 C52 138 30 116 30 82 V36 Z" fill="url(#gEm)"/>
  <path d="M80 18 L130 36 V82 C130 116 108 138 80 150 C52 138 30 116 30 82 V36 Z" fill="url(#gGlass)" opacity=".5"/>
  <path d="M84 46 L62 88 H80 L74 120 L100 74 H82 Z" fill="#fff"/>
  <path class="sh-check" d="M56 128 l8 8 l16 -16" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></svg>`);
}

/* ---------- Connector face illustrations (simplified, not to scale) ---------- */
export const CONNECTOR = { TYPE_2: 'Type 2 AC', CCS2: 'CCS2', BHARAT_AC001: 'Bharat AC-001', SOCKET_15A: '15 A socket', LECCS: 'LECCS', OTHER: 'Other' };
export function connector(type, size = 92) {
  const faces = {
    SOCKET_15A: `<circle cx="50" cy="50" r="40" class="cn-body"/><circle cx="50" cy="30" r="8" class="cn-pin"/><circle cx="34" cy="62" r="6" class="cn-pin"/><circle cx="66" cy="62" r="6" class="cn-pin"/>`,
    BHARAT_AC001: `<circle cx="50" cy="50" r="40" class="cn-body blue"/><circle cx="50" cy="50" r="30" class="cn-ring"/><circle cx="50" cy="24" r="6" class="cn-pin"/><circle cx="30" cy="62" r="5" class="cn-pin"/><circle cx="70" cy="62" r="5" class="cn-pin"/>`,
    TYPE_2: `<path d="M14 40 a36 36 0 0 0 72 0 v-6 h-72z" class="cn-body"/><g class="cn-pin">${[[30, 34], [50, 34], [70, 34], [24, 52], [50, 52], [76, 52], [50, 68]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i > 4 ? 7 : i > 2 ? 6 : 4}"/>`).join('')}</g>`,
    CCS2: `<path d="M14 26 a36 30 0 0 0 72 0 v-6 h-72z" class="cn-body"/><g class="cn-pin">${[[32, 22], [50, 22], [68, 22], [28, 36], [50, 38], [72, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5"/>`).join('')}</g><rect x="22" y="62" width="56" height="30" rx="14" class="cn-body"/><circle cx="38" cy="77" r="8" class="cn-pin"/><circle cx="62" cy="77" r="8" class="cn-pin"/>`,
  };
  const label = CONNECTOR[type] ?? type;
  return svgFrom(`<figure class="conn"><svg viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${label} connector face, simplified illustration">${faces[type] ?? '<circle cx="50" cy="50" r="40" class="cn-body"/>'}</svg><figcaption>${label}</figcaption></figure>`);
}

/* ---------- Driver / Host role cartoons ---------- */
export function roleArt(kind) {
  const driver = `<rect x="18" y="98" width="164" height="44" rx="20" class="ra-car"/><path d="M48 98 q20 -34 52 -34 h12 q24 0 40 34z" class="ra-car"/><path d="M62 96 q14 -22 38 -22 h8 v22z M114 74 h4 q16 0 28 22 h-32z" class="ra-glass"/>
   <circle cx="56" cy="142" r="15" class="ra-wheel"/><circle cx="144" cy="142" r="15" class="ra-wheel"/><circle cx="56" cy="142" r="6" class="ra-hub"/><circle cx="144" cy="142" r="6" class="ra-hub"/>
   <rect x="150" y="20" width="34" height="58" rx="7" class="ra-phone"/><rect x="154" y="27" width="26" height="40" rx="3" class="ra-screen"/><path d="M167 36 l-6 9 h5 l-3 8 9 -11 h-5z" fill="#6BFFCB"/>
   <circle cx="167" cy="48" r="16" class="ra-ping"/><rect x="164" y="110" width="12" height="8" rx="3" fill="#F59E0B" class="ra-low"/>`;
  const host = `<path d="M20 86 L80 40 L140 86 V150 H20 Z" class="ra-house"/><path d="M12 90 L80 34 L148 90" class="ra-roof"/><rect x="66" y="108" width="28" height="42" class="ra-door"/><rect x="34" y="96" width="22" height="20" class="ra-win"/><rect x="104" y="96" width="22" height="20" class="ra-win"/>
   <rect x="156" y="88" width="24" height="40" rx="6" class="ra-box"/><rect x="161" y="96" width="14" height="8" rx="2" fill="#6BFFCB"/><path d="M168 128 q0 22 -18 22" class="ra-cable"/>
   <circle cx="168" cy="72" r="10" class="ra-check"/><path d="M163 72 l4 4 l7 -8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  return svgFrom(`<svg class="role-art ${kind}" viewBox="0 0 200 170" role="img" aria-label="${kind === 'driver' ? 'Illustration of an EV driver requesting emergency charging on a phone' : 'Illustration of a verified homeowner offering a safety-checked charging point'}"><defs>${defs}</defs><ellipse cx="100" cy="158" rx="88" ry="8" class="ra-shadow"/>${kind === 'driver' ? driver : host}</svg>`);
}

/* ---------- How the pieces connect, with animated data packets. state: { api, database, signIn, payments } ---------- */
export function architecture(state) {
  const node = (x, y, w, t, sub, on, cls = '') => `<g class="ar-node ${cls} ${on ? '' : 'off'}" transform="translate(${x} ${y})"><rect width="${w}" height="54" rx="14"/><text x="${w / 2}" y="24" text-anchor="middle" class="ar-t">${t}</text><text x="${w / 2}" y="41" text-anchor="middle" class="ar-s">${sub}</text></g>`;
  const link = (d, dur, id, on) => `<path id="${id}" d="${d}" class="ar-link"/>${on ? `<circle r="3.5" class="ar-packet"><animateMotion dur="${dur}s" repeatCount="indefinite"><mpath href="#${id}"/></animateMotion></circle>` : ''}`;
  const { api, database, signIn, payments } = state;
  return svgFrom(`<svg class="arch" viewBox="0 0 760 330" width="100%" role="img" aria-label="The Android app and this dashboard call the NEARVOLT API. The API uses Firebase Authentication, Firestore and the payment gateway.">
   <defs>${defs}</defs>
   ${link('M150,62 C250,62 270,150 330,150', 3.2, 'l1', api)}${link('M150,240 C250,240 270,170 330,170', 3.8, 'l2', api)}
   ${link('M470,150 C540,150 560,60 600,60', 3, 'l3', signIn)}${link('M470,160 L600,160', 2.6, 'l4', database)}${link('M470,170 C540,170 560,260 600,260', 3.4, 'l5', payments)}
   ${node(20, 35, 130, 'Android app', 'Drivers and hosts', true)}${node(20, 213, 130, 'Dashboard', 'Staff only', true)}
   ${node(330, 133, 140, 'NEARVOLT API', api ? 'Answering' : 'Not answering', api, 'core')}
   ${node(600, 33, 140, 'Firebase Auth', signIn ? 'Configured' : 'Not configured', signIn)}${node(600, 133, 140, 'Database', database ? 'Answering' : 'Not answering', database)}${node(600, 233, 140, 'Payments', payments ? 'Configured' : 'Not configured', payments)}
  </svg>`);
}

export function loader() {
  return svgFrom(`<svg class="loader-art" viewBox="0 0 120 120" width="96" height="96" aria-hidden="true"><defs>${defs}</defs><circle cx="60" cy="60" r="44" fill="none" class="ld-track" stroke-width="6"/><circle cx="60" cy="60" r="44" fill="none" stroke="url(#gEm)" stroke-width="6" stroke-linecap="round" stroke-dasharray="70 210" class="ld-arc"/><path d="M64 34 L46 64 H60 L54 88 L76 56 H62 Z" fill="url(#gEm)" class="ld-bolt"/></svg>`);
}
export function emptyArt() {
  return svgFrom(`<svg class="empty-art" viewBox="0 0 160 110" width="140" aria-hidden="true"><defs>${defs}</defs><ellipse cx="80" cy="96" rx="60" ry="8" class="ra-shadow"/><rect x="40" y="30" width="80" height="56" rx="12" class="em-box"/><path d="M40 46 h80" class="em-line"/><circle cx="80" cy="66" r="10" fill="none" stroke="url(#gEm)" stroke-width="3"/><path d="M87 73 l9 9" stroke="url(#gEm)" stroke-width="3" stroke-linecap="round"/><path d="M112 18 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" fill="#6BFFCB"/></svg>`);
}

/* Custom EV iconography for navigation (stroke icons, original) */
const I = {
  overview: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>',
  command: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><path d="M12.8 6.8 10.4 10.4h2.8l-1 3.2 2.6-3.8h-2.8z"/>',
  hosts: '<path d="M3 11 12 4l9 7v9H3z"/><path d="M15 20v-5h4"/><path d="M17 12v3"/>',
  drivers: '<path d="M4 15h16l-1.5-5.5A2 2 0 0 0 16.6 8H7.4a2 2 0 0 0-1.9 1.5z"/><circle cx="7.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="16.5" r="1.5"/>',
  operations: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/><path d="M19 4l1 3"/>',
  catalogue: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  volt: '<rect x="5" y="6" width="14" height="11" rx="5"/><path d="M9.5 11h.01M14.5 11h.01"/><path d="M12 3v3"/><path d="M9 20h6"/>',
  finance: '<path d="M7 6h10M7 10h10M13 10c0 4-6 4-6 4l7 6"/><path d="M7 6c5 0 6 4 6 4"/>',
  security: '<path d="M12 3 19 6v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  cases: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12.5h5"/>',
  transactions: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  payouts: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v0M17.5 14.5v0"/>',
  reports: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 17v-3M12 17v-6M15 17v-4"/>',
  pricing: '<path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
  notifications: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  launch: '<path d="M5 19c1-4 3-7 7-11 2-2 5-3 7-3 0 2-1 5-3 7-4 4-7 6-11 7z"/><path d="M9 15l-2-2"/><circle cx="14.5" cy="9.5" r="1.5"/>',
};
export const icon = (name) => svgFrom(`<svg class="ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name]}</svg>`);
