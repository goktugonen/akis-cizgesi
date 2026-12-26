import { meet, unite, measure, cmp } from './time.js';
import { sweep } from './sweep.js';
import { undirectedView, linkTimes, linkOf, nodePieces } from './stream.js';
import { has, find, weightAt } from './time.js';

export const div = (a, b) => (b ? a / b : 0);

/** v'nin G_t'deki kapalı ve bütün komşu çiftleri (üçgen, çatal). */
export function trianglesAt(adj, v) {
  const N = adj.get(v), ids = [...N.keys()];
  const wedges = (ids.length * (ids.length - 1)) / 2;
  let tri = 0;
  for (let i = 0; i < ids.length; i++) {
    const A = adj.get(ids[i]);
    for (let j = i + 1; j < ids.length; j++) if (A.has(ids[j])) tri++;
  }
  return [tri, wedges];
}

const cache = new WeakMap();

/** Bütün temel integraller tek süpürmede. */
export function basics(S0) {
  if (cache.has(S0)) return cache.get(S0);
  const S = undirectedView(S0), nV = S.V.length;
  const T = measure(S.T);
  const node = new Map(S.V.map((v) => [v, { pres: measure(S.times.get(v)), deg: 0, room: 0, tri: 0, wedge: 0, cct: 0 }]));
  let W = 0, E = 0, pairs = 0, tri = 0, wedge = 0, dT = 0, ccT = 0, ccS = 0;
  const series = [];
  sweep(S, (c, G) => {
    const k = G.present.size, l = G.links;
    W += k * c.m; E += l * c.m; pairs += (k * (k - 1) * c.m) / 2;
    let ct = 0, cw = 0, cs = 0;
    for (const v of G.present) {
      const r = node.get(v), d = G.out.get(v).size;
      r.room += (k - 1) * c.m;
      if (!d) continue;
      r.deg += d * c.m;
      if (d < 2) continue;
      const [a, w] = trianglesAt(G.out, v);
      r.tri += a * c.m; r.wedge += w * c.m; r.cct += (a / w) * c.m;
      ct += a; cw += w; cs += a / w;
    }
    tri += ct * c.m; wedge += cw * c.m; ccS += cs * c.m;
    dT += k * ((2 * l) / nV) * c.m;
    ccT += k * div(ct, cw) * c.m;
    series.push({ b: c.b, e: c.e, k: k / nV, l: div(2 * l, nV * (nV - 1)), nodes: k, links: l, d: (2 * l) / nV, dExp: (2 * l) / k, density: div(2 * l, k * (k - 1)), cc: div(ct, cw), ccMean: cs / k });
  });
  const res = { S, T, W, E, pairs, node, tri, wedge, dT: div(dT, W), ccT: div(ccT, W), ccS: div(ccS, T * nV), series };
  cache.set(S0, res);
  return res;
}

/** Zamana bağlı eğriler: G_t'nin sabit olduğu her hücre için bir kayıt. */
export const timeSeries = (S) => basics(S).series;

export function metrics(S0) {
  const B = basics(S0), { S, T, W, E } = B, nV = S.V.length;
  const n = div(W, T), VV = (nV * (nV - 1)) / 2;
  let sumV = 0, dV = 0, ccV = 0;
  for (const r of B.node.values()) {
    sumV += r.pres;
    dV += r.pres * div(r.deg, T);
    ccV += r.pres * div(r.tri, r.wedge);
  }
  const interAll = B.pairs, unionAll = (nV - 1) * sumV - interAll;
  const all = unite([...S.times.values()].flat());
  const span = all.length ? all[all.length - 1].e - all[0].b : 0;
  const alive = [...S.times.values()].filter((x) => x.length).length;
  const isT = (ivs) => ivs.length === S.T.length && ivs.every((x, i) => cmp(x.b, x.bs, S.T[i].b, S.T[i].bs) === 0 && cmp(x.e, x.es, S.T[i].e, S.T[i].es) === 0);
  const isLinkStream = [...S.times.values()].every(isT);
  return {
    cov: div(W, T * nV), n, m: div(E, T), k: div(W, nV), l: div(E, VV),
    uniformity: div(interAll, unionAll), compactness: div(W, span * alive), density: div(E, B.pairs),
    dV: div(dV, W), dT: B.dT, dS: div(2 * E, T * nV), dSExp: div(2 * E, W),
    ccV: div(ccV, W), ccT: B.ccT, ccS: B.ccS, tr: div(B.tri, B.wedge),
    sizeT: T, sizeV: nV, sizeW: W, sizeE: E,
    isLinkStream, isGraphEquivalent: isLinkStream && S.links.every((l) => isT(l.times)),
  };
}

export function nodeMetrics(S) {
  const B = basics(S), out = new Map();
  for (const [v, r] of B.node) {
    out.set(v, {
      presence: r.pres, n: div(r.pres, B.T), density: div(r.deg, r.room), degree: div(r.deg, B.T), expDegree: div(r.deg, r.pres),
      cc: div(r.tri, r.wedge), ccMeanPresent: div(r.cct, r.pres), ccMeanAll: div(r.cct, B.T),
    });
  }
  return out;
}

export function pairMetrics(S0, u, v) {
  const S = undirectedView(S0);
  const t = measure(linkTimes(u === v ? S0 : S, u, v)), Tu = S.times.get(u), Tv = S.times.get(v);
  const both = measure(meet(Tu, Tv));
  return { presence: t, m: div(t, measure(S.T)), density: div(t, both), uniformity: div(both, measure(unite([...Tu, ...Tv]))) };
}

/** G_t ve ona bağlı anlık ölçüler. */
export function instant(S0, t) {
  const S = undirectedView(S0), nV = S.V.length;
  const nodes = S.V.filter((v) => has(S.times.get(v), t));
  const adj = new Map(nodes.map((v) => [v, new Map()]));
  const links = [];
  for (const l of S0.links) {
    const p = find(l.pieces, t);
    if (p) links.push({ u: l.u, v: l.v, weight: weightAt(p, t, S.discrete) });
  }
  const nodeWeight = new Map(nodes.map((v) => [v, weightAt(find(nodePieces(S0, v), t), t, S.discrete)]));
  let m = 0;
  for (const l of S.links) if (has(l.times, t)) { m++; adj.get(l.u).set(l.v, 1); adj.get(l.v).set(l.u, 1); }
  const k = nodes.length, degree = new Map(), ccv = new Map();
  let tri = 0, wedge = 0, cs = 0;
  for (const v of nodes) {
    const [a, w] = trianglesAt(adj, v);
    degree.set(v, adj.get(v).size); ccv.set(v, div(a, w));
    tri += a; wedge += w; cs += div(a, w);
  }
  return {
    nodes, links, k: div(k, nV), l: div(2 * m, nV * (nV - 1)), d: div(2 * m, nV), dExp: div(2 * m, k), density: div(2 * m, k * (k - 1)),
    cc: div(tri, wedge), ccMeanPresent: div(cs, k), ccMeanAll: div(cs, nV), degree, ccv, nodeWeight,
  };
}

/** N(v) kümesi. */
export function neighborhood(S0, v) {
  const S = undirectedView(S0), out = new Map();
  for (const l of S.links) if (l.u === v || l.v === v) out.set(l.u === v ? l.v : l.u, l.times);
  return out;
}

/** ∫ω dt; ayrık zamanda anlar üzerinden toplam. */
export const weightIntegral = (ps) => ps.reduce((s, p) => s + ((p.w0 + p.w1) / 2) * (p.e - p.b), 0);

/** G(S): ω(v) ve ω(uv), ağırlıkların |T| üzerinden ortalamasıdır; en küçük ve en büyük değerleriyle. */
export function inducedGraph(S) {
  const T = measure(S.T) || 1;
  const w = (ps) => ({ weight: weightIntegral(ps) / T, wMin: Math.min(...ps.map((p) => Math.min(p.w0, p.w1))), wMax: Math.max(...ps.map((p) => Math.max(p.w0, p.w1))) });
  return {
    nodes: S.V.filter((v) => S.times.get(v).length).map((id) => ({ id, presence: measure(S.times.get(id)), ...w(nodePieces(S, id)) })),
    links: S.links.map((l) => ({ u: l.u, v: l.v, presence: measure(l.times), ...w(l.pieces) })),
  };
}
export { linkOf };
