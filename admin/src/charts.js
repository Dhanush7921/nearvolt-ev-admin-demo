// SVG charts with self-drawing strokes and gradient fills.
import { s, h } from './ui.js';
let uid = 0;

function tip(svg) {
  const t = h('div', { class: 'chart-tip', role: 'status', hidden: true });
  return { el: t, show(x, y, ...kids) { t.hidden = false; t.replaceChildren(...kids); t.style.left = x + 'px'; t.style.top = y + 'px'; }, hide() { t.hidden = true; } };
}

/** Smooth area chart. series: [{ name, values, tone }] */
export function areaChart({ labels, series, height = 220, format = (v) => v, ariaLabel }) {
  const W = 640, H = height, P = { l: 44, r: 12, t: 16, b: 28 };
  const all = series.flatMap((x) => x.values), min = Math.min(0, ...all) * 1.12, max = Math.max(1, ...all) * 1.12;
  const X = (i) => P.l + (i / Math.max(1, labels.length - 1)) * (W - P.l - P.r);
  const Y = (v) => H - P.b - ((v - min) / (max - min)) * (H - P.t - P.b);
  const id = ++uid;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': ariaLabel || series.map((x) => x.name).join(', ') });
  const defs = s('defs');
  svg.append(defs);
  for (let g = 0; g <= 4; g++) { const v = min + ((max - min) / 4) * g; svg.append(s('line', { x1: P.l, x2: W - P.r, y1: Y(v), y2: Y(v), class: 'grid' }), s('text', { x: P.l - 8, y: Y(v) + 4, class: 'axis', 'text-anchor': 'end' }, format(Math.round(v)))); }
  const step = Math.ceil(labels.length / 8);
  labels.forEach((l, i) => i % step === 0 && svg.append(s('text', { x: X(i), y: H - 8, class: 'axis', 'text-anchor': 'middle' }, l)));
  series.forEach((sr, si) => {
    const pts = sr.values.map((v, i) => [X(i), Y(v)]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`; }
    const gid = `ag${id}-${si}`;
    defs.append(s('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, class: `stop-${sr.tone || 'em'}`, 'stop-opacity': 0.42 }), s('stop', { offset: 1, class: `stop-${sr.tone || 'em'}`, 'stop-opacity': 0 })));
    const clip = `cl${id}-${si}`;
    defs.append(s('clipPath', { id: clip }, s('rect', { x: 0, y: 0, width: W, height: H, class: 'wipe' })));
    svg.append(s('path', { d: `${d} L${pts.at(-1)[0]},${Y(0)} L${pts[0][0]},${Y(0)} Z`, fill: `url(#${gid})`, 'clip-path': `url(#${clip})`, class: 'area' }));
    svg.append(s('path', { d, class: `line tone-${sr.tone || 'em'}`, pathLength: 1 }));
  });
  const cursor = s('line', { class: 'cursor', y1: P.t, y2: H - P.b, x1: -10, x2: -10 });
  svg.append(cursor);
  const wrap = h('div', { class: 'chart-wrap' }, svg);
  const tt = tip(); wrap.append(tt.el);
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(labels.length - 1, Math.round(((x - P.l) / (W - P.l - P.r)) * (labels.length - 1))));
    cursor.setAttribute('x1', X(i)); cursor.setAttribute('x2', X(i));
    tt.show((X(i) / W) * r.width, 8, h('b', {}, labels[i]), ...series.map((sr) => h('span', {}, h('i', { class: `dot tone-${sr.tone || 'em'}` }), `${sr.name}: ${format(sr.values[i])}`)));
  });
  svg.addEventListener('pointerleave', () => { tt.hide(); cursor.setAttribute('x1', -10); cursor.setAttribute('x2', -10); });
  if (series.length > 1) wrap.append(h('div', { class: 'legend' }, series.map((sr) => h('span', {}, h('i', { class: `dot tone-${sr.tone || 'em'}` }), sr.name))));
  return wrap;
}

export function donut(parts, { label = '', size = 170 } = {}) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1, R = 60, C = 2 * Math.PI * R;
  let off = 0;
  const svg = s('svg', { viewBox: '0 0 160 160', width: size, height: size, class: 'donut', role: 'img', 'aria-label': `${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}` });
  svg.append(s('circle', { cx: 80, cy: 80, r: R, class: 'donut-track' }));
  parts.forEach((p, i) => {
    const len = (p.value / total) * C;
    svg.append(s('circle', { cx: 80, cy: 80, r: R, class: `donut-seg tone-${p.tone}`, 'stroke-dasharray': `${len} ${C - len}`, 'stroke-dashoffset': -off, style: `--i:${i}` }, s('title', {}, `${p.label}: ${p.value}`)));
    off += len;
  });
  svg.append(s('text', { x: 80, y: 78, 'text-anchor': 'middle', class: 'donut-v' }, total.toLocaleString('en-IN')), s('text', { x: 80, y: 96, 'text-anchor': 'middle', class: 'donut-l' }, label));
  return h('div', { class: 'donut-wrap' }, svg, h('ul', { class: 'legend col' }, parts.map((p) => h('li', {}, h('i', { class: `dot tone-${p.tone}` }), `${p.label}`, h('b', {}, p.value.toLocaleString('en-IN'))))));
}

export function bars(items, { format = (v) => v, ariaLabel = 'Bar chart' } = {}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return h('div', { class: 'hbars', role: 'img', 'aria-label': `${ariaLabel}: ${items.map((i) => `${i.label} ${format(i.value)}`).join(', ')}` },
    items.map((it, i) => h('div', { class: 'hbar' }, h('span', { class: 'hbar-l' }, it.label), h('span', { class: 'hbar-track' }, h('i', { class: `tone-${it.tone || 'em'}`, style: { '--w': `${(it.value / max) * 100}%`, '--i': i } })), h('b', {}, format(it.value)))));
}
