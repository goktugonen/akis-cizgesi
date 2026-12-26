import { cmp, meet, unite, minus, measure, toRaw, clipPieces, sumPieces, makeIv } from './time.js';
import { sweep } from './sweep.js';
import { basics, div } from './basic.js';
import { cluster, induce, like, undirectedView, mutualView, rawCluster, unweightedPieces, nodePieces } from './stream.js';

export const density = (S) => { const B = basics(S); return div(B.E, B.pairs); };

// ── Klikler ───────────────────────────────────────────────────────────────

/** Yoğunluğu 1 olan küme: ikisi birden C'de olan her çift o anda bağlıdır. */
export function isClique(S0, C) {
  if (S0.bipartite) { // [2] §3: yalnız üst-alt çiftleri bağlı olmalı
    const S = induce(undirectedView(S0), cluster(S0, C));
    let ok = true;
    sweep(S, (c, G) => { let a = 0; for (const v of G.present) if (S.side.get(v) === 'top') a++; if (G.links !== a * (G.present.size - a)) ok = false; }, { points: true });
    return ok;
  }
  const S = induce(mutualView(S0), cluster(S0, C));
  let ok = true;
  sweep(S, (c, G) => { const k = G.present.size; if (2 * G.links !== k * (k - 1)) ok = false; }, { points: true });
  return ok;
}

/** En büyük kompakt klikler [b,e]×X, |X| ≥ 2. Her klik, içindeki bir bağlantının
 * başladığı anda başlar ve bir bağlantının bittiği anda biter.
 * İki parçalı akışta iki parçalı klikler bulunur: aynı taraftaki düğümler, birlikte
 * mevcut oldukları sürece yardımcı bağlarla bağlı sayılır; başlangıcı yine gerçek bir bağ verir. */
export function maximalCliques(S0, { limit = Infinity, minSize = 2 } = {}) {
  const S = S0.bipartite ? undirectedView(S0) : mutualView(S0);
  const L = [];
  S.links.forEach((l) => l.times.forEach((iv) => L.push({ u: l.u, v: l.v, iv })));
  if (S0.bipartite) {
    const used = new Set(S.links.flatMap((l) => [l.u, l.v])), V = S.V.filter((v) => used.has(v));
    V.forEach((u, i) => { for (const v of V.slice(i + 1)) if (S.side.get(u) === S.side.get(v)) for (const iv of meet(S.times.get(u), S.times.get(v))) L.push({ u, v, iv, aux: true }); });
  }
  L.sort((x, y) => cmp(x.iv.b, x.iv.bs, y.iv.b, y.iv.bs));
  const end = new Map(S.V.map((v) => [v, new Map()])); // canlı bağlantı: komşu → {son, sıra}
  const live = [];
  const out = [];
  const ge = (x, y) => cmp(x.e, x.es, y.e, y.es) >= 0;
  for (let i = 0; i < L.length;) {
    let j = i;
    const s = L[i].iv;
    for (let k = live.length - 1; k >= 0; k--) if (cmp(live[k].iv.e, live[k].iv.es, s.b, s.bs) <= 0) {
      const d = live[k];
      if (end.get(d.u).get(d.v)?.iv === d.iv) { end.get(d.u).delete(d.v); end.get(d.v).delete(d.u); }
      live.splice(k, 1);
    }
    while (j < L.length && cmp(L[j].iv.b, L[j].iv.bs, s.b, s.bs) === 0) {
      const l = L[j], rec = { iv: l.iv, idx: j, aux: l.aux };
      end.get(l.u).set(l.v, rec); end.get(l.v).set(l.u, rec); live.push(l); j++;
    }
    for (let q = i; q < j; q++) {
      if (L[q].aux) continue;
      const { u, v, iv } = L[q];
      const f = new Map();
      for (const [y, a] of end.get(u)) {
        const b = end.get(v).get(y);
        if (b) f.set(y, ge(a.iv, b.iv) ? b.iv : a.iv);
      }
      // Olası bitişler: iv.e ve ortak komşuluktaki daha erken bağlantı sonları.
      const ends = new Map([[`${iv.e}|${iv.es}`, iv]]);
      const note = (x) => { if (!ge(x, iv)) ends.set(`${x.e}|${x.es}`, x); };
      const ys = [...f.keys()];
      ys.forEach((y, a) => { note(f.get(y)); for (let b = a + 1; b < ys.length; b++) { const r = end.get(y).get(ys[b]); if (r) note(r.iv); } });
      for (const x of ends.values()) {
        const P = ys.filter((y) => ge(f.get(y), x));
        const nb = new Map(P.map((y) => [y, new Set(P.filter((z) => z !== y && end.get(y).has(z) && ge(end.get(y).get(z).iv, x)))]));
        bronKerbosch(nb, (K) => {
          const X = [u, v, ...K];
          if (X.length < minSize) return true;
          let tight = false, first = true;
          for (let a = 0; a < X.length && first; a++) for (let b = a + 1; b < X.length; b++) {
            const r = end.get(X[a]).get(X[b]);
            if (cmp(r.iv.e, r.iv.es, x.e, x.es) === 0) tight = true;
            if (!r.aux && r.idx >= i && r.idx < q) { first = false; break; }
          }
          if (tight && first) {
            const r = toRaw({ b: s.b, bs: s.bs, e: x.e, es: x.es }, S.discrete);
            out.push({ nodes: S.V.length > 5000 ? X : order(S, X), b: r[0], e: r[1], openLeft: !!r[2], openRight: !!r[3] });
          }
          return out.length < limit;
        });
        if (out.length >= limit) return out;
      }
    }
    i = j;
  }
  return out;
}

const order = (S, X) => { const at = rank(S); return X.sort((a, b) => at.get(a) - at.get(b)); };
const ranks = new WeakMap();
const rank = (S) => { if (!ranks.has(S.V)) ranks.set(S.V, new Map(S.V.map((v, i) => [v, i]))); return ranks.get(S.V); };

function bronKerbosch(nb, emit) {
  const rec = (R, P, X) => {
    if (!P.size && !X.size) return emit(R);
    let pivot, best = -1;
    for (const s of [P, X]) for (const y of s) {
      let c = 0;
      for (const z of nb.get(y)) if (P.has(z)) c++;
      if (c > best) { best = c; pivot = y; }
    }
    for (const y of [...P]) {
      if (nb.get(pivot).has(y)) continue;
      const N = nb.get(y), keep = (s) => new Set([...s].filter((z) => N.has(z)));
      if (rec([...R, y], keep(P), keep(X)) === false) return false;
      P.delete(y); X.add(y);
    }
    return true;
  };
  rec([], new Set(nb.keys()), new Set());
}

// ── Kümeler ───────────────────────────────────────────────────────────────

export function clusterDegrees(S0, C0) {
  const S = undirectedView(S0), C = cluster(S, C0), T = measure(S.T);
  const nodes = new Map([...C.keys()].map((v) => [v, { int: 0, ext: 0 }]));
  const N = new Map();
  for (const l of S.links) for (const [v, u] of [[l.u, l.v], [l.v, l.u]]) {
    if (!C.has(v)) continue;
    const reach = meet(l.times, C.get(v));       // v ∈ C iken görülen u
    const inside = meet(reach, C.get(u) || []);
    nodes.get(v).int += div(measure(inside), T);
    nodes.get(v).ext += div(measure(reach) - measure(inside), T);
    N.set(u, unite([...(N.get(u) || []), ...reach]));
  }
  let internal = 0, external = 0, W = 0, avg = 0;
  for (const [u, ts] of N) {
    const i = measure(meet(ts, C.get(u) || []));
    internal += i; external += measure(ts) - i;
  }
  for (const [v, ts] of C) { W += measure(ts); avg += measure(ts) * nodes.get(v).int; }
  return { internal: div(internal, T), external: div(external, T), avg: div(avg, W), nodes, neighborhood: rawCluster(S, N) };
}

/** Küme içi ve kümeler arası yoğunluk. Aile üyeleri çakışabilir. */
export function familyDensities(S0, F) {
  const S = undirectedView(S0), Cs = Object.values(F).map((C) => cluster(S, C));
  const co = (A, B, link) => {
    let s = 0;
    if (link) {
      for (const l of S.links) for (const [x, y] of [[l.u, l.v], [l.v, l.u]]) if (A.has(x) && B.has(y)) s += measure(meet(l.times, meet(A.get(x), B.get(y))));
    } else for (const [x, a] of A) for (const [y, b] of B) if (x !== y) s += measure(meet(a, b));
    return s;
  };
  let ia = 0, ib = 0, ea = 0, eb = 0;
  Cs.forEach((A, i) => Cs.forEach((B, j) => {
    if (i === j) { ia += co(A, B, true); ib += co(A, B, false); }
    else { ea += co(A, B, true); eb += co(A, B, false); }
  }));
  return { intra: div(ia, ib), inter: div(ea, eb) };
}

export function complement(S, C0) {
  const C = cluster(S, C0);
  return new Map([...S.times].map(([v, ts]) => [v, minus(ts, C.get(v) || [])]).filter(([, ts]) => ts.length));
}
export const externalDensity = (S, C) => familyDensities(S, { in: cluster(S, C), out: complement(S, C) }).inter;

export function quotientStream(S0, F) {
  const S = undirectedView(S0), names = Object.keys(F), Cs = names.map((k) => cluster(S, F[k]));
  const links = [];
  for (let i = 0; i < Cs.length; i++) for (let j = i + 1; j < Cs.length; j++) {
    const ts = [];
    for (const l of S.links) for (const [x, y] of [[l.u, l.v], [l.v, l.u]]) if (Cs[i].has(x) && Cs[j].has(y)) ts.push(...meet(l.times, meet(Cs[i].get(x), Cs[j].get(y))));
    if (ts.length) { const u = unite(ts); links.push({ u: names[i], v: names[j], times: u, pieces: unweightedPieces(u) }); }
  }
  return like(S, { V: names, times: new Map(names.map((k, i) => [k, unite([...Cs[i].values()].flat())])), links, weighted: false, nodeWeighted: false, bipartite: false, side: new Map(), label: new Map(), group: new Map() });
}

/** Çizgi akışı. Ağırlıklı akışta düğüm ağırlığı, karşılık geldiği bağlantının ağırlığıdır. */
export function lineStream(S0) {
  const S = undirectedView(S0), id = (l) => `${l.u}–${l.v}`;
  const at = new Map(S.V.map((v) => [v, []]));
  S.links.forEach((l) => { at.get(l.u).push(l); at.get(l.v).push(l); });
  const links = [];
  // Farklı iki bağlantı en çok bir uçta buluşur, bu yüzden çift bir kez görülür.
  for (const Ls of at.values()) for (let i = 0; i < Ls.length; i++) for (let j = i + 1; j < Ls.length; j++) {
    const ts = meet(Ls[i].times, Ls[j].times);
    if (ts.length) links.push({ u: id(Ls[i]), v: id(Ls[j]), times: ts, pieces: unweightedPieces(ts) });
  }
  return like(S, { V: S.links.map(id), times: new Map(S.links.map((l) => [id(l), l.times])), links, weighted: false, nodeWeighted: S.weighted, nodePieces: S.weighted ? new Map(S.links.map((l) => [id(l), l.pieces])) : null, bipartite: false, side: new Map(), label: new Map(), group: new Map() });
}

// ── Çekirdekler ───────────────────────────────────────────────────────────

/** Her (t,v) ∈ W için çekirdek sayısı; ardışık eş değerler birleştirilir. */
export function coreIntervals(S0) {
  const S = undirectedView(S0), res = new Map(S.V.map((v) => [v, []]));
  sweep(S, (c, G) => {
    const deg = new Map([...G.present].map((v) => [v, G.out.get(v).size]));
    const buckets = [];
    for (const [v, d] of deg) (buckets[d] ||= []).push(v);
    const done = new Set();
    let k = 0;
    for (let d = 0; d < buckets.length; d++) {
      while (buckets[d]?.length) {
        const v = buckets[d].pop();
        if (done.has(v) || deg.get(v) !== d) continue;
        k = Math.max(k, d);
        done.add(v);
        const R = res.get(v), p = R[R.length - 1];
        if (p && p.core === k && p.e === c.b && p.es === c.bs) { p.e = c.e; p.es = c.es; }
        else R.push({ core: k, b: c.b, bs: c.bs, e: c.e, es: c.es });
        for (const u of G.out.get(v).keys()) if (!done.has(u) && deg.get(u) > d) {
          const x = deg.get(u) - 1;
          deg.set(u, x); (buckets[x] ||= []).push(u);
        }
      }
    }
  }, { points: true });
  return res;
}
export function coreNumbers(S) {
  const out = [];
  for (const [id, ivs] of coreIntervals(S)) for (const iv of ivs) {
    const r = toRaw(iv, S.discrete);
    out.push({ id, core: iv.core, b: r[0], e: r[1], openLeft: !!r[2], openRight: !!r[3] });
  }
  return out;
}
function coreCluster(S, keep) {
  const C = new Map();
  for (const [id, ivs] of coreIntervals(S)) { const u = unite(ivs.filter((x) => keep(x.core))); if (u.length) C.set(id, u); }
  return rawCluster(S, C);
}
export const kCore = (S, k) => coreCluster(S, (c) => c >= k);
/** k-kabuk: C_k \ C_{k+1} */
export const kShell = (S, k) => coreCluster(S, (c) => c === k);

// ── Bağlılık ──────────────────────────────────────────────────────────────

export function weakComponents(S) {
  const seg = [], of = new Map();
  for (const v of S.V) of.set(v, S.times.get(v).map((iv) => { seg.push({ v, iv, p: seg.length }); return seg.length - 1; }));
  const root = (i) => { while (seg[i].p !== i) i = seg[i].p = seg[seg[i].p].p; return i; };
  const at = (v, iv) => of.get(v).find((i) => meet([seg[i].iv], [iv]).length);
  for (const l of S.links) for (const iv of l.times) seg[root(at(l.u, iv))].p = root(at(l.v, iv));
  const comps = new Map();
  seg.forEach((s, i) => {
    const r = root(i);
    if (!comps.has(r)) comps.set(r, new Map());
    const C = comps.get(r);
    C.set(s.v, [...(C.get(s.v) || []), s.iv]);
  });
  return [...comps.values()].map((C) => rawCluster(S, C)).sort((a, b) => Object.keys(b).length - Object.keys(a).length);
}
export const isWeaklyConnected = (S) => weakComponents(S).length <= 1;

export function componentsAt(G) {
  const seen = new Set(), out = [];
  for (const v of G.present) {
    if (seen.has(v)) continue;
    const comp = [v];
    seen.add(v);
    for (let i = 0; i < comp.length; i++) for (const A of G.out === G.in ? [G.out] : [G.out, G.in]) for (const u of A.get(comp[i]).keys()) if (!seen.has(u)) { seen.add(u); comp.push(u); }
    out.push(comp);
  }
  return out;
}

/** Bağlı bileşenler: V_C'nin her t ∈ T_C için G_t'nin bağlı bileşeni olduğu en büyük T_C×V_C. */
export function strongComponents(S0) {
  const S = undirectedView(S0), at = rank(S), out = [];
  let open = new Map();
  sweep(S, (c, G) => {
    const next = new Map();
    for (const comp of componentsAt(G)) {
      comp.sort((a, b) => at.get(a) - at.get(b));
      const key = JSON.stringify(comp), p = open.get(key);
      if (p && p.iv.e === c.b && p.iv.es === c.bs) { p.iv.e = c.e; p.iv.es = c.es; next.set(key, p); }
      else { const r = { nodes: comp, iv: { ...c } }; out.push(r); next.set(key, r); }
    }
    open = next;
  }, { points: true });
  return out.map(({ nodes, iv }) => { const r = toRaw(iv, S.discrete); return { nodes, b: r[0], e: r[1], openLeft: !!r[2], openRight: !!r[3] }; });
}

/** R: aynı anda birbirine erişebilen düğümler bağlıdır. */
export function reachabilityStream(S0) {
  const S = undirectedView(S0), at = new Map();
  const key = (u, v) => u + '\u0000' + v;
  sweep(S, (c, G) => {
    for (const comp of componentsAt(G)) for (let i = 0; i < comp.length; i++) for (let j = i + 1; j < comp.length; j++) {
      const [u, v] = rank(S).get(comp[i]) < rank(S).get(comp[j]) ? [comp[i], comp[j]] : [comp[j], comp[i]];
      const k = key(u, v);
      if (!at.has(k)) at.set(k, { u, v, times: [] });
      const ts = at.get(k).times, p = ts[ts.length - 1];
      if (p && p.e === c.b && p.es === c.bs) { p.e = c.e; p.es = c.es; } else ts.push({ b: c.b, bs: c.bs, e: c.e, es: c.es });
    }
  }, { points: true });
  return like(S, { links: [...at.values()].map((l) => ({ ...l, pieces: unweightedPieces(l.times) })), weighted: false, bipartite: false });
}
/** En büyük güçlü bağlı kompakt kümeler = R'nin en büyük kompakt klikleri. */
export const maximalStrongClusters = (S, o) => maximalCliques(reachabilityStream(S), o);

// ── Δ çözümlemesi ve eşik ─────────────────────────────────────────────────

export function deltaStream(S, D, { weighted = false } = {}) {
  if (!(D >= 0)) throw new Error('Δ sıfır ya da büyük olmalı');
  if (S.T.length !== 1) throw new Error('Δ çözümlemesi T tek aralık olduğunda tanımlıdır');
  const d = S.discrete, half = D / 2, h = d ? Math.floor(half) : half, T0 = S.T[0];
  const lo = d ? Math.ceil(T0.b + half) : T0.b + half, hi = d ? Math.floor(T0.e - 1 - half) : T0.e - half;
  if (hi < lo || (hi === lo && !d)) throw new Error('Δ, akışın süresinden küçük olmalı');
  const T = [makeIv([lo, hi], d)];
  const grow = (ts) => meet(unite(ts.map((x) => ({ ...x, b: x.b - h, e: x.e + h }))), T);
  const trap = (ts) => {
    const ps = [];
    for (const x of ts) {
      const b = x.b, e = d ? x.e - 1 : x.e, one = d ? 1 : 0;
      const f = (t) => Math.max(0, Math.min(t + h, e) - Math.max(t - h, b) + one);
      const P = [...new Set([b - h, b + h, e - h, e + h])].sort((p, q) => p - q);
      if (P.length === 1) ps.push({ ...makeIv([P[0], P[0]], d), w0: f(P[0]), w1: f(P[0]) });
      for (let i = 0; i + 1 < P.length; i++) {
        const end = d ? (i + 2 === P.length ? P[i + 1] : P[i + 1] - 1) : P[i + 1];
        ps.push({ ...makeIv([P[i], end], d), w0: f(P[i]), w1: f(end) });
      }
    }
    return clipPieces(sumPieces(ps, d), T, d);
  };
  return like(S, {
    T, weighted, times: new Map([...S.times].map(([v, ts]) => [v, grow(ts)])),
    nodeWeighted: weighted, nodePieces: weighted ? new Map([...S.times].map(([v, ts]) => [v, trap(ts)])) : null,
    links: S.links.map((l) => { const ts = grow(l.times); return { u: l.u, v: l.v, times: ts, pieces: weighted ? trap(l.times) : unweightedPieces(ts) }; }),
  });
}

/**
 * S_τ: ağırlığı τ ve üstü olan bağlantı anları. nodeTau verilirse düğümler de ω(t,v) ≥ nodeTau
 * koşuluyla süzülür ve bağlantılar kalan düğüm zamanlarına kırpılır. tau null ise bağlantılar süzülmez.
 */
export function thresholdStream(S, tau, { nodeTau = null } = {}) {
  const above = (ps, x) => (x === null || x === undefined ? unite(ps) : unite(ps.map((p) => cutAt(S, p, x)).filter(Boolean)));
  const times = nodeTau === null ? S.times : new Map(S.V.map((v) => [v, above(nodePieces(S, v), nodeTau)]));
  return like(S, {
    weighted: false, nodeWeighted: false, times,
    links: S.links.map((l) => { const ts = meet(above(l.pieces, tau), meet(times.get(l.u), times.get(l.v))); return { u: l.u, v: l.v, times: ts, pieces: unweightedPieces(ts) }; }),
  });
}
/** Parçanın ağırlığı τ ve üstü olan kısmı. */
function cutAt(S, p, tau) {
  if (p.w0 >= tau && p.w1 >= tau) return { ...p };
  if (p.w0 < tau && p.w1 < tau) return null;
  const e = S.discrete ? p.e - 1 : p.e, x = p.b + ((tau - p.w0) / (p.w1 - p.w0)) * (e - p.b);
  if (S.discrete) return p.w0 < tau ? { ...p, b: Math.ceil(x - 1e-9) } : { ...p, e: Math.floor(x + 1e-9) + 1 };
  return p.w0 < tau ? { ...p, b: x, bs: 0 } : { ...p, e: x, es: 1 };
}
