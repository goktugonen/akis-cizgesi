import { h, num, L } from './dom.js';

/** Basamaklı zaman eğrisi: hücre içinde değer sabittir, bu yüzden ara değer çizilmez. */
export function stepChart(series, key, { fmt, height = 120, max, onTime, color = 'var(--c1)', label }) {
  const box = h('div', { class: 'chart' }), tip = h('div', { class: 'tip', hidden: true });
  const draw = () => {
    const w = box.clientWidth;
    if (!w || !series.length) return;
    const r = 8, t = 8, b = 20, x0 = series[0].b, x1 = series[series.length - 1].e;
    const top = max ?? (Math.max(...series.map((s) => s[key])) || 1);
    const tick = (x) => num(x, top < 0.1 ? 4 : 2), l = Math.max(40, 12 + 6 * tick(top).length, 12 + 6 * tick(top / 2).length);
    const X = (v) => l + ((v - x0) / (x1 - x0 || 1)) * (w - l - r), Y = (v) => t + (1 - v / top) * (height - t - b);
    let line = '', area = '', prev = null;
    const flush = () => { if (prev !== null) area += `V${Y(0).toFixed(1)}Z`; };
    // Piksel başına çok hücre varsa en büyük ve en küçük değer çizilir.
    const step = series.length > 4 * w ? thin(series, key, w) : series;
    for (const s of step) {
      const y = Y(s[key]).toFixed(1), a = X(s.b).toFixed(1), z = X(s.e).toFixed(1);
      if (prev === null || Math.abs(prev - s.b) > 1e-12 * Math.max(1, Math.abs(prev))) { flush(); line += `M${a} ${y}`; area += `M${a} ${Y(0).toFixed(1)}V${y}`; } else { line += `V${y}`; area += `V${y}`; }
      line += `H${z}`; area += `H${z}`; prev = s.e;
    }
    flush();
    const cross = h('svg:line', { y1: t, y2: height - b, class: 'cross', visibility: 'hidden' }), dot = h('svg:circle', { r: 4, fill: color, class: 'ring', visibility: 'hidden' });
    const svg = h('svg:svg', { width: w, height, role: 'img', 'aria-label': `${label}: ${L('en yüksek', 'max')} ${num(top)}` },
      [0, 0.5, 1].map((k) => [h('svg:line', { x1: l, x2: w - r, y1: Y(top * k), y2: Y(top * k), class: 'grid' }), h('svg:text', { x: l - 6, y: Y(top * k), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'central' }, tick(top * k))]),
      h('svg:path', { d: area, fill: color, opacity: 0.12 }), h('svg:path', { d: line, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round' }),
      h('svg:text', { x: l, y: height - 5, class: 'tick' }, fmt(x0)), h('svg:text', { x: w - r, y: height - 5, class: 'tick', 'text-anchor': 'end' }, fmt(x1)), cross, dot);
    const at = (e) => { const p = Math.max(l, Math.min(w - r, e.clientX - box.getBoundingClientRect().left)); return x0 + ((p - l) / (w - l - r)) * (x1 - x0); };
    svg.addEventListener('pointermove', (e) => {
      const v = at(e), s = series.find((q) => q.b <= v && v <= q.e);
      if (!s) { tip.hidden = true; return; }
      for (const [k, q] of [['x1', X(v)], ['x2', X(v)]]) cross.setAttribute(k, q);
      dot.setAttribute('cx', X(v)); dot.setAttribute('cy', Y(s[key])); cross.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('strong', null, num(s[key])), h('span', null, `${fmt(s.b)} – ${fmt(s.e)}`)); tip.hidden = false;
      tip.style.transform = `translate(${Math.min(X(v) + 10, w - tip.offsetWidth - 4)}px, 4px)`;
    });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); });
    svg.addEventListener('click', (e) => onTime?.(at(e)));
    box.replaceChildren(svg, tip);
  };
  new ResizeObserver(draw).observe(box);
  return box;
}
function thin(s, key, w) {
  const out = [], n = Math.ceil(s.length / (2 * w));
  for (let i = 0; i < s.length; i += n) { const g = s.slice(i, i + n), hi = g.reduce((a, b) => (b[key] > a[key] ? b : a)), lo = g.reduce((a, b) => (b[key] < a[key] ? b : a)), b = g[0].b, e = g[g.length - 1].e, m = (b + e) / 2; out.push({ b, e: m, [key]: hi[key] }, { b: m, e, [key]: lo[key] }); }
  return out;
}

/** G_t: düğümler yerinde kalır, zaman kayarken belirir ve solar. */
export class GraphView {
  constructor() { this.svg = h('svg:svg', { class: 'gt', viewBox: '0 0 400 300', role: 'img' }); this.el = h('div', { class: 'gt-box' }, this.svg); }
  set(S, induced) {
    const ids = induced.nodes.map((n) => n.id).slice(0, 160), at = new Map(ids.map((v, i) => [v, i])), n = ids.length;
    this.S = S;
    const p = ids.map((_, i) => [Math.cos((i / n) * 6.283), Math.sin((i / n) * 6.283)]), E = induced.links.filter((l) => at.has(l.u) && at.has(l.v) && l.u !== l.v).map((l) => [at.get(l.u), at.get(l.v)]);
    const k = 1.1 / Math.sqrt(n || 1);
    for (let it = 0, T = 0.18; n > 2 && it < 160; it++, T *= 0.975) {
      const f = p.map(() => [0, 0]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], q = dx * dx + dy * dy || 1e-6, m = (k * k) / q; f[i][0] += dx * m; f[i][1] += dy * m; f[j][0] -= dx * m; f[j][1] -= dy * m; }
      for (const [i, j] of E) { const dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], m = Math.hypot(dx, dy) / k; f[i][0] -= dx * m; f[i][1] -= dy * m; f[j][0] += dx * m; f[j][1] += dy * m; }
      p.forEach((q, i) => { f[i][0] -= q[0] * 0.4; f[i][1] -= q[1] * 0.4; const m = Math.hypot(...f[i]) || 1, s = Math.min(m, T) / m; q[0] += f[i][0] * s; q[1] += f[i][1] * s; });
    }
    const lo = [0, 1].map((d) => Math.min(...p.map((q) => q[d]))), hi = [0, 1].map((d) => Math.max(...p.map((q) => q[d])));
    const P = p.map((q) => [40 + ((q[0] - lo[0]) / (hi[0] - lo[0] || 1)) * 320, 26 + ((q[1] - lo[1]) / (hi[1] - lo[1] || 1)) * 236]);
    this.edges = new Map(); this.nodes = new Map();
    const small = n > 40;
    const ge = induced.links.filter((l) => at.has(l.u) && at.has(l.v) && l.u !== l.v).map((l) => { const [a, b] = [P[at.get(l.u)], P[at.get(l.v)]]; const e = h('svg:line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'edge' }); this.edges.set(JSON.stringify([l.u, l.v]), e); return e; });
    const gn = ids.map((v, i) => { const name = S.label.get(v) || v; const g = h('svg:g', { class: `node ${S.bipartite && S.side.get(v) === 'bottom' ? 'bottom' : ''}`, transform: `translate(${P[i][0]} ${P[i][1]})` }, h('svg:circle', { r: small ? 5 : 8 }), !small && h('svg:text', { y: 20, 'text-anchor': 'middle' }, name.length > 12 ? name.slice(0, 11) + '…' : name), h('svg:title', null, name)); this.nodes.set(v, g); return g; });
    this.svg.replaceChildren(...ge, ...gn);
  }
  show(inst) {
    const on = new Set(inst.nodes), live = new Set(inst.links.map((l) => JSON.stringify([l.u, l.v])));
    for (const [v, g] of this.nodes) g.classList.toggle('off', !on.has(v));
    for (const [k, e] of this.edges) e.classList.toggle('off', !live.has(k));
    this.svg.setAttribute('aria-label', L(`Seçilen andaki çizge: ${on.size} düğüm, ${live.size} bağlantı`, `Graph at the selected time: ${on.size} nodes, ${live.size} links`));
  }
}
