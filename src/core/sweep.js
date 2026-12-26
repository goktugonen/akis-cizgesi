import { cmp, last, weightAt } from './time.js';

/**
 * Zamanı G_t'nin sabit kaldığı hücrelere böler ve her hücrede geri çağırır.
 * Bütün ölçüler bu hücreler üzerinden toplamdır; örnekleme ya da dilimleme yoktur.
 * G: { present:Set, out:Map(id→Map(id→parça)), in: aynı, links: canlı bağlantı sayısı }.
 * Yönsüz akışta out === in. weights: hücreler ağırlık parçalarında da bölünür; G.weight düğüm parçalarını tutar.
 */
export function sweep(S, cb, { points = false, weights = false } = {}) {
  const ev = [];
  const add = (iv, f, g) => { ev.push([iv.b, iv.bs, 1, f], [iv.e, iv.es, 0, g]); };
  const present = new Set(), out = new Map(), inn = S.directed ? new Map() : out;
  for (const v of S.V) { out.set(v, new Map()); if (S.directed) inn.set(v, new Map()); }
  const G = { present, out, in: inn, links: 0, weight: new Map() };
  for (const iv of S.T) add(iv, () => {}, () => {});
  for (const [v, ivs] of S.times) for (const iv of ivs) add(iv, () => present.add(v), () => present.delete(v));
  if (weights && S.nodeWeighted) for (const [v, ps] of S.nodePieces) for (const p of ps) add(p, () => G.weight.set(v, p), () => G.weight.delete(v));
  for (const l of S.links) for (const p of weights ? l.pieces : l.times) {
    add(p, () => { out.get(l.u).set(l.v, p); inn.get(l.v).set(l.u, p); G.links++; },
      () => { out.get(l.u).delete(l.v); inn.get(l.v).delete(l.u); G.links--; });
  }
  // Aynı kesimde önce çıkanlar, sonra girenler işlenir.
  ev.sort((x, y) => cmp(x[0], x[1], y[0], y[1]) || x[2] - y[2]);
  for (let i = 0; i < ev.length;) {
    const [b, bs] = ev[i];
    while (i < ev.length && ev[i][0] === b && ev[i][1] === bs) ev[i++][3]();
    if (i === ev.length) break;
    const [e, es] = ev[i];
    if (e === b && !points) continue;
    if (!present.size) continue;
    cb({ b, bs, e, es, m: e - b }, G);
  }
}

const GL = [[0, 0.5688888888888889], [0.5384693101056831, 0.47862867049936647], [-0.5384693101056831, 0.47862867049936647], [0.906179845938664, 0.23692688505618908], [-0.906179845938664, 0.23692688505618908]];

/** Hücre üzerinde ∫f(t)dt için düğüm noktaları. Sabit ağırlıkta tek nokta, doğrusal
 * ağırlıkta 5 noktalı Gauss-Legendre (9. dereceye dek tam), ayrık zamanda her an. */
export function quadrature(S, cell, linear) {
  if (!linear) return [[cell.b === cell.e ? cell.b : S.discrete ? cell.b : (cell.b + cell.e) / 2, cell.m]];
  if (S.discrete) return Array.from({ length: cell.m }, (_, i) => [cell.b + i, 1]);
  const h = (cell.e - cell.b) / 2, c = (cell.e + cell.b) / 2;
  return GL.map(([x, w]) => [c + h * x, h * w]);
}
export const hasLinearWeights = (S) => S.links.some((l) => l.pieces.some((p) => p.w0 !== p.w1));
export const wAt = (S, p, t) => weightAt(p, t, S.discrete);
export { last };
