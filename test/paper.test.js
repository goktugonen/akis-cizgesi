// Makalelerdeki sayısal örnekler. [1] Latapy, Viard, Magnien 2018; [2] Latapy, Magnien, Viard 2021.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core/index.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
export const fig1S = () => C.createStream({
  T: [0, 10],
  nodes: [{ id: 'a', times: [[0, 10]] }, { id: 'b', times: [[0, 4], [5, 10]] }, { id: 'c', times: [[4, 9]] }, { id: 'd', times: [[1, 3]] }],
  links: [{ u: 'a', v: 'b', times: [[1, 3], [7, 8]] }, { u: 'a', v: 'c', times: [[4.5, 7.5]] }, { u: 'b', v: 'c', times: [[6, 9]] }, { u: 'b', v: 'd', times: [[2, 3]] }],
});
export const fig1L = () => C.createStream({
  T: [0, 10], nodes: ['a', 'b', 'c', 'd'],
  links: [{ u: 'a', v: 'b', times: [[0, 4], [6, 9]] }, { u: 'a', v: 'c', times: [[2, 5]] }, { u: 'b', v: 'c', times: [[1, 8]] }, { u: 'b', v: 'd', times: [[7, 10]] }, { u: 'c', v: 'd', times: [[6, 9]] }],
});
const ls = (T, nodes, links) => C.createStream({ T, nodes: [...nodes], links: links.map(([e, ...times]) => ({ u: e[0], v: e[1], times })) });

test('[1] §3-5: boyut, süre, kapsama, tekdüzelik, yoğunluk', () => {
  const S = C.metrics(fig1S()), L = C.metrics(fig1L());
  near(S.cov, 0.65); near(S.n, 2.6); near(S.m, 1); near(S.k, 6.5); near(S.l, 10 / 6);
  near(S.uniformity, 22 / 56); // makale 22/55 yazar; |T_b ∪ T_d| = 9'dur, 8 değil
  near(S.compactness, 0.65); near(S.density, 10 / 22);
  near(L.n, 4); near(L.m, 2.3); near(L.k, 10); near(L.l, 23 / 6); near(L.density, 23 / 60);
  assert.equal(L.isLinkStream, true); assert.equal(S.isLinkStream, false);
  near(L.density, (2 * L.m) / (L.n * (L.n - 1)));
  near(C.pairMetrics(fig1S(), 'a', 'b').density, 1 / 3); near(C.pairMetrics(fig1S(), 'b', 'd').density, 0.5);
  near(C.nodeMetrics(fig1S()).get('d').density, 0.25); near(C.instant(fig1S(), 2).density, 2 / 3);
  assert.deepEqual(C.instant(fig1S(), 2).nodes, ['a', 'b', 'd']);
});

test('[1] §7: en büyük kompakt klikler (Fig. 4) ve kompakt olmayan klik', () => {
  const got = C.maximalCliques(fig1L()).map((c) => `${c.b}-${c.e}:${c.nodes.join('')}`).sort();
  assert.deepEqual(got, ['0-4:ab', '6-9:ab', '2-5:ac', '1-8:bc', '7-10:bd', '6-9:cd', '2-4:abc', '7-8:bcd'].sort());
  assert.ok(C.isClique(fig1L(), { a: [[0, 4]], b: [[0, 4]], c: [[6, 9]], d: [[5, 9]] }));
});

test('[1] §8-9: komşuluk, derece, kümelenme (Fig. 5-8)', () => {
  near(C.nodeMetrics(fig1S()).get('a').degree, 0.6); near(C.nodeMetrics(fig1L()).get('c').degree, 1.3);
  near(C.nodeMetrics(fig1L()).get('c').cc, 3 / 5);
  // Fig. 7: d(V) = 0.7, d(T) = 50/75
  const F7 = C.createStream({ T: [0, 10], nodes: ['a', 'b', { id: 'c', times: [[0, 5]] }], links: [{ u: 'a', v: 'b', times: [[5, 10]] }, { u: 'b', v: 'c', times: [[0, 5]] }] });
  near(C.metrics(F7).dV, 0.7); near(C.metrics(F7).dT, 50 / 75);
});

test('[1] §9: geçişlilik oranı, tanımdan elle sayım', () => {
  // Fig. 8 L: üçgenler [2,4]abc ∪ [7,8]bcd ve ab,bd,cd; çatallar tek tek sayıldı.
  const S = fig1L(), s = C.timeSeries(S); let a = 0, b = 0;
  for (const c of s) { const I = C.instant(S, (c.b + c.e) / 2); for (const v of I.nodes) { const w = (I.degree.get(v) * (I.degree.get(v) - 1)) / 2; b += w * (c.e - c.b); a += I.ccv.get(v) * w * (c.e - c.b); } }
  near(C.metrics(S).tr, a / b);
});

test('[1] §10: kümenin iç ve dış derecesi (Fig. 9)', () => {
  const S = C.createStream({ T: [0, 10], nodes: ['a', 'b', 'c'], links: [{ u: 'a', v: 'b', times: [[0, 2], [7, 10]] }, { u: 'b', v: 'c', times: [[2, 5]] }] });
  const r = C.clusterDegrees(S, { b: [[1, 3], [6, 10]], a: [[7, 9]] });
  near(r.internal, 0.4); near(r.external, 0.3);
  assert.deepEqual(r.neighborhood.a, [[1, 2], [7, 10]]);
});

test('[1] §14: yollar (Fig. 13)', () => {
  const S = fig1S(), A = [1, 'd'], Z = [9, 'c'];
  assert.equal(C.shortestPath(S, A, Z).length, 3);
  near(C.fastestPath(S, A, Z).duration, 1.5);
  near(C.foremostPath(S, A, [5, 'a']).timeToReach, 1); near(C.foremostPath(S, A, [3, 'b']).timeToReach, 1);
  near(C.foremostPath(S, A, [10, 'b']).timeToReach, 5); near(C.foremostPath(S, A, [5, 'c']).timeToReach, 3.5);
  assert.deepEqual(C.fastestShortestPath(S, A, Z).hops, [{ t: 3, u: 'd', v: 'b' }, { t: 3, u: 'b', v: 'a' }, { t: 4.5, u: 'a', v: 'c' }]);
  const p = C.fastestShortestPath(S, [7.6, 'a'], Z); assert.equal(p.length, 2); near(p.duration, 0);
  const q = C.fastestShortestPath(S, [0, 'b'], [6, 'b']); assert.equal(q.length, 3); near(q.duration, 3);
  assert.equal(C.foremostPath(S, [4, 'c'], [3, 'd']), null);
  const R = C.pathSummary(S);
  assert.equal(R.distance.get('d').get('c'), 3); near(R.latency.get('d').get('c'), 1.5);
  assert.equal(R.distance.get('c').get('d'), Infinity);
});

test('[1] §15: bağlı bileşenler (Fig. 14-16)', () => {
  const L = C.createStream({ T: [0, 10], nodes: [...'abcde'], links: [{ u: 'a', v: 'b', times: [[0, 10]] }, { u: 'b', v: 'c', times: [[0, 10]] }, { u: 'd', v: 'e', times: [[0, 10]] }, { u: 'c', v: 'd', times: [[5, 10]] }] });
  assert.deepEqual(C.strongComponents(L).map((c) => [c.nodes.join(''), c.b, c.e, c.openRight]), [['abc', 0, 5, true], ['de', 0, 5, true], ['abcde', 5, 10, false]]);
  assert.deepEqual(C.maximalStrongClusters(L).map((c) => `${c.nodes.join('')}${c.b}-${c.e}`).sort(), ['abc0-10', 'abcde5-10', 'de0-10']);
  // Fig. 16 sağ, makaledeki listeyle birebir
  const S = C.createStream({ T: [0, 10], nodes: [{ id: 'a', times: [[0, 10]] }, { id: 'b', times: [[0, 4], [5, 10]] }, { id: 'c', times: [[4, 9]] }, { id: 'd', times: [[1, 3]] }],
    links: [{ u: 'a', v: 'b', times: [[1, 3], [7, 8]] }, { u: 'a', v: 'c', times: [[4.5, 7.5]] }, { u: 'b', v: 'c', times: [[6, 9]] }, { u: 'b', v: 'd', times: [[2, 3]] }] });
  const f = (c) => `${c.openLeft ? ']' : '['}${c.b},${c.e}${c.openRight ? '[' : ']'}${c.nodes.join('')}`;
  assert.deepEqual(C.strongComponents(S).map(f).sort(), ['[0,1[a', '[0,1[b', '[1,2[ab', '[1,2[d', '[2,3]abd', ']3,4]b', ']3,4.5[a', '[4,4.5[c', '[4.5,6[ac', '[5,6[b', '[6,8]abc', ']8,10]a', ']8,9]bc', ']9,10]b'].sort());
  assert.equal(C.isStronglyConnected(S), false);
  assert.equal(C.weakComponents(S).length, 1);
});

test('[1] §16: çağlayan (Fig. 17 sol)', () => {
  const t = C.toSpec(C.cascade(fig1S(), [0, 'b']));
  const got = t.links.flatMap((l) => l.times.map((x) => `${[l.u, l.v].sort().join('')}@${x[0]}`)).sort();
  assert.deepEqual(got, ['ab@1', 'ac@4.5', 'bc@6', 'bd@2']);
});

test('[1] §17: arasındalık (Fig. 18-19)', () => {
  const L1 = ls([0, 4], 'uvw', [['uv', [1, 2]], ['vw', [2, 3]]]);
  near(C.betweennessAt(L1, 2, 'v'), 8); near(C.betweennessAt(L1, 1.5, 'v'), 0);
  const L2 = ls([0, 10], 'uvw', [['uv', [1, 2], [5, 6]], ['vw', [3, 4], [8, 9]]]);
  near(C.betweennessAt(L2, 2.5, 'v'), 14); near(C.betweennessAt(L2, 7, 'v'), 8); near(C.betweennessAt(L2, 4.5, 'v'), 20); near(C.betweennessAt(L2, 5.5, 'v'), 0);
  const L3 = ls([0, 5], 'uvw', [['uv', [1, 3]], ['vw', [2, 4]]]);
  near(C.betweennessAt(L3, 2.5, 'v'), 0);
  near(C.betweenness(L3, { v: [[2, 3]] }), 17 + 2 * (2 * Math.log(2) + 10));
});

test('[1] §17: L4 ve L5 yol payları, yalnız u→w (yönlü akışla ayrılır)', () => {
  // Kaynağı u, hedefi w olan payı ayırmak için u ve w'nin katkısı iki akış farkından bulunur.
  const share = (links, T, X) => {
    const full = (nodes) => C.createStream({ T, directed: true, nodes, links: links.map(([e, ...times]) => ({ u: e[0], v: e[1], times })) });
    const S = full([...'uxvyw']), noU = C.subStream(S, { nodes: [...'xvyw'] }), noW = C.subStream(S, { nodes: [...'uxvy'] }), no = C.subStream(S, { nodes: [...'xvy'] });
    return C.betweenness(S, X) - C.betweenness(noU, X) - C.betweenness(noW, X) + C.betweenness(no, X);
  };
  // L4: (i,j) ∈ [0,1]×[6,8] alanı 2, pay 2.25/3.5
  near(share([['ux', [0, 1]], ['xv', [2, 4]], ['vy', [3, 5]], ['yw', [6, 7]]], [0, 8], { v: [[3.5, 3.5]] }), 2 * (2.25 / 3.5));
  const L5 = (a, b, c, d, e, f, g, h) => share([['ux', [1, 2], [9, 10]], ['xv', [a, b], [e, f]], ['vy', [c, d], [g, h]], ['yw', [7, 8], [15, 16]]], [0, 17], { v: [[(b + c) / 2, (b + c) / 2]] });
  near(L5(3, 4, 5, 6.5, 11, 13, 13.5, 14), 16 + 4 * (1.5 / (1.5 + 1)));
  near(L5(3, 3, 5, 6, 11, 13, 13.5, 14), 16);
  near(L5(3, 3, 5, 6, 11, 11, 13, 14.5), 16 + 4 * (1 / 2.5));
  near(L5(3, 3, 5, 5, 11, 11, 13, 13), 16 + 4 * 0.5);
});

test('[1] §17: çizge eşdeğeri akışta B(v) = |T|²/2 · çizge arasındalığı', () => {
  const S = ls([0, 6], 'abcd', [['ab', [0, 6]], ['bc', [0, 6]], ['cd', [0, 6]], ['ad', [0, 6]]]);
  // 4'lü çevrim: a→c ve c→a'nın yarısı b'den; ayrıca uçta b olan 6 sıralı çift.
  near(C.betweennessNode(S, 'b'), (36 / 2) * (1 + 6));
  near(C.betweennessNode(S, 'b', { excludeEndpoints: true }), 36 / 2);
});

test('sürekli arasındalık, sıklaşan ayrık akışın sınırıdır', () => {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 8; k++) {
    const links = ['ab', 'bc', 'cd', 'ad', 'bd'].map((e) => { const x = Math.floor(r() * 6), y = x + 1 + Math.floor(r() * 3); return [e, [x, Math.min(8, y)]]; });
    const S = ls([0, 8], 'abcd', links), exact = C.betweennessNode(S, 'b');
    const at = (K) => C.betweennessNode(C.createStream({ T: [0, 8 * K], discrete: true, nodes: [...'abcd'], links: links.map(([e, [x, y]]) => ({ u: e[0], v: e[1], times: [[x * K, y * K]] })) }), 'b') / (K * K);
    const a = at(12), b = at(24), rich = 2 * b - a; // 1/K hatasını gider
    assert.ok(Math.abs(exact - rich) < 0.02 * Math.max(1, exact), `${k}: ${exact} ve ${rich}`);
  }
});

test('[1] §19: Δ çözümlemesi', () => {
  const S = C.createStream({ T: [0, 10], nodes: ['a', 'b'], links: [{ u: 'a', v: 'b', times: [[3, 3], [6, 7]] }] });
  const D = C.deltaStream(S, 2, { weighted: true });
  near(C.metrics(D).sizeT, 8); near(C.metrics(D).sizeE, 5);
  near(C.weightedMetrics(D).wMax, 1);
  near(C.weightedNode(D).get('a').strength, 2 / 8); // ∫ trapez = Δ·|T_uv|
});

test('[2] §3: iki parçalı akış ve izdüşümü (Fig. 4)', () => {
  const S = C.createStream({ T: [0, 10], bipartite: true, nodes: [...'uv'].map((id) => ({ id, side: 'top' })).concat([...'abc'].map((id) => ({ id, side: 'bottom' }))),
    links: [{ u: 'u', v: 'a', times: [[0, 2], [3, 9]] }, { u: 'u', v: 'b', times: [[4, 5], [8, 10]] }, { u: 'u', v: 'c', times: [[1, 5]] }, { u: 'v', v: 'b', times: [[2, 7]] }, { u: 'v', v: 'c', times: [[0, 8]] }] });
  const P = C.projection(S, 'bottom');
  assert.deepEqual(C.toSpec(P).links.find((l) => l.u === 'a' && l.v === 'c').times, [[1, 2], [3, 5]]);
  assert.deepEqual(C.toSpec(P).links.find((l) => l.u === 'b' && l.v === 'c').times, [[2, 7]]);
  near(C.bipartiteMetrics(S).density, (8 + 3 + 4 + 5 + 8) / 60);
});

test('[2] §4: yönlü akış (Fig. 5)', () => {
  const S = C.createStream({ T: [0, 10], directed: true, nodes: [{ id: 'a' }, { id: 'b', times: [[0, 4], [5, 10]] }, { id: 'c', times: [[4, 9]] }, { id: 'd', times: [[1, 3]] }],
    links: [{ u: 'a', v: 'b', times: [[1, 3]] }, { u: 'b', v: 'a', times: [[2.5, 3.5]] }, { u: 'c', v: 'a', times: [[4.5, 7.5]] }, { u: 'b', v: 'c', times: [[6, 9]] }, { u: 'd', v: 'b', times: [[2, 3]] }] });
  const N = C.directedNode(S), M = C.directedMetrics(S);
  near(N.get('a').dOut, 0.2); near(N.get('a').dIn, 0.4);
  near(M.symmetric, (2 * 0.5) / 10); near(M.density, 10 / (26 + 44));
});

test('girdi denetimi', () => {
  assert.throws(() => C.createStream({ T: [0, 1], nodes: ['a'], links: [{ u: 'a', v: 'a' }] }), /döngü/);
  assert.throws(() => C.createStream({ T: [0, 5], discrete: true, nodes: [{ id: 'a', times: [[0.5, 2]] }] }), /tam sayı/);
  assert.equal(C.createStream({ T: [0, 9], nodes: [{ id: 'a', times: [[0, 3]] }, 'b'], links: [{ u: 'a', v: 'b', times: [[1, 7]] }] }).clipped, 1);
});

test('[2] §3: iki parçalı klikler, ağırlıklı ve Jaccard izdüşümü tanımdan', () => {
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 15; k++) {
    const top = ['A', 'B', 'C'], bot = ['x', 'y', 'z'], links = [];
    for (const u of top) for (const v of bot) if (r() < 0.8) { const b = Math.floor(r() * 5); links.push({ u, v, times: [[b, Math.min(6, b + Math.floor(r() * 4))]] }); }
    const nodes = [...top.map((id) => ({ id, side: 'top', times: id === 'B' ? [[1, 5]] : undefined })), ...bot.map((id) => ({ id, side: 'bottom' }))];
    const S = C.createStream({ T: [0, 6], discrete: true, bipartite: true, nodes, links });
    // Kaba kuvvet: bütün X × [b,e]
    const all = [...top, ...bot], ok = [];
    const G = Array.from({ length: 7 }, (_, t) => C.instant(S, t)), has = (t, u, v) => G[t].links.some((l) => l.u === u && l.v === v);
    for (let m = 1; m < 64; m++) { const X = all.filter((_, i) => m >> i & 1), P = X.filter((x) => top.includes(x)), Q = X.filter((x) => bot.includes(x)); if (!P.length || !Q.length) continue; for (let b = 0; b < 7; b++) for (let e = b; e < 7; e++) { let good = true; for (let t = b; t <= e; t++) if (!X.every((x) => G[t].nodes.includes(x)) || !P.every((u) => Q.every((v) => has(t, u, v)))) good = false; if (good) ok.push({ X, b, e }); } }
    const max = ok.filter((c) => !ok.some((d) => d !== c && d.b <= c.b && d.e >= c.e && c.X.every((x) => d.X.includes(x)))).map((c) => `${c.X.join('')}${c.b}-${c.e}`).sort();
    const got = C.maximalCliques(S);
    assert.deepEqual(got.map((c) => `${c.nodes.join('')}${c.b}-${c.e}`).sort(), max);
    for (const c of got) assert.ok(C.isClique(S, Object.fromEntries(c.nodes.map((v) => [v, [[c.b, c.e]]]))));
    const J = C.projection(S, 'top', { weighted: 'jaccard' }), W = C.projection(S, 'top', { weighted: true });
    for (let t = 0; t < 7; t++) for (const [P, f] of [[J, (a, b, i) => i / (a + b - i)], [W, (a, b, i) => i]]) for (const l of C.instant(P, t).links) {
      const N = (u) => bot.filter((v) => has(t, u, v)), a = N(l.u), b = N(l.v);
      near(l.weight, f(a.length, b.length, a.filter((x) => b.includes(x)).length));
    }
    for (const p of C.jaccardPairs(S, 'top')) near(p.jaccard, C.jaccard(S, p.u, p.v));
  }
});

test('README ve ilk-ornek.csv içindeki elle hesap', () => {
  const S = C.createStream({ T: [0, 10], nodes: ['Ada', 'Baran', 'Cem'], links: [{ u: 'Ada', v: 'Baran', times: [[0, 6]] }, { u: 'Baran', v: 'Cem', times: [[4, 8]] }, { u: 'Ada', v: 'Cem', times: [[5, 7]] }] });
  const m = C.metrics(S), d = C.nodeMetrics(S);
  near(m.m, 1.2); near(m.density, 0.4); near(d.get('Ada').degree, 0.8); near(d.get('Baran').degree, 1); near(d.get('Cem').degree, 0.6);
  const c = C.maximalCliques(S).find((x) => x.nodes.length === 3); assert.deepEqual([c.b, c.e], [5, 6]);
  assert.equal(C.foremostPath(S, [0, 'Ada'], [10, 'Cem']).arrival, 4); assert.equal(C.shortestPath(S, [0, 'Ada'], [10, 'Cem']).length, 1);
});
