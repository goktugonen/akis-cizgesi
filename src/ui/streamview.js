import { h, L, num, save, icon, button, select } from './dom.js';
import { last } from '../core/time.js';

export const CATS = ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7', '--c8'];
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const MAX_ROWS = 300;

/** Makaledeki çizim: düğüm satırları noktalı, bağlantı başında dikey çizgi, süresi boyunca yatay çizgi. */
export class StreamView {
  constructor({ height = 420, onTime, fmt }) {
    Object.assign(this, { max: height, onTime, fmt, marks: [], path: null, t: null, order: 'data' });
    this.canvas = h('canvas', { tabIndex: 0, role: 'img' });
    this.tip = h('div', { class: 'tip', hidden: true });
    this.scroll = h('div', { class: 'stream-scroll' }, this.canvas);
    this.axis = h('canvas', { class: 'stream-axis', 'aria-hidden': 'true' });
    this.note = h('p', { class: 'foot' });
    const zoom = (f) => () => this.zoom(f);
    this.tools = h('div', { class: 'tools' },
      this.sel = select([['data', L('Veri sırası', 'Data order')], ['first', L('İlk görünme', 'First seen')], ['degree', L('Bağlantı süresi', 'Link duration')]], 'data', (v) => { this.order = v; this.layout(); }),
      h('span', { class: 'spacer' }),
      button('', zoom(0.6), { kind: 'round', icon: 'plus', title: L('Yakınlaştır', 'Zoom in') }), button('', zoom(1 / 0.6), { kind: 'round', icon: 'minus', title: L('Uzaklaştır', 'Zoom out') }),
      button('', () => { this.view = null; this.animateTo(this.full()); }, { kind: 'round', icon: 'fit', title: L('Tümünü sığdır', 'Fit all') }),
      button('SVG', () => save('akis.svg', this.svg(), 'image/svg+xml'), { kind: 'plain', icon: 'down', title: L('Çizimi SVG olarak indir', 'Download drawing as SVG') }));
    this.sel.setAttribute('aria-label', L('Satır sırası', 'Row order'));
    this.el = h('div', { class: 'stream' }, this.tools, h('div', { class: 'stream-frame' }, this.scroll, this.axis, this.tip), this.note);
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(this.scroll);
    this.bind();
  }
  set(S) { this.S = S; this.view = this.full(); this.layout(); return this; }
  full() { const T = this.S.T, a = T[0].b, b = last(T[T.length - 1], this.S.discrete); return a === b ? [a - 0.5, b + 0.5] : [a, b]; }
  mark(marks, path = null) { this.marks = marks || []; this.path = path; this.layout(); }
  setTime(t) { this.t = t; this.draw(); }
  layout() {
    const S = this.S, dur = new Map(S.V.map((v) => [v, 0]));
    for (const l of S.links) { let d = 1e-9; for (const x of l.times) d += x.e - x.b; dur.set(l.u, dur.get(l.u) + d); dur.set(l.v, dur.get(l.v) + d); }
    let V = [...S.V];
    if (V.length > MAX_ROWS) {
      const need = new Set([...this.marks.flatMap((m) => Object.keys(m.cluster)), ...(this.path || []).flatMap((x) => [x.u, x.v])]);
      const keep = new Set([...V].sort((a, b) => need.has(b) - need.has(a) || dur.get(b) - dur.get(a)).slice(0, MAX_ROWS));
      V = V.filter((v) => keep.has(v));
    }
    const first = (v) => S.times.get(v)[0]?.b ?? Infinity, firstLink = new Map();
    if (this.order === 'first') { for (const l of S.links) for (const v of [l.u, l.v]) firstLink.set(v, Math.min(firstLink.get(v) ?? Infinity, l.times[0].b)); V.sort((a, b) => first(a) - first(b) || (firstLink.get(a) ?? Infinity) - (firstLink.get(b) ?? Infinity)); }
    if (this.order === 'degree') V.sort((a, b) => dur.get(b) - dur.get(a));
    if (S.bipartite) V.sort((a, b) => (S.side.get(a) === 'top' ? 0 : 1) - (S.side.get(b) === 'top' ? 0 : 1));
    this.V = V; this.row = new Map(V.map((v, i) => [v, i]));
    this.rowH = Math.max(18, Math.min(56, (this.max - 24) / V.length));
    this.note.textContent = V.length < S.V.length ? L(`Çizimde ${num(V.length)} / ${num(S.V.length)} düğüm var (en uzun bağlantılılar). Hesaplar bütün düğümleri kullanır.`, `Showing ${num(V.length)} of ${num(S.V.length)} nodes (longest linked). Computations use all nodes.`) : '';
    this.note.hidden = !this.note.textContent;
    this.canvas.setAttribute('aria-label', L(`Akış çizimi: ${S.V.length} düğüm, ${S.links.length} bağlantı`, `Stream drawing: ${S.V.length} nodes, ${S.links.length} links`));
    this.draw();
  }
  x(t) { return this.gut + ((t - this.view[0]) / (this.view[1] - this.view[0])) * (this.w - this.gut - 14); }
  inv(px) { return this.view[0] + ((px - this.gut) / (this.w - this.gut - 14)) * (this.view[1] - this.view[0]); }
  y(v) { return 14 + (this.row.get(v) + 0.5) * this.rowH; }

  /** Tek çizim yordamı; hem tuval hem SVG aynı g arabirimini kullanır. */
  paint(g, height, y0 = 0, y1 = height) {
    const S = this.S, C = { ink: css('--ink'), dim: css('--ink2'), line: css('--sep'), blue: css('--c1'), hot: css('--accent') };
    const vis = (y) => y > y0 - 40 && y < y1 + 40, d = S.discrete, right = this.w - 14;
    const X = (t) => Math.max(this.gut - 4, Math.min(right + 4, this.x(t)));
    const span = (iv, pad = 0) => { let a = this.x(iv.b), b = this.x(last(iv, d)); if (b < this.gut || a > right) return null; a = Math.max(this.gut, a - pad); b = Math.min(right, b + pad); return [a, b]; };
    this.marks.forEach((m) => { for (const [v, ivs] of Object.entries(m.cluster)) { if (!this.row.has(v) || !vis(this.y(v))) continue; for (const [b, e] of ivs) { const s = span({ b, e: d ? e + 1 : e }, 3); if (s) g.rect(s[0], this.y(v) - this.rowH * 0.32, Math.max(5, s[1] - s[0]), this.rowH * 0.64, m.color, 0.26); } } });
    // Düğüm ağırlığı, satırın arkasında ağırlıkla orantılı kalınlıkta soluk bir şerittir.
    const nm = S.nodeWeighted ? Math.max(1e-9, ...[...S.nodePieces.values()].flat().slice(0, 50000).map((p) => Math.max(p.w0, p.w1))) : 0;
    for (const v of this.V) {
      const y = this.y(v);
      if (!vis(y)) continue;
      if (nm) for (const p of S.nodePieces.get(v)) { const s = span(p), k = (w) => Math.max(0, w / nm) * this.rowH * 0.6; if (s) g.wedge(s[0], s[1], y, k(p.w0), k(p.w1), C.dim, 0.22); }
      if (S.bipartite && this.row.get(v) && S.side.get(v) !== S.side.get(this.V[this.row.get(v) - 1])) g.line(0, y - this.rowH / 2, this.w, y - this.rowH / 2, C.line, 1);
      for (const iv of S.times.get(v)) { const s = span(iv); if (s) (s[1] - s[0] < 1 ? g.dot(s[0], y, 1.6, C.dim) : g.line(s[0], y, s[1], y, C.dim, 1.2, [1.5, 4])); }
    }
    const many = S.links.length > 400, wm = Math.max(1e-9, ...S.links.slice(0, 20000).flatMap((l) => l.pieces.map((p) => Math.max(p.w0, p.w1))));
    const alpha = this.marks.length || this.path ? 0.35 : many ? 0.6 : 0.95;
    S.links.forEach((l, i) => {
      if (!this.row.has(l.u) || !this.row.has(l.v)) return;
      const a = this.y(l.u), b = this.y(l.v);
      if (Math.max(a, b) < y0 || Math.min(a, b) > y1) return;
      const m = l.u === l.v ? a - this.rowH * 0.25 : a + (b - a) * (0.5 + (((i * 7) % 9) - 4) * 0.035);
      for (const iv of l.times) {
        const s = span(iv);
        if (!s) continue;
        const from = this.x(iv.b);
        if (from >= this.gut) { g.line(from, a, from, b, C.blue, many ? 0.8 : 1.4, null, alpha); if (!many) { g.dot(from, a, 2.6, C.blue, alpha); g.dot(from, b, 2.6, C.blue, alpha); if (S.directed && a !== b) g.arrow(from, b, Math.sign(b - a), C.blue, alpha); } }
        if (!S.weighted) g.line(s[0], m, s[1], m, C.blue, many ? 1.2 : 2, null, alpha);
      }
      if (S.weighted) for (const p of l.pieces) { const s = span(p); if (s) { const k = (w) => 1 + (w / wm) * Math.min(12, this.rowH * 0.35); const q = (px) => { const e = last(p, d), t = Math.min(e, Math.max(p.b, this.inv(px))); return e === p.b ? p.w0 : p.w0 + ((p.w1 - p.w0) * (t - p.b)) / (e - p.b); }; g.wedge(s[0], s[1], m, k(q(s[0])), k(q(s[1])), C.blue, alpha); } }
    });
    if (this.path) {
      let prev = null;
      for (const p of this.path) { if (!this.row.has(p.u) || !this.row.has(p.v)) continue; const px = X(p.t); if (prev) g.line(prev[0], prev[1], px, prev[1], C.hot, 3.5); g.line(px, this.y(p.u), px, this.y(p.v), C.hot, 3.5); g.dot(px, this.y(p.u), 4.5, C.hot); g.dot(px, this.y(p.v), 4.5, C.hot); prev = [px, this.y(p.v)]; }
    }
    if (this.t !== null && this.x(this.t) >= this.gut - 1 && this.x(this.t) <= right + 1) g.line(this.x(this.t), y0, this.x(this.t), y1, C.hot, 1.5);
    g.rect(0, y0, this.gut - 6, y1 - y0, css('--card'), 1, 0);
    for (const v of this.V) {
      const y = this.y(v), name = S.label.get(v) || v, max = Math.floor((this.gut - 18) / 6.6);
      if (vis(y)) g.text(name.length > max ? name.slice(0, max - 1) + '…' : name, this.gut - 12, y, C.ink, Math.min(13, this.rowH * 0.72), 'right');
    }
  }
  ticks() {
    const n = Math.max(2, Math.floor((this.w - this.gut) / 90)), [a, b] = this.view, raw = (b - a) / n, p = 10 ** Math.floor(Math.log10(raw));
    let st = [1, 2, 5, 10].map((k) => k * p).find((x) => x >= raw);
    if (this.S.discrete) st = Math.max(1, Math.round(st));
    const out = [];
    if (this.fmt.date && b - a > 730) {
      const Y = (t) => new Date(t * 864e5).getUTCFullYear(), k = [1, 2, 5, 10, 20, 50, 100].find((x) => (Y(b) - Y(a)) / x <= n) || 200;
      for (let y = Math.ceil(Y(a) / k) * k; y <= Y(b); y += k) { const t = Date.UTC(y, 0, 1) / 864e5; if (t >= a && t <= b) out.push([t, String(y)]); }
      return out;
    }
    for (let t = Math.ceil(a / st) * st; t <= b + st * 1e-9; t += st) out.push([t, this.fmt(Number(t.toPrecision(12)))]);
    return out;
  }
  paintAxis(g) { const c = css('--ink2'); g.line(this.gut, 0.5, this.w - 14, 0.5, css('--sep'), 1); for (const [t, s] of this.ticks()) { const x = this.x(t); g.line(x, 0, x, 5, c, 1); g.text(s, Math.min(x, this.w - 3 - s.length * 3), 16, c, 11, 'center'); } }
  draw() {
    if (!this.S || this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = null;
      const w = this.scroll.clientWidth;
      if (!w) return;
      this.w = w;
      const longest = Math.max(1, ...this.V.map((v) => (this.S.label.get(v) || v).length));
      this.gut = Math.min(w * 0.3, 160, Math.max(34, longest * 7.4 + 22));
      const H = Math.ceil(this.V.length * this.rowH + 24), dpr = Math.min(2, devicePixelRatio || 1, 16000 / H);
      const fit = (c, hh) => { const W = Math.round(w * dpr), HH = Math.round(hh * dpr); if (c.width !== W || c.height !== HH) { c.width = W; c.height = HH; } c.style.height = hh + 'px'; const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, hh); return new Canvas2D(x); };
      this.scroll.style.maxHeight = this.max + 'px';
      this.paint(fit(this.canvas, H), H);
      this.paintAxis(fit(this.axis, 26));
    });
  }
  svg() { const H = this.V.length * this.rowH + 24, g = new Svg(); this.paint(g, H); const a = new Svg(); this.paintAxis(a); return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${H + 28}" font-family="-apple-system, Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="${css('--card')}"/>${g.out.join('')}<g transform="translate(0 ${H})">${a.out.join('')}</g></svg>`; }
  clamp([a, b]) { const [x, y] = this.full(), s = Math.min(b - a, y - x); a = Math.max(x, Math.min(y - s, a)); return [a, a + s]; }
  zoom(f, at = (this.view[0] + this.view[1]) / 2, smooth = true) { const [x, y] = this.full(), min = (y - x) / 5000; let s = Math.max(min, (this.view[1] - this.view[0]) * f); const r = (at - this.view[0]) / (this.view[1] - this.view[0]); const to = this.clamp([at - r * s, at + (1 - r) * s]); if (smooth) this.animateTo(to); else { this.view = to; this.draw(); } }
  animateTo(to) {
    const from = this.view || this.full(), t0 = performance.now();
    this.view = [...from];
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { this.view = to; return this.draw(); }
    const tick = (n) => { const k = Math.min(1, (n - t0) / 340), e = 1 - (1 - k) ** 4; this.view = [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]; this.draw(); if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  bind() {
    const c = this.canvas, pts = new Map();
    let moved = 0, start = null;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey) && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(e.deltaY * 0.006), this.inv(pos(e)[0]), false); else { const k = (e.deltaX / this.w) * (this.view[1] - this.view[0]); this.view = this.clamp([this.view[0] + k, this.view[1] + k]); this.draw(); } }, { passive: false });
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, pos(e)); moved = 0; start = { view: [...this.view], pts: new Map(pts) }; });
    c.addEventListener('pointermove', (e) => {
      const p = pos(e);
      if (!pts.has(e.pointerId)) return this.hover(p);
      pts.set(e.pointerId, p);
      const per = (start.view[1] - start.view[0]) / (this.w - this.gut - 14), s = [...start.pts], now = [...pts.values()];
      if (pts.size === 1) { const dx = p[0] - s[0][1][0]; moved = Math.max(moved, Math.abs(dx)); if (moved > 4) { this.view = this.clamp([start.view[0] - dx * per, start.view[1] - dx * per]); this.draw(); } }
      else if (s.length > 1) { moved = 9; const d0 = Math.abs(s[0][1][0] - s[1][1][0]) || 1, d1 = Math.abs(now[0][0] - now[1][0]) || 1; this.view = start.view; this.zoom(d0 / d1, this.inv((now[0][0] + now[1][0]) / 2), false); }
    });
    const up = (e) => { if (pts.delete(e.pointerId) && moved <= 4 && e.type === 'pointerup') { const p = pos(e); if (p[0] >= this.gut - 6) this.pick(this.inv(p[0])); } start = { view: [...this.view], pts: new Map(pts) }; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this.tip.hidden = true; });
    c.addEventListener('keydown', (e) => { const s = (this.view[1] - this.view[0]) / 100, k = { ArrowLeft: -s, ArrowRight: s }[e.key]; if (k) { e.preventDefault(); this.pick((this.t ?? this.view[0]) + (this.S.discrete ? Math.sign(k) : k)); } if (e.key === '+') this.zoom(0.6); if (e.key === '-') this.zoom(1 / 0.6); });
  }
  pick(t) { const [a, b] = this.full(); t = Math.max(a, Math.min(b, this.S.discrete ? Math.round(t) : t)); this.setTime(t); this.onTime?.(t); }
  hover([px, py]) {
    const i = Math.floor((py - 14) / this.rowH), v = this.V[i];
    if (!v || px < this.gut) { this.tip.hidden = true; return; }
    let t = this.inv(px);
    if (this.S.discrete) t = Math.round(t);
    const on = (ivs) => ivs.some((x) => x.b <= t && t <= last(x, this.S.discrete)), S = this.S;
    const N = S.links.filter((l) => (l.u === v || l.v === v) && on(l.times)).map((l) => (l.u === v ? l.v : l.u)), here = on(S.times.get(v));
    this.tip.replaceChildren(h('strong', null, S.label.get(v) || v), h('span', null, this.fmt(t, (this.view[1] - this.view[0]) / 400)), h('span', null, here ? (N.length ? L(`${N.length} komşu: `, `${N.length} neighbours: `) + N.slice(0, 6).join(', ') + (N.length > 6 ? '…' : '') : L('Komşusu yok', 'No neighbours')) : L('Bu anda mevcut değil', 'Not present')));
    this.tip.hidden = false;
    const y = py - this.scroll.scrollTop;
    this.tip.style.transform = `translate(${Math.min(px + 14, this.w - this.tip.offsetWidth - 6)}px, ${Math.max(4, y - this.tip.offsetHeight - 12)}px)`;
  }
}

class Canvas2D {
  constructor(c) { this.c = c; c.lineCap = 'round'; }
  line(a, b, x, y, col, w = 1, dash = null, al = 1) { const c = this.c; c.globalAlpha = al; c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke(); c.globalAlpha = 1; }
  dot(x, y, r, col, al = 1) { const c = this.c; c.globalAlpha = al; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.globalAlpha = 1; }
  arrow(x, y, s, col, al = 1) { this.poly([[x, y - s * 3], [x - 4, y - s * 10], [x + 4, y - s * 10]], col, al); }
  poly(p, col, al = 1) { const c = this.c; c.globalAlpha = al; c.fillStyle = col; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); c.globalAlpha = 1; }
  wedge(a, b, y, h0, h1, col, al) { this.poly([[a, y - h0 / 2], [b, y - h1 / 2], [Math.max(b, a + 1), y + h1 / 2], [a, y + h0 / 2]], col, al); }
  rect(x, y, w, hh, col, al = 1, r = 6) { const c = this.c; c.globalAlpha = al; c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, hh, Math.min(r, w / 2, hh / 2)); c.fill(); c.globalAlpha = 1; }
  text(s, x, y, col, size, align) { const c = this.c; c.fillStyle = col; c.font = `500 ${size}px -apple-system, "SF Pro Text", Inter, system-ui, sans-serif`; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y); }
}
class Svg {
  constructor() { this.out = []; }
  p(tag, a, body) { this.out.push(`<${tag} ${Object.entries(a).filter(([, v]) => v !== null).map(([k, v]) => `${k}="${typeof v === 'number' ? +v.toFixed(2) : v}"`).join(' ')}${body === undefined ? '/>' : `>${body}</${tag}>`}`); }
  line(x1, y1, x2, y2, stroke, w = 1, dash = null, al = 1) { this.p('line', { x1, y1, x2, y2, stroke, 'stroke-width': w, 'stroke-dasharray': dash?.join(' ') ?? null, opacity: al, 'stroke-linecap': 'round' }); }
  dot(cx, cy, r, fill, al = 1) { this.p('circle', { cx, cy, r, fill, opacity: al }); }
  poly(p, fill, al = 1) { this.p('polygon', { points: p.map((q) => q.map((v) => v.toFixed(2)).join()).join(' '), fill, opacity: al }); }
  arrow(x, y, s, col, al = 1) { this.poly([[x, y - s * 3], [x - 4, y - s * 10], [x + 4, y - s * 10]], col, al); }
  wedge(a, b, y, h0, h1, col, al) { this.poly([[a, y - h0 / 2], [b, y - h1 / 2], [Math.max(b, a + 1), y + h1 / 2], [a, y + h0 / 2]], col, al); }
  rect(x, y, width, height, fill, al = 1, r = 6) { this.p('rect', { x, y, width, height, fill, opacity: al, rx: Math.min(r, width / 2, height / 2) }); }
  text(s, x, y, fill, size, align) { this.p('text', { x, y, fill, 'font-size': size, 'text-anchor': { right: 'end', center: 'middle', left: 'start' }[align], 'dominant-baseline': 'central' }, s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])); }
}
