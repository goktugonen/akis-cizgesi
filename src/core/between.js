import { pathGraph } from './paths.js';
import { cluster } from './stream.js';
import { cmp, has } from './time.js';

/**
 * Arasındalık: B(X) = Σ_{u,w} ∫∫ σ((i,u),(j,w),X)/σ((i,u),(j,w)) di dj.
 *
 * En kısa en hızlı yollar sürekli zamanda sonsuz çokluktadır; "sayıları" boyutlu bir
 * hacimdir. Her nicelik (boyut, katsayı) çifti olarak taşınır, toplamda yalnız en
 * yüksek boyut kalır (makaledeki "sonsuz kat daha az" tartışması). X'i içeren yolların
 * payı 1 - (X'ten kaçınan)/(hepsi) olarak bulunur. Ayrık zamanda aynı kod gerçek sayım yapar.
 */
export function betweenness(S, X, opts = {}) {
  return createBetweenness(S, [X], opts).of(X);
}

export function createBetweenness(S, Xs, { onProgress } = {}) {
  const G = pathGraph(S), d = S.discrete;
  // Hücreler: sürekli zamanda {t} noktaları ve aralarındaki açık aralıklar;
  // ayrık zamanda uçları tek başına duran tam sayı kümeleri.
  const cs = new Set();
  const mark = (b, e) => { if (d) cs.add(b).add(b + 1).add(e).add(e + 1); else cs.add(b).add(e); };
  for (const s of G.segs) { mark(s.b, s.e); for (const a of s.arcs) mark(a.b, a.e); }
  for (const X of Xs) for (const ivs of cluster(S, X).values()) for (const iv of ivs) mark(iv.b, d ? iv.e - 1 : iv.e);
  const ts = [...cs].sort((a, b) => a - b), cells = [];
  if (d) for (let i = 0; i + 1 < ts.length; i++) cells.push({ b: ts[i], e: ts[i + 1] - 1, L: ts[i + 1] - ts[i], point: ts[i + 1] - ts[i] === 1 });
  else ts.forEach((t, i) => { cells.push({ b: t, e: t, L: 0, point: true }); if (i + 1 < ts.length) cells.push({ b: t, e: ts[i + 1], L: ts[i + 1] - t, point: false }); });
  const nC = cells.length, nS = G.segs.length;
  const inside = (c, b, e) => c.b >= b && c.e <= e;
  const range = (b, e) => { // hücre sırası aralığı
    let i = cells.findIndex((c) => inside(c, b, e)), j = i;
    while (j + 1 < nC && inside(cells[j + 1], b, e)) j++;
    return [i, j];
  };
  const segCells = G.segs.map((s) => range(s.b, s.e));
  const adj = cells.map(() => new Map());
  G.segs.forEach((s, i) => s.arcs.forEach((a) => {
    const [x, y] = range(a.b, a.e);
    for (let c = x; c <= y; c++) { if (!adj[c].has(i)) adj[c].set(i, []); adj[c].get(i).push(a.to); }
  }));
  // Bir hücre içinde art arda r atlamanın ölçüsü.
  const chain = (c, r) => {
    if (d) { let x = 1; for (let i = 0; i < r; i++) x = (x * (c.L + r - 1 - i)) / (i + 1); return [0, x]; }
    if (c.point) return [0, 1];
    let x = 1;
    for (let i = 1; i <= r; i++) x *= c.L / i;
    return [r, x];
  };
  const plus = (a, dim, v) => (!a || dim > a[0] ? [dim, v] : dim === a[0] ? [dim, a[1] + v] : a);

  /** Durumu (durak → {h, val}) bir hücre boyunca ilerletir. */
  const step = (state, ci, blocked) => {
    const c = cells[ci], A = adj[ci];
    const ok = (s) => ci >= segCells[s][0] && ci <= segCells[s][1] && !blocked?.(s, ci);
    // Hücrede kimse ayrılmıyor ve hiçbir bağlantı yol eklemiyorsa durum aynen geçer.
    let drop = false, move = false;
    for (const s of state.keys()) if (!ok(s)) { drop = true; break; }
    if (!drop) for (const [s, ys] of A) {
      const x = state.get(s);
      if (x && ys.some((y) => (state.get(y)?.h ?? Infinity) > x.h && ok(y))) { move = true; break; }
    }
    if (!drop && !move) return state;
    const h = new Map(), buckets = [];
    for (const [s, x] of state) if (ok(s)) { h.set(s, x.h); (buckets[x.h] ||= []).push(s); }
    if (!h.size) return new Map();
    if (A.size) for (let k = 0; k < buckets.length; k++) for (const s of buckets[k] || []) {
      if (h.get(s) !== k) continue;
      for (const y of A.get(s) || []) if (ok(y) && (!h.has(y) || h.get(y) > k + 1)) { h.set(y, k + 1); (buckets[k + 1] ||= []).push(y); }
    }
    const next = new Map();
    let f = new Map();
    for (const [s, x] of state) if (h.get(s) === x.h) { f.set(s, x.val); next.set(s, { h: x.h, val: x.val }); }
    for (let r = 1; A.size && f.size; r++) {
      const g = new Map();
      for (const [s, val] of f) for (const y of A.get(s) || []) if (h.get(y) === h.get(s) + 1) g.set(y, plus(g.get(y), val[0], val[1]));
      const [dim, v] = chain(c, r);
      for (const [y, val] of g) {
        const o = next.get(y);
        next.set(y, { h: h.get(y), val: plus(o?.val, val[0] + dim, val[1] * v) });
      }
      f = g;
    }
    return next;
  };

  /** Hücre içinde gecikmesiz (aynı an) en kısa yollar: uzunluk ve sayı. */
  const instantPaths = (src, ci, blocked) => {
    const out = new Map();
    if (blocked?.(src, ci)) return out;
    out.set(src, { h: 0, N: 1 });
    let layer = [src];
    for (let h = 1; layer.length; h++) {
      const next = [];
      for (const s of layer) for (const y of adj[ci].get(s) || []) {
        if (blocked?.(y, ci)) continue;
        const o = out.get(y);
        if (!o) { out.set(y, { h, N: out.get(s).N }); next.push(y); } else if (o.h === h) o.N += out.get(s).N;
      }
      layer = next;
    }
    return out;
  };

  const cellAt = new Map(cells.map((c, i) => [c.point ? c.b : NaN, i]));
  const run = (src, from, upto, blocked) => {
    let st = new Map([[src, { h: 0, val: [0, 1] }]]);
    const first = new Map();
    for (let c = from; c <= upto && st.size; c++) {
      st = step(st, c, blocked);
      for (const [s, x] of st) if (!first.has(s)) first.set(s, { c, h: x.h, val: x.val });
    }
    return first;
  };
  const runAt = (src, from, targets, blocked) => { // belirli hücrelerdeki değerler
    let st = new Map([[src, { h: 0, val: [0, 1] }]]);
    const out = new Map(), upto = Math.max(...targets.map((x) => x.c));
    for (let c = from; c <= upto && st.size; c++) {
      st = step(st, c, blocked);
      for (const x of targets) if (x.c === c && st.has(x.d)) out.set(x, st.get(x.d));
    }
    return out;
  };

  // Her kaynak durak için: sıfır gecikmeli hücreler ve Pareto-eniyi (kalkış, varış) çiftleri.
  const plan = G.segs.map((_, s) => {
    const [lo, hi] = segCells[s];
    const zero = new Map(), pairs = [];
    for (let c = lo; c <= hi; c++) if (adj[c].has(s)) {
      const P = instantPaths(s, c);
      P.delete(s);
      if (P.size) zero.set(c, P);
    }
    const deps = [...new Set(G.ends)].filter((t) => t >= G.segs[s].b && t <= G.segs[s].e).map((t) => cellAt.get(t));
    let later = new Map();
    for (let k = deps.length - 1; k >= 0; k--) {
      const F = run(s, deps[k], nC - 1);
      for (const [t, x] of F) {
        if (t === s || x.c === deps[k]) continue;
        const l = later.get(t);
        if (l !== undefined && l <= x.c) continue; // daha geç kalkan yol aynı anda varıyor
        pairs.push({ d: t, from: deps[k], c: x.c, h: x.h, val: x.val, lat: cells[x.c].b - cells[deps[k]].b });
      }
      later = new Map([...F].map(([t, x]) => [t, x.c]));
    }
    onProgress?.((s + 1) / nS);
    return { zero, pairs };
  });

  const of = (X, { excludeEndpoints = false } = {}) => {
    const C = cluster(S, X), inX = cells.map(() => new Set());
    G.segs.forEach((seg, s) => {
      for (const iv of C.get(seg.node) || []) {
        const b = iv.b, e = d ? iv.e - 1 : iv.e;
        for (let c = segCells[s][0]; c <= segCells[s][1]; c++) if (inside(cells[c], b, e) && !(cells[c].point && !d && has(S.times.get(seg.node), cells[c].b) && (cmp(cells[c].b, 0, iv.b, iv.bs) < 0 || cmp(cells[c].b, 1, iv.e, iv.es) > 0))) inX[c].add(s);
      }
    });
    const blocked = (s, c) => inX[c].has(s);
    let total = 0;
    G.segs.forEach((src, s) => {
      if (excludeEndpoints && C.has(src.node)) return;
      const { zero, pairs } = plan[s];
      if (!zero.size && !pairs.length) return;
      const zAvoid = new Map([...zero.keys()].map((c) => [c, instantPaths(s, c, blocked)]));
      const byDep = new Map();
      for (const p of pairs) { if (!byDep.has(p.from)) byDep.set(p.from, []); byDep.get(p.from).push(p); }
      const avoid = new Map();
      for (const [from, ps] of byDep) for (const [p, x] of runAt(s, from, ps, blocked)) avoid.set(p, x.h === p.h ? x.val : null);
      const targets = new Map();
      const T = (t) => { if (!targets.has(t)) targets.set(t, { pairs: [], zero: new Map() }); return targets.get(t); };
      for (const p of pairs) T(p.d).pairs.push({ ...p, av: avoid.get(p) || null });
      for (const [c, P] of zero) for (const [t, x] of P) {
        const a = zAvoid.get(c).get(t);
        T(t).zero.set(c, { h: x.h, N: x.N, A: a && a.h === x.h ? a.N : 0 });
      }
      for (const [t, x] of targets) if (!(excludeEndpoints && C.has(G.segs[t].node))) total += integrate(segCells[s], segCells[t], x);
    });
    return total;
  };

  const integrate = ([i0, i1], [j0, j1], { pairs, zero }) => {
    // X hiçbir yolu kesmiyorsa katkı sıfırdır.
    const same = (p) => p.av && p.av[0] === p.val[0] && Math.abs(p.av[1] - p.val[1]) <= 1e-13 * p.val[1];
    let touched = pairs.some((p) => !same(p));
    if (!touched) for (const z of zero.values()) if (z.A !== z.N) { touched = true; break; }
    if (!touched) return 0;
    // Payın değişmediği komşu hücreler tek blokta toplanır.
    const at = new Set([i0, i1 + 1, j0, j1 + 1]);
    for (const p of pairs) at.add(p.from + 1).add(p.c);
    for (const c of zero.keys()) at.add(c).add(c + 1);
    const lo = Math.min(i0, j0), hi = Math.max(i1, j1) + 1;
    const xs = [...at].filter((x) => x >= lo && x <= hi).sort((x, y) => x - y), blocks = [];
    for (let k = 0; k + 1 < xs.length; k++) {
      let L = 0;
      for (let c = xs[k]; c < xs[k + 1]; c++) L += cells[c].L;
      blocks.push({ from: xs[k], L, z: zero.get(xs[k]) });
    }
    let sum = 0;
    for (let x = 0; x < blocks.length; x++) {
      const I = blocks[x], zi = I.z;
      if (!I.L || I.from < i0 || I.from > i1) continue;
      const acc = { h: Infinity, N: 0, A: 0, pN: 0, pA: 0 }; // aradaki aynı an yolları
      const mine = pairs.filter((p) => p.from >= I.from);
      for (let y = x; y < blocks.length; y++) {
        const J = blocks[y], zj = J.z;
        if (J.from > j1) break;
        if (y === x) {
          if (zi && J.from >= j0) sum += (1 - zi.A / zi.N) * (d ? (I.L * (I.L + 1)) / 2 : (I.L * I.L) / 2);
          continue;
        }
        if (J.L && J.from >= j0) {
          const h = Math.min(acc.h, zi ? zi.h : Infinity, zj ? zj.h : Infinity);
          if (h < Infinity) {
            const none = { N: 0, A: 0, pN: 0, pA: 0 };
            const a = acc.h === h ? acc : none, p = zi?.h === h ? zi : none, q = zj?.h === h ? zj : none;
            if (a.N + p.N + q.N > 0) sum += I.L * J.L - ratio(a.N, p.N, q.N, a.A, p.A, q.A, I.L, J.L);
            else sum += (1 - a.pA / a.pN) * I.L * J.L;
          } else sum += pairShare(mine, J.from) * I.L * J.L;
        }
        if (zj && zj.h <= acc.h) {
          if (zj.h < acc.h) Object.assign(acc, { h: zj.h, N: 0, A: 0, pN: 0, pA: 0 });
          if (J.L) { acc.N += zj.N * J.L; acc.A += zj.A * J.L; } else { acc.pN += zj.N; acc.pA += zj.A; }
        }
      }
    }
    return sum;
  };

  /** Kalkışı i'den sonra, varışı j'den önce olan en hızlı-en kısa ailelerde X payı. */
  const pairShare = (ps, j) => {
    let best = null, all = null, av = null;
    for (const p of ps) {
      if (p.c > j) continue;
      const near = best && Math.abs(p.lat - best.lat) <= 1e-9 * Math.max(1, Math.abs(best.lat));
      if (!best || (near ? p.h < best.h : p.lat < best.lat)) { best = p; all = null; av = null; }
      else if (!near || p.h > best.h) continue;
      all = plus(all, p.val[0], p.val[1]);
      if (p.av) av = plus(av, p.av[0], p.av[1]);
    }
    if (!best) return 0;
    return av && av[0] === all[0] ? 1 - av[1] / all[1] : 1;
  };

  /** ∫₀^X∫₀^Y (A0+Ai·x+Aj·y)/(N0+Ni·x+Nj·y) dy dx, kapalı biçimde (ayrıkta toplam). */
  const ratio = (N0, Ni, Nj, A0, Ai, Aj, X, Y) => {
    const near = (a, b) => Math.abs(a - b) <= 1e-13 * Math.max(Math.abs(a), Math.abs(b), 1);
    const r = (A0 + Ai + Aj) / (N0 + Ni + Nj);
    if (near(A0, r * N0) && near(Ai, r * Ni) && near(Aj, r * Nj)) return r * X * Y;
    if (d) {
      let s = 0;
      for (let x = 1; x <= X; x++) for (let y = 1; y <= Y; y++) s += (A0 + Ai * x + Aj * y) / (N0 + Ni * x + Nj * y);
      return s;
    }
    if (!Nj) return ratio(N0, Nj, Ni, A0, Aj, Ai, Y, X);
    const al = (A0 - (Aj * N0) / Nj) / Nj, be = (Ai - (Aj * Ni) / Nj) / Nj;
    return (Aj * X * Y) / Nj + logInt(al, be, N0 + Nj * Y, Ni, X) - logInt(al, be, N0, Ni, X);
  };
  /** ∫₀^X (a + b·x)·ln(c + k·x) dx */
  const logInt = (a, b, c, k, X) => {
    if (!a && !b) return 0;
    if (!k) return c > 0 ? Math.log(c) * (a * X + (b * X * X) / 2) : 0;
    const F = (z) => (z > 0 ? (a - (b * c) / k) * (z * Math.log(z) - z) + (b / k) * ((z * z * Math.log(z)) / 2 - (z * z) / 4) : 0);
    return (F(c + k * X) - F(c)) / k;
  };
  return { of, cells: nC };
}

export const betweennessAt = (S, t, v) => betweenness(S, { [v]: [[t, t]] });
export const betweennessNode = (S, v, o) => { const X = { [v]: rawTimes(S, v) }; return createBetweenness(S, [X]).of(X, o); };
export const betweennessTime = (S, t) => {
  const X = {};
  for (const v of S.V) if (S.times.get(v).some((x) => x.b <= t && t <= (S.discrete ? x.e - 1 : x.e))) X[v] = [[t, t]];
  return betweenness(S, X);
};
const rawTimes = (S, v) => S.times.get(v).map((x) => [x.b, S.discrete ? x.e - 1 : x.e]);
/** Bütün düğümler için B(v); ortak hazırlık bir kez yapılır. */
export function betweennessAll(S, o = {}) {
  const Xs = S.V.map((v) => ({ [v]: rawTimes(S, v) })), B = createBetweenness(S, [], { onProgress: (p) => o.onProgress?.(p / 2) });
  return new Map(S.V.map((v, i) => { const r = B.of(Xs[i], o); o.onProgress?.(0.5 + (i + 1) / S.V.length / 2); return [v, r]; }));
}
