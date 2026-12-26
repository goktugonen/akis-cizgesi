import { meet, unite, measure, sumPieces, clipPiece } from './time.js';
import { sweep, quadrature, hasLinearWeights, wAt } from './sweep.js';
import { basics, div } from './basic.js';
import { like, undirectedView, unweightedPieces, linkTimes } from './stream.js';
import { has } from './time.js';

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
  const node = new Map(S.V.map((v) => [v, { s: 0, d: 0, barrat: 0, cc: zero() }]));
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
          r.cc.product[1] += a * b * q;
          if (p) { r.cc.product[0] += a * b * wAt(S, p, t) * q; r.barrat += 2 * (a + b) * q; }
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
  };
}

export function weightedNode(S0) {
  const { T, node } = weightedAll(S0), out = new Map();
  for (const [v, r] of node) {
    const s = div(r.s, T), d = div(r.d, T), den = 2 * s * (d - 1);
    out.set(v, { strength: s, ccBarrat: den > 0 ? r.barrat / T / den : 0, cc: Object.fromEntries(KINDS.map((k) => [k, div(...r.cc[k])])) });
  }
  return out;
}
/** Derece ile gücün birleşimi: d(v)·(s(v)/d(v))^α */
export const degreeStrength = (d, s, alpha) => (d ? d * (s / d) ** alpha : 0);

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
 * İzdüşüm. weighted: false → ağırlıksız; true ya da 'count' → ω(t,uv) = |N_t(u) ∩ N_t(v)|;
 * 'jaccard' → ω(t,uv) = |N_t(u) ∩ N_t(v)| / |N_t(u) ∪ N_t(v)| (anlık Jaccard katsayısı).
 */
export function projection(S0, side, { weighted = false } = {}) {
  need(S0);
  const S = undirectedView(S0), V = sideOf(S, side), at = new Map(), N = new Map();
  for (const l of S.links) {
    const [a, b] = S.side.get(l.u) === side ? [l.u, l.v] : [l.v, l.u];
    if (!N.has(b)) N.set(b, []);
    N.get(b).push([a, l.times]);
  }
  const at0 = new Map(V.map((v, i) => [v, i]));
  for (const L of N.values()) {
    L.sort((x, y) => at0.get(x[0]) - at0.get(y[0]));
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const ts = meet(L[i][1], L[j][1]);
      if (!ts.length) continue;
      const k = L[i][0] + '\0' + L[j][0];
      if (!at.has(k)) at.set(k, { u: L[i][0], v: L[j][0], raw: [] });
      at.get(k).raw.push(...ts);
    }
  }
  const degree = new Map(); // d_t(v), parça parça sabit
  if (weighted === 'jaccard') for (const v of V) degree.set(v, sumPieces(unweightedPieces(S.links.filter((l) => l.u === v || l.v === v).flatMap((l) => l.times)), S.discrete, true));
  const links = [...at.values()].map(({ u, v, raw }) => {
    const times = unite(raw);
    let pieces = weighted ? sumPieces(unweightedPieces(raw), S.discrete, true) : unweightedPieces(times);
    if (weighted === 'jaccard') pieces = pieces.flatMap((p) => degree.get(u).flatMap((a) => degree.get(v).flatMap((b) => {
      const [c] = meet(meet([p], [a]), [b]);
      return c ? [{ ...c, w0: p.w0 / (a.w0 + b.w0 - p.w0), w1: p.w0 / (a.w0 + b.w0 - p.w0) }] : [];
    })));
    return { u, v, times, pieces };
  });
  return like(S, { V, times: new Map(V.map((v) => [v, S.times.get(v)])), links, bipartite: false, weighted: !!weighted, side: new Map() });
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
  return { density: div(r.E, r.room), loops: div(r.loops, r.W), symmetric: div(r.sym, r.E), trCyclic: div(cyc, den), trTransitive: div(tra, den) };
}
export function directedNode(S) {
  const { T, node } = directedAll(S);
  return new Map([...node].map(([v, r]) => [v, {
    dOut: r.dOut / T, dIn: r.dIn / T, sOut: r.sOut / T, sIn: r.sIn / T,
    ccOut: div(...r.out), ccIn: div(...r.in), ccCyclic: div(r.cyc, r.den), ccTransitive: div(r.tra, r.den),
  }]));
}
export { clipPiece };
