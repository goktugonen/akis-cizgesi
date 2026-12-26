import { makeIv, unite, meet, minus, measure, toRaw, last, has, sumPieces, clipPieces, isEmpty, cmp } from './time.js';

/**
 * S = (T, V, W, E). İç gösterim:
 *   T: aralık listesi, V: kimlik dizisi, times: Map(id → aralık listesi) (= T_v),
 *   links: [{u, v, times (= T_uv), pieces (ağırlıklı parçalar)}]
 *   nodePieces: Map(id → ağırlıklı parçalar), yalnız nodeWeighted akışta (ω(t,v)).
 */

/** [b,e] · [b,e,w] · [b,e,w0,w1]; açık uç işaretleri [b,e,sol,sağ] ya da [b,e,w0,w1,sol,sağ] */
function pieceOf(r, weight, discrete) {
  const flags = typeof r[2] === 'boolean' ? [r[2], r[3]] : [r[4], r[5]];
  const p = makeIv([r[0], r[1], ...flags], discrete);
  p.w0 = typeof r[2] === 'number' ? r[2] : weight;
  p.w1 = typeof r[3] === 'number' ? r[3] : p.w0;
  return p;
}
export function createStream(spec) {
  const { discrete = false, directed = false, bipartite = false, strict = false } = spec;
  const nodes = (spec.nodes || []).map((n) => (typeof n === 'object' ? n : { id: n }));
  const rawT = spec.T ? (Array.isArray(spec.T[0]) ? spec.T : [spec.T]) : null;
  let T;
  if (rawT) T = unite(rawT.map((r) => makeIv(r, discrete)));
  else {
    let lo = Infinity, hi = -Infinity;
    const see = (ts) => (ts || []).forEach(([b, e]) => { lo = Math.min(lo, b); hi = Math.max(hi, e); });
    nodes.forEach((n) => see(n.times));
    (spec.links || []).forEach((l) => see(l.times));
    if (lo > hi) { lo = 0; hi = 0; }
    T = [makeIv([lo, hi], discrete)];
  }
  const V = [], times = new Map(), side = new Map(), label = new Map(), group = new Map(), rawNode = new Map();
  let nodeWeighted = !!spec.nodeWeighted;
  const addNode = (id, n) => {
    if (!times.has(id)) { V.push(id); times.set(id, []); }
    if (n?.side) side.set(id, n.side);
    if (n?.label) label.set(id, n.label);
    if (n?.group) group.set(id, n.group);
    const ps = n?.times ? n.times.map((r) => pieceOf(r, n.weight ?? 1, discrete)) : T.map((x) => ({ ...x, w0: n?.weight ?? 1, w1: n?.weight ?? 1 }));
    if (ps.some((p) => p.w0 !== 1 || p.w1 !== 1)) nodeWeighted = true;
    rawNode.set(id, [...(rawNode.get(id) || []), ...ps]);
    const ts = unite(ps);
    const inT = meet(ts, T);
    if (strict && measure(inT) !== measure(ts)) throw new Error(`"${id}" düğümü T dışında zaman içeriyor`);
    times.set(id, unite([...times.get(id), ...inT]));
  };
  for (const n of nodes) addNode(String(n.id), n);
  const byKey = new Map();
  let weighted = !!spec.weighted, clipped = 0;
  for (const l of spec.links || []) {
    let u = String(l.u), v = String(l.v);
    if (!times.has(u)) addNode(u);
    if (!times.has(v)) addNode(v);
    if (u === v && !directed) throw new Error(`"${u}" düğümü kendisine bağlı; döngü yalnız yönlü akışta olabilir`);
    if (!directed && byKey.has(pairKey(v, u))) [u, v] = [v, u];
    const key = pairKey(u, v);
    if (!byKey.has(key)) byKey.set(key, { u, v, raw: [] });
    for (const r of l.times || rawT || [[T[0].b, last(T[T.length - 1], discrete)]]) {
      const p = pieceOf(r, l.weight ?? 1, discrete);
      if (p.w0 !== 1 || p.w1 !== 1) weighted = true;
      byKey.get(key).raw.push(p);
    }
  }
  const links = [];
  for (const { u, v, raw } of byKey.values()) {
    const room = meet(times.get(u), times.get(v));
    const full = unite(raw), ts = meet(full, room);
    if (measure(ts) < measure(full) || ts.length < full.length) {
      if (strict) throw new Error(`"${u}"–"${v}" bağlantısı uçlarından biri yokken var`);
      clipped++;
    }
    if (!ts.length) continue;
    links.push({ u, v, times: ts, pieces: piecesOf(raw, ts, weighted, discrete) });
  }
  if (bipartite) {
    // Taraf bilgisi eksikse bağlantı yönünden çıkar: u üst, v alt.
    for (const l of links) {
      if (!side.has(l.u) && !side.has(l.v)) { side.set(l.u, 'top'); side.set(l.v, 'bottom'); }
      else if (!side.has(l.u)) side.set(l.u, other(side.get(l.v)));
      else if (!side.has(l.v)) side.set(l.v, other(side.get(l.u)));
      if (side.get(l.u) === side.get(l.v)) throw new Error(`İki parçalı akışta "${l.u}" ile "${l.v}" aynı tarafta`);
    }
    for (const v of V) if (!side.has(v)) side.set(v, 'bottom');
  }
  const nodePieces = nodeWeighted ? new Map(V.map((v) => [v, sumPieces(rawNode.get(v), discrete)])) : null;
  return build({ discrete, directed, bipartite, weighted, nodeWeighted, nodePieces, T, V, times, links, side, label, group, clipped });
}

const other = (s) => (s === 'top' ? 'bottom' : 'top');
export const pairKey = (u, v) => JSON.stringify([u, v]);

function piecesOf(raw, ts, weighted, discrete) {
  if (!weighted) return ts.map((x) => ({ ...x, w0: 1, w1: 1 }));
  return clipPieces(sumPieces(raw, discrete), ts, discrete);
}

/** İç gösterimden akış kurar (türetilmiş akışlar bunu kullanır). */
export function build(o) {
  const S = {
    discrete: false, directed: false, bipartite: false, weighted: false, nodeWeighted: false, nodePieces: null,
    side: new Map(), label: new Map(), group: new Map(), clipped: 0, ...o,
  };
  S.links = S.links.filter((l) => l.times.length);
  // Düğüm ağırlıkları her zaman düğümün mevcudiyetine kırpılır.
  S.nodePieces = S.nodeWeighted ? new Map(S.V.map((v) => [v, clipPieces(S.nodePieces.get(v) || [], S.times.get(v), S.discrete)])) : null;
  S.linkMap = new Map(S.links.map((l) => [pairKey(l.u, l.v), l]));
  return S;
}

export const like = (S, o) => build({ discrete: S.discrete, directed: S.directed, bipartite: S.bipartite, weighted: S.weighted, nodeWeighted: S.nodeWeighted, nodePieces: S.nodePieces, T: S.T, V: S.V, times: S.times, side: S.side, label: S.label, group: S.group, links: S.links, ...o });

export function linkOf(S, u, v) {
  return S.linkMap.get(pairKey(u, v)) || (S.directed ? undefined : S.linkMap.get(pairKey(v, u)));
}
export const linkTimes = (S, u, v) => linkOf(S, u, v)?.times || [];
export const unweightedPieces = (ts) => ts.map((x) => ({ ...x, w0: 1, w1: 1 }));
/** ω(t,v) parçaları; ağırlıksız düğümde 1. */
export const nodePieces = (S, v) => (S.nodeWeighted ? S.nodePieces.get(v) : unweightedPieces(S.times.get(v) || []));

/** Dışarıdan verilen kümeyi {id: [[b,e],…]} iç gösterime çevirir ve W ile kesiştirir. */
export function cluster(S, C) {
  const out = new Map();
  for (const [id, raw] of C instanceof Map ? C : Object.entries(C)) {
    if (!S.times.has(id)) throw new Error(`Bilinmeyen düğüm: "${id}"`);
    const ivs = unite(raw.map((r) => (Array.isArray(r) ? makeIv(r, S.discrete) : r)));
    const m = meet(ivs, S.times.get(id));
    if (m.length) out.set(id, m);
  }
  return out;
}
export const rawCluster = (S, C) => Object.fromEntries([...C].map(([id, ivs]) => [id, ivs.map((x) => toRaw(x, S.discrete))]));

/** S(C): kümenin ürettiği alt akış; V ve T değişmez. */
export function induce(S, C, extra = {}) {
  const get = (id) => C.get(id) || [];
  return like(S, {
    times: new Map(S.V.map((id) => [id, get(id)])),
    links: S.links.map((l) => {
      const ts = meet(l.times, meet(get(l.u), get(l.v)));
      return { u: l.u, v: l.v, times: ts, pieces: clipPieces(l.pieces, ts, S.discrete) };
    }),
    ...extra,
  });
}

export function subStream(S, { nodes, time, cluster: c } = {}) {
  let C = c ? cluster(S, c) : new Map(S.times);
  let T = S.T, V = S.V;
  if (time) {
    T = meet(S.T, unite((Array.isArray(time[0]) ? time : [time]).map((r) => makeIv(r, S.discrete))));
    C = new Map([...C].map(([id, ivs]) => [id, meet(ivs, T)]));
  }
  if (nodes) {
    const keep = new Set(nodes.map(String));
    V = S.V.filter((v) => keep.has(v));
    C = new Map([...C].filter(([id]) => keep.has(id)));
  }
  const R = induce(S, C);
  return like(R, { T, V, times: new Map(V.map((v) => [v, R.times.get(v)])), links: R.links.filter((l) => R.times.has(l.u) && C.has(l.u) && C.has(l.v)) });
}

function compatible(A, B) {
  if (A.discrete !== B.discrete || A.directed !== B.directed) throw new Error('İki akışın zaman türü ve yönlülüğü aynı olmalı');
}

export function intersect(A, B) {
  compatible(A, B);
  const V = A.V.filter((v) => B.times.has(v));
  return like(A, {
    T: meet(A.T, B.T), V,
    times: new Map(V.map((v) => [v, meet(A.times.get(v), B.times.get(v))])),
    links: A.links.map((l) => {
      const ts = meet(l.times, linkTimes(B, l.u, l.v));
      return { u: l.u, v: l.v, times: ts, pieces: clipPieces(l.pieces, ts, A.discrete) };
    }),
  });
}

export function union(A, B) {
  compatible(A, B);
  const V = [...A.V, ...B.V.filter((v) => !A.times.has(v))];
  const weighted = A.weighted || B.weighted;
  const links = A.links.map((l) => ({ ...l }));
  const at = new Map(links.map((l) => [pairKey(l.u, l.v), l]));
  for (const l of B.links) {
    const mine = at.get(pairKey(l.u, l.v)) || (A.directed ? undefined : at.get(pairKey(l.v, l.u)));
    if (!mine) { links.push({ ...l }); continue; }
    mine.times = unite([...mine.times, ...l.times]);
    mine.pieces = weighted ? sumPieces([...mine.pieces, ...l.pieces], A.discrete) : unweightedPieces(mine.times);
  }
  const nodeWeighted = A.nodeWeighted || B.nodeWeighted;
  return like(A, {
    weighted, nodeWeighted, T: unite([...A.T, ...B.T]), V, links,
    nodePieces: nodeWeighted ? new Map(V.map((v) => [v, sumPieces([...nodePieces(A, v) || [], ...nodePieces(B, v) || []], A.discrete)])) : null,
    times: new Map(V.map((v) => [v, unite([...(A.times.get(v) || []), ...(B.times.get(v) || [])])])),
    side: new Map([...B.side, ...A.side]), label: new Map([...B.label, ...A.label]), group: new Map([...B.group, ...A.group]),
  });
}

/** Yönleri atar: (t,uv) ∈ E ⇔ (t,u,v) ∈ E ya da (t,v,u) ∈ E. Döngüler düşer. */
export function undirectedView(S) {
  if (!S.directed) return S;
  const at = new Map();
  for (const l of S.links) {
    if (l.u === l.v) continue;
    const k = at.has(pairKey(l.v, l.u)) ? pairKey(l.v, l.u) : pairKey(l.u, l.v);
    const m = at.get(k);
    if (!m) at.set(k, { ...l });
    else {
      m.times = unite([...m.times, ...l.times]);
      m.pieces = S.weighted ? sumPieces([...m.pieces, ...l.pieces], S.discrete) : unweightedPieces(m.times);
    }
  }
  return like(S, { directed: false, links: [...at.values()] });
}

/** Yalnız iki yönü de olan bağlantılar (yönlü klik tanımı için). */
export function mutualView(S) {
  if (!S.directed) return S;
  const links = [];
  for (const l of S.links) {
    if (!(l.u < l.v)) continue;
    const ts = meet(l.times, linkTimes(S, l.v, l.u));
    links.push({ u: l.u, v: l.v, times: ts, pieces: unweightedPieces(ts) });
  }
  return like(S, { directed: false, weighted: false, links });
}

/** createStream'in kabul ettiği düz nesne; dışa aktarma ve işçiye gönderme için. */
export function toSpec(S) {
  const R = (x) => toRaw(x, S.discrete);
  const full = JSON.stringify(S.T.map(R));
  const weigh = (p) => {
    const [b, e, ...open] = R(p);
    return open.length ? [b, e, p.w0, p.w1, ...open] : p.w0 === p.w1 ? [b, e, p.w0] : [b, e, p.w0, p.w1];
  };
  return {
    T: S.T.map(R), discrete: S.discrete, directed: S.directed, bipartite: S.bipartite, weighted: S.weighted, nodeWeighted: S.nodeWeighted,
    nodes: S.V.map((id) => {
      const n = { id }, ts = S.times.get(id).map(R);
      if (S.nodeWeighted) n.times = S.nodePieces.get(id).map(weigh);
      else if (JSON.stringify(ts) !== full) n.times = ts;
      for (const k of ['side', 'label', 'group']) if (S[k].has(id)) n[k] = S[k].get(id);
      return n;
    }),
    links: S.links.map((l) => ({
      u: l.u, v: l.v,
      times: S.weighted ? l.pieces.map(weigh) : l.times.map(R),
    })),
  };
}

export { has, measure, cmp, isEmpty, minus };
