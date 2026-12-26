import { meet, unite, measure, sumPieces, has } from './time.js';
import { sweep, quadrature, hasLinearWeights, wAt } from './sweep.js';
import { basics, div, metrics, weightIntegral } from './basic.js';
import { like, undirectedView, unweightedPieces, linkTimes, nodePieces } from './stream.js';
import { thresholdStream } from './struct.js';

// ── Ağırlıklı akış ────────────────────────────────────────────────────────

export const KINDS = ['product', 'mean', 'geometric', 'max', 'min'];
const VAL = {
  mean: (a, b) => (a + b) / 2, geometric: (a, b) => Math.sqrt(a * b), max: Math.max, min: Math.min,
};
const wcache = new WeakMap();

function weightedAll(S0) {
  if (wcache.has(S0)) return wcache.get(S0);
  const S = undirectedView(S0), lin = hasLinearWeights(S), T = measure(S.T);
  const zero = () => Object.fromEntries(KINDS.map((k) => [k, [0, 0]]));
  const node = new Map(S.V.map((v) => [v, { s: 0, d: 0, barrat: 0, near: 0, room: 0, cc: zero() }]));
  let wMin = Infinity, wMax = -Infinity, sum = 0, E = 0;
  for (const l of S.links) for (const p of l.pieces) {
    wMin = Math.min(wMin, p.w0, p.w1); wMax = Math.max(wMax, p.w0, p.w1);
  }
  sweep(S, (c, G) => {
    for (const [t, q] of quadrature(S, c, lin)) for (const v of G.present) {
      const N = [...G.out.get(v)].map(([u, p]) => [u, wAt(S, p, t)]);
      if (!N.length) continue;
      const r = node.get(v);
      r.d += N.length * q; E += (N.length * q) / 2;
      for (const [, w] of N) { r.s += w * q; sum += (w * q) / 2; }
      for (let i = 0; i < N.length; i++) {
        const A = G.out.get(N[i][0]);
        for (let j = i + 1; j < N.length; j++) {
          const a = N[i][1], b = N[j][1], p = A.get(N[j][0]);
          r.cc.product[1] += a * b * q; r.room += q;
          if (p) { r.near += wAt(S, p, t) * q; r.cc.product[0] += a * b * wAt(S, p, t) * q; r.barrat += 2 * (a + b) * q; }
          for (const k in VAL) { const x = VAL[k](a, b) * q; r.cc[k][1] += x; if (p) r.cc[k][0] += x; }
        }
      }
    }
  }, { weights: true });
  const res = { S, T, node, wMin, wMax, sum, E };
  wcache.set(S0, res);
  return res;
}

export function weightedMetrics(S0) {
  const { S, T, node, wMin, wMax, sum, E } = weightedAll(S0), n = S.V.length, VV = (n * (n - 1)) / 2;
  const tr = {};
  for (const k of KINDS) { let a = 0, b = 0; for (const r of node.values()) { a += r.cc[k][0]; b += r.cc[k][1]; } tr[k] = div(a, b); }
  const any = S.links.length > 0;
  return {
    wMin: any ? wMin : 0, wMax: any ? wMax : 0, wMean: div(sum, E),
    densityMaxPresent: div(sum, any ? wMax * E : 0), densityMaxPossible: div(sum, any ? wMax * T * VV : 0), densityCertainty: div(sum, T * VV), tr,
    degreeStrength: correlation([...node.values()].map((r) => r.d), [...node.values()].map((r) => r.s)),
  };
}

export function weightedNode(S0) {
  const { T, node, wMax } = weightedAll(S0), out = new Map();
  for (const [v, r] of node) {
    const s = div(r.s, T), d = div(r.d, T), den = 2 * s * (d - 1);
    out.set(v, { strength: s, ccBarrat: den > 0 ? r.barrat / T / den : 0, ccDensity: div(r.near, wMax * r.room), cc: Object.fromEntries(KINDS.map((k) => [k, div(...r.cc[k])])) });
  }
  return out;
}
/** Derece ile gücün birleşimi: d(v)·(s(v)/d(v))^α */
export const degreeStrength = (d, s, alpha) => (d ? d * (s / d) ** alpha : 0);

/** Pearson ilintisi; değişkenlerden biri sabitse tanımsız (null). */
export function correlation(xs, ys) {
  const n = xs.length, mx = xs.reduce((s, x) => s + x, 0) / n, my = ys.reduce((s, y) => s + y, 0) / n;
  let a = 0, b = 0, c = 0;
  xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; c += (ys[i] - my) ** 2; });
  return b * c > 1e-24 ? a / Math.sqrt(b * c) : null;
}

/** Düğüm ağırlıkları: ω(v) = (1/|T|)∫ω(t,v)dt, mevcutken ortalama, en küçük ve en büyük. */
export function nodeWeightMetrics(S) {
  const T = measure(S.T), node = new Map();
  let sum = 0, W = 0, wMin = Infinity, wMax = -Infinity;
  for (const v of S.V) {
    const ps = nodePieces(S, v), x = weightIntegral(ps), pres = measure(S.times.get(v));
    if (!ps.length) { node.set(v, { mean: 0, meanPresent: 0, wMin: 0, wMax: 0 }); continue; }
    const lo = Math.min(...ps.map((p) => Math.min(p.w0, p.w1))), hi = Math.max(...ps.map((p) => Math.max(p.w0, p.w1)));
    sum += x; W += pres; wMin = Math.min(wMin, lo); wMax = Math.max(wMax, hi);
    node.set(v, { mean: div(x, T), meanPresent: div(x, pres), wMin: lo, wMax: hi });
  }
  return { wMin: W ? wMin : 0, wMax: W ? wMax : 0, wMean: div(sum, W), node };
}

/** G_t'nin ağırlıklı ölçüleri, hücre hücre. Doğrusal değişen ağırlıkta değer hücrenin ortasındadır. */
export function weightedSeries(S0) {
  const S = undirectedView(S0), out = [];
  sweep(S, (c, G) => {
    const t = S.discrete ? c.b + (c.e - 1 - c.b) / 2 : (c.b + c.e) / 2, k = G.present.size;
    let sum = 0, node = 0, closed = 0, all = 0;
    for (const v of G.present) {
      node += S.nodeWeighted ? wAt(S, G.weight.get(v), t) : 1;
      const N = [...G.out.get(v)].map(([u, p]) => [u, wAt(S, p, t)]);
      N.forEach(([u, a], i) => { sum += a; for (const [w, b] of N.slice(i + 1)) { const p = G.out.get(u).get(w); all += a * b; if (p) closed += a * b * wAt(S, p, t); } });
    }
    out.push({ b: c.b, e: c.e, strength: div(sum, k), weight: div(sum, 2 * G.links), tr: div(closed, all), nodeWeight: div(node, k) });
  }, { weights: true });
  return out;
}

/** S_τ'nun ölçüleri τ'ya göre nasıl değişiyor ([2] bölüm 2). */
export function thresholdCurve(S, { steps = 24 } = {}) {
  const vals = [...new Set(S.links.flatMap((l) => l.pieces.flatMap((p) => [p.w0, p.w1])))].sort((a, b) => a - b);
  const taus = vals.length <= steps ? vals : Array.from({ length: steps }, (_, i) => vals[0] + ((vals[vals.length - 1] - vals[0]) * i) / (steps - 1));
  return taus.map((tau) => {
    const R = thresholdStream(S, tau), m = metrics(R), b = S.bipartite ? bipartiteMetrics(R) : null;
    return { tau, m: m.m, density: b ? b.density : m.density, degree: m.dS, tr: b ? b.tr : m.tr, pairs: R.links.length };
  });
}

// ── İki parçalı akış ──────────────────────────────────────────────────────

const need = (S) => { if (!S.bipartite) throw new Error('Bu işlem iki parçalı akış ister'); };
const sideOf = (S, k) => S.V.filter((v) => S.side.get(v) === k);

export function bipartiteMetrics(S0) {
  need(S0);
  const B = basics(S0), S = B.S, top = sideOf(S, 'top'), bot = sideOf(S, 'bottom');
  const W = (vs) => vs.reduce((s, v) => s + B.node.get(v).pres, 0);
  const avg = (vs) => div(vs.reduce((s, v) => s + (B.node.get(v).pres * B.node.get(v).deg) / B.T, 0), W(vs));
  let room = 0, paths = 0, cycles = 0;
  sweep(S, (c, G) => {
    let a = 0;
    for (const v of G.present) if (S.side.get(v) === 'top') a++;
    room += a * (G.present.size - a) * c.m;
    if (!G.links) return;
    // N: a-b-c-d yolları; ⋈: a-d bağı da olanlar. Her 4-döngü 8 sıralı dörtlü verir.
    for (const v of G.present) if (S.side.get(v) === 'top') for (const u of G.out.get(v).keys()) paths += 2 * (G.out.get(v).size - 1) * (G.out.get(u).size - 1) * c.m;
    for (const cn of commonCounts(S, G, 'top').values()) for (const x of cn.values()) cycles += (x * (x - 1)) / 4 * c.m; // her çift iki kez
  });
  return { nTop: div(W(top), B.T), nBottom: div(W(bot), B.T), dTop: avg(top), dBottom: avg(bot), density: div(B.E, room), tr: div(8 * cycles, paths) };
}

/** Aynı taraftaki u,w için |N_t(u) ∩ N_t(w)|: Map(u → Map(w → sayı)). */
function commonCounts(S, G, side) {
  const cn = new Map();
  for (const v of G.present) {
    if (side && S.side.get(v) === side) continue;
    const N = [...G.out.get(v).keys()];
    if (N.length < 2) continue;
    for (const u of N) {
      if (!cn.has(u)) cn.set(u, new Map());
      const m = cn.get(u);
      for (const w of N) if (w !== u) m.set(w, (m.get(w) || 0) + 1);
    }
  }
  return cn;
}

/**
 * İzdüşümde bağlantı ağırlığı seçenekleri. x: ortak komşu sayısı, a ve b: iki düğümün o andaki
 * dereceleri, k: ortak komşunun derecesi, p ve q: iki düğümün ortak komşuya bağlantı ağırlıkları.
 * [2]'de yalnız ağırlıksız izdüşüm ve ortak komşu sayısı vardır; 'jaccard' ve 'global' [2]'deki iki
 * Jaccard katsayısının ağırlık olarak kullanılmasıdır; ötekiler ağ yazınındaki ölçülerin G_t'ye uygulanmasıdır.
 */
const SHARE = {
  newman: (k) => 1 / (k - 1), resource: (k) => 1 / k, adamic: (k) => 1 / Math.log(k),
  mean: (k, p, q) => (p + q) / 2, product: (k, p, q) => p * q, min: (k, p, q) => Math.min(p, q), max: (k, p, q) => Math.max(p, q), weightedCosine: (k, p, q) => p * q,
};
const SCALE = {
  jaccard: (x, a, b) => x / (a + b - x), dice: (x, a, b) => (2 * x) / (a + b), cosine: (x, a, b) => x / Math.sqrt(a * b), overlap: (x, a, b) => x / Math.min(a, b),
};
export const PROJECTION_WEIGHTS = ['none', 'count', 'jaccard', 'global', 'dice', 'cosine', 'overlap', 'newman', 'resource', 'adamic', 'mean', 'product', 'min', 'max', 'weightedCosine'];
/** Bağlantı ağırlıklarını kullanan seçenekler. */
export const PROJECTION_USES_WEIGHTS = ['mean', 'product', 'min', 'max', 'weightedCosine'];

/** İzdüşüm. weighted: false/'none' → ağırlıksız; true/'count' → ω(t,uv) = |N_t(u) ∩ N_t(v)|; ötekiler PROJECTION_WEIGHTS'te. */
export function projection(S0, side, { weighted = false } = {}) {
  need(S0);
  const kind = weighted === true ? 'count' : weighted || 'none';
  if (!PROJECTION_WEIGHTS.includes(kind)) throw new Error(`Bilinmeyen izdüşüm ağırlığı: "${kind}"`);
  const S = undirectedView(S0), V = sideOf(S, side);
  const links = ['none', 'count', 'global'].includes(kind) ? sharedLinks(S, side, V, kind) : measuredLinks(S, side, V, kind);
  return like(S, { V, times: new Map(V.map((v) => [v, S.times.get(v)])), links, bipartite: false, weighted: kind !== 'none', side: new Map() });
}

function sharedLinks(S, side, V, kind) {
  const at = new Map(), N = new Map(), rank = new Map(V.map((v, i) => [v, i]));
  for (const l of S.links) {
    const [a, b] = S.side.get(l.u) === side ? [l.u, l.v] : [l.v, l.u];
    if (!N.has(b)) N.set(b, []);
    N.get(b).push([a, l.times]);
  }
  for (const L of N.values()) {
    L.sort((x, y) => rank.get(x[0]) - rank.get(y[0]));
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const ts = meet(L[i][1], L[j][1]);
      if (!ts.length) continue;
      const k = L[i][0] + '\0' + L[j][0];
      if (!at.has(k)) at.set(k, { u: L[i][0], v: L[j][0], raw: [] });
      at.get(k).raw.push(...ts);
    }
  }
  const near = kind === 'global' ? new Map(V.map((v) => [v, nbrs(S, v)])) : null;
  return [...at.values()].map(({ u, v, raw }) => {
    const times = unite(raw), w = near && jaccard(S, u, v, near.get(u), near.get(v));
    return { u, v, times, pieces: near ? times.map((x) => ({ ...x, w0: w, w1: w })) : kind === 'count' ? sumPieces(unweightedPieces(raw), S.discrete, true) : unweightedPieces(times) };
  });
}

/** Ortak komşuların kendisine ya da bağlantı ağırlığına bakan seçenekler, G_t'nin sabit olduğu her hücrede. */
function measuredLinks(S, side, V, kind) {
  const uses = PROJECTION_USES_WEIGHTS.includes(kind), lin = uses && hasLinearWeights(S);
  if (lin && kind !== 'mean') throw new Error('Bu izdüşüm ağırlığı, zamanla doğrusal değişen bağlantı ağırlıklarında kullanılamaz; ortalamayı seçin');
  const at = new Map(), rank = new Map(V.map((v, i) => [v, i])), share = SHARE[kind];
  sweep(S, (c, G) => {
    if (!G.links) return;
    const ends = lin ? [c.b, S.discrete ? c.e - 1 : c.e] : [c.b], cell = new Map();
    const wt = (p, t) => (uses ? wAt(S, p, t) : 1);
    for (const w of G.present) {
      if (S.side.get(w) === side) continue;
      const L = [...G.out.get(w)].sort((x, y) => rank.get(x[0]) - rank.get(y[0])), k = L.length;
      for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
        const key = L[i][0] + '\0' + L[j][0];
        if (!cell.has(key)) cell.set(key, { u: L[i][0], v: L[j][0], x: ends.map(() => 0) });
        const r = cell.get(key);
        ends.forEach((t, n) => { r.x[n] += share ? share(k, wt(L[i][1], t), wt(L[j][1], t)) : 1; });
      }
    }
    for (const [key, { u, v, x }] of cell) {
      const A = G.out.get(u), B = G.out.get(v);
      if (SCALE[kind]) x[0] = SCALE[kind](x[0], A.size, B.size);
      if (kind === 'weightedCosine') { const n = (M) => [...M.values()].reduce((s, p) => s + wAt(S, p, c.b) ** 2, 0); x[0] /= Math.sqrt(n(A) * n(B)) || 1; }
      if (!at.has(key)) at.set(key, { u, v, pieces: [] });
      const ps = at.get(key).pieces, last = ps[ps.length - 1], w0 = x[0], w1 = x[x.length - 1];
      if (last && last.e === c.b && last.es === c.bs && last.w0 === last.w1 && last.w0 === w0 && w0 === w1) { last.e = c.e; last.es = c.es; } else ps.push({ b: c.b, bs: c.bs, e: c.e, es: c.es, w0, w1 });
    }
  }, { points: true, weights: uses });
  return [...at.values()].map((l) => ({ ...l, times: unite(l.pieces) }));
}

const nbrs = (S, v) => { const m = new Map(); for (const l of S.links) if (l.u === v) m.set(l.v, l.times); else if (l.v === v) m.set(l.u, l.times); return m; };
export function jaccard(S0, u, v, Nu = nbrs(undirectedView(S0), u), Nv = nbrs(undirectedView(S0), v)) {
  let a = 0, b = 0;
  for (const [w, x] of Nu) { const y = Nv.get(w); const i = y ? measure(meet(x, y)) : 0; a += i; b += measure(x) - i; }
  for (const y of Nv.values()) b += measure(y);
  return div(a, b);
}
/** Aynı taraftaki bütün çiftler için genel Jaccard katsayısı ve ortalama ortak komşu sayısı. */
export function jaccardPairs(S0, side) {
  need(S0);
  const S = undirectedView(S0), V = sideOf(S, side), N = new Map(V.map((v) => [v, nbrs(S, v)])), T = measure(S.T), out = [];
  V.forEach((u, i) => { for (const v of V.slice(i + 1)) {
    let common = 0;
    for (const [w, x] of N.get(u)) if (N.get(v).has(w)) common += measure(meet(x, N.get(v).get(w)));
    out.push({ u, v, jaccard: jaccard(S, u, v, N.get(u), N.get(v)), common: div(common, T) });
  } });
  return out;
}
export function jaccardAt(S0, t, u, v) {
  const S = undirectedView(S0), N = (x) => S.V.filter((w) => has(linkTimes(S, x, w), t));
  const A = N(u), B = new Set(N(v)), i = A.filter((x) => B.has(x)).length;
  return div(i, A.length + B.size - i);
}

/** Jaccard tabanlı kümelenme ve artıklık (redundancy). */
export function bipartiteNode(S0) {
  need(S0);
  const S = undirectedView(S0), out = new Map();
  const N = new Map(S.V.map((v) => [v, new Map()]));
  for (const l of S.links) { N.get(l.u).set(l.v, l.times); N.get(l.v).set(l.u, l.times); }
  const red = new Map(S.V.map((v) => [v, [0, 0]]));
  sweep(S, (c, G) => {
    if (!G.links) return;
    const cn = commonCounts(S, G);
    for (const v of G.present) {
      const L = [...G.out.get(v).keys()], r = red.get(v);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { r[1] += c.m; if (cn.get(L[i]).get(L[j]) > 1) r[0] += c.m; }
    }
  });
  for (const v of S.V) {
    const second = new Map(); // N(N(v)) \ T×{v}
    for (const [x, ts] of N.get(v)) for (const [u, us] of N.get(x)) if (u !== v) {
      const m = meet(ts, us);
      if (m.length) second.set(u, [...(second.get(u) || []), ...m]);
    }
    let size = 0, sum = 0;
    for (const [u, ts] of second) {
      size += measure(unite(ts));
      sum += measure(meet(S.times.get(u), S.times.get(v))) * jaccard(S, u, v, N.get(u), N.get(v));
    }
    out.set(v, { ccJaccard: div(sum, size), redundancy: div(...red.get(v)) });
  }
  return out;
}

/** (a,b,v,c,d) beşlilerinde a ile d'nin başka bir ortak komşusu olanların payı. */
function fives(S0) {
  need(S0);
  const S = undirectedView(S0), res = new Map(S.V.map((v) => [v, [0, 0]]));
  sweep(S, (c, G) => {
    if (!G.links) return;
    const cn = commonCounts(S, G);
    for (const v of G.present) {
      const L = [...G.out.get(v).keys()], r = res.get(v);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const B = G.out.get(L[i]), C = G.out.get(L[j]);
        for (const a of B.keys()) if (a !== v) for (const d of C.keys()) if (d !== v && d !== a) {
          r[1] += c.m;
          // v, a ile d'nin ortak komşusu olamaz (aynı taraf); b ve c düşülür.
          const x = (cn.get(a).get(d) || 0) - (C.has(a) ? 1 : 0) - (B.has(d) ? 1 : 0);
          if (x > 0) r[0] += c.m;
        }
      }
    }
  });
  return res;
}
export const ccStar = (S) => new Map([...fives(S)].map(([v, r]) => [v, div(...r)]));
export function bipartiteTr5(S) { let a = 0, b = 0; for (const r of fives(S).values()) { a += r[0]; b += r[1]; } return div(a, b); }

// ── Yönlü akış ────────────────────────────────────────────────────────────

const dcache = new WeakMap();
function directedAll(S) {
  if (!S.directed) throw new Error('Bu işlem yönlü akış ister');
  if (dcache.has(S)) return dcache.get(S);
  const T = measure(S.T), lin = hasLinearWeights(S);
  const node = new Map(S.V.map((v) => [v, { dOut: 0, dIn: 0, sOut: 0, sIn: 0, out: [0, 0], in: [0, 0], cyc: 0, tra: 0, den: 0 }]));
  let room = 0, E = 0, loops = 0, sym = 0, W = 0;
  sweep(S, (c, G) => {
    const k = G.present.size;
    room += k * k * c.m; E += G.links * c.m; W += k * c.m;
    if (!G.links) return;
    for (const v of G.present) {
      const O = G.out.get(v), I = G.in.get(v), r = node.get(v);
      r.dOut += O.size * c.m; r.dIn += I.size * c.m;
      if (O.has(v)) loops += c.m;
      for (const u of O.keys()) if (G.out.get(u).has(v)) sym += c.m;
      for (const [N, x] of [[O, r.out], [I, r.in]]) {
        x[1] += N.size * N.size * c.m;
        for (const a of N.keys()) for (const b of N.keys()) if (G.out.get(a).has(b)) x[0] += c.m;
      }
      for (const u of I.keys()) if (u !== v) for (const w of O.keys()) if (w !== v && w !== u) {
        r.den += c.m;
        if (G.out.get(w).has(u)) r.cyc += c.m;
        if (G.out.get(u).has(w)) r.tra += c.m;
      }
    }
  });
  sweep(S, (c, G) => {
    for (const [t, q] of quadrature(S, c, lin)) for (const v of G.present) for (const [u, p] of G.out.get(v)) {
      const w = wAt(S, p, t) * q;
      node.get(v).sOut += w; node.get(u).sIn += w;
    }
  }, { weights: true });
  const r = { T, node, room, E, loops, sym, W };
  dcache.set(S, r);
  return r;
}
export function directedMetrics(S) {
  const r = directedAll(S);
  let cyc = 0, tra = 0, den = 0;
  for (const x of r.node.values()) { cyc += x.cyc; tra += x.tra; den += x.den; }
  return { density: div(r.E, r.room), loops: div(r.loops, r.W), symmetric: div(r.sym, r.E), trCyclic: div(cyc, den), trTransitive: div(tra, den), inOut: correlation([...r.node.values()].map((x) => x.dIn), [...r.node.values()].map((x) => x.dOut)) };
}
export function directedNode(S) {
  const { T, node } = directedAll(S);
  return new Map([...node].map(([v, r]) => [v, {
    dOut: r.dOut / T, dIn: r.dIn / T, sOut: r.sOut / T, sIn: r.sIn / T,
    ccOut: div(...r.out), ccIn: div(...r.in), ccCyclic: div(r.cyc, r.den), ccTransitive: div(r.tra, r.den),
  }]));
}
