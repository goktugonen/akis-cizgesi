// Düğüm ağırlıkları, izdüşüm ağırlıkları ve yol ağaçları: tanımdan tek tek sayarak sınama.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core/index.js';
import * as R from './reference.js';

function rng(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const near = (a, b, m) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${m}: ${a} ≠ ${b}`);
const ids = [...'abcde'];
/** Ayrık, düğümleri ve bağlantıları ağırlıklı akış; w ve nw tanımın kendisidir. */
function random(seed, { bipartite = false, directed = false, end = 6, p = 0.5 } = {}) {
  const r = rng(seed), T = R.range(0, end), w = new Map(), nw = new Map(), pick = () => [0.5, 1, 2, 3][Math.floor(r() * 4)];
  const nodes = ids.map((id, i) => {
    const times = T.filter(() => r() < 0.8).map((t) => { const x = pick(); nw.set(`${t}|${id}`, x); return [t, t, x]; });
    return { id, times, ...(bipartite ? { side: i < 3 ? 'top' : 'bottom' } : {}) };
  });
  const links = [];
  for (const u of ids) for (const v of ids) {
    if (u === v || (!directed && u > v) || (bipartite && !(u < 'd' && v >= 'd'))) continue;
    const times = T.filter((t) => nw.has(`${t}|${u}`) && nw.has(`${t}|${v}`) && r() < p).map((t) => { const x = pick(); w.set(`${t}|${u}|${v}`, x); if (!directed) w.set(`${t}|${v}|${u}`, x); return [t, t, x]; });
    if (times.length) links.push({ u, v, times });
  }
  const spec = { T: [0, end], discrete: true, bipartite, directed, nodes, links };
  return { spec, S: C.createStream(spec), M: R.model(spec), T, w: (t, u, v) => w.get(`${t}|${u}|${v}`) ?? 0, nw: (t, v) => nw.get(`${t}|${v}`) ?? 0 };
}
const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const sum = (xs) => xs.reduce((s, x) => s + x, 0);

describe('düğüm ağırlıkları', () => {
  test('ortalama, en küçük, en büyük; anlık değer ve gidiş dönüş', () => {
    for (const s of seeds) {
      const { S, T, nw } = random(s), got = C.nodeWeightMetrics(S);
      assert.ok(S.nodeWeighted);
      assert.deepEqual(C.toSpec(C.createStream(C.toSpec(S))), C.toSpec(S));
      for (const v of ids) {
        const xs = T.map((t) => nw(t, v)).filter(Boolean), g = got.node.get(v);
        near(g.mean, sum(xs) / T.length, 'ω(v)'); near(g.meanPresent, xs.length ? sum(xs) / xs.length : 0, 'mevcutken');
        near(g.wMin, xs.length ? Math.min(...xs) : 0, 'min'); near(g.wMax, xs.length ? Math.max(...xs) : 0, 'max');
        for (const t of T) assert.equal(C.instant(S, t).nodeWeight.get(v), nw(t, v) || undefined);
        const G = C.inducedGraph(S).nodes.find((n) => n.id === v);
        if (xs.length) near(G.weight, sum(xs) / T.length, 'G(S)');
      }
      const all = T.flatMap((t) => ids.map((v) => nw(t, v)).filter(Boolean));
      near(got.wMean, sum(all) / all.length, '⟨ω⟩');
    }
  });
  test('eşik S_τ hem düğümleri hem bağlantıları süzer', () => {
    for (const s of seeds) for (const tau of [1, 2]) {
      const { S, T, w, nw } = random(s), X = C.thresholdStream(S, tau, { nodeTau: tau });
      for (const t of T) {
        const g = C.instant(X, t);
        assert.deepEqual([...g.nodes].sort(), ids.filter((v) => nw(t, v) >= tau));
        assert.deepEqual(g.links.map((l) => [l.u, l.v].sort().join()).sort(), R.pairs(ids).filter(([u, v]) => w(t, u, v) >= tau && nw(t, u) >= tau && nw(t, v) >= tau).map((p) => p.join()));
      }
    }
  });
  test('türetilmiş akışlarda korunur', () => {
    for (const s of seeds) {
      const { S, T, w, nw } = random(s), X = C.subStream(S, { nodes: ['a', 'b', 'c'], time: [1, 4] }), L = C.lineStream(S), D = C.deltaStream(S, 2, { weighted: true }), U = C.union(S, S);
      for (const t of [1, 2, 3, 4]) for (const v of ['a', 'b', 'c']) assert.equal(C.instant(X, t).nodeWeight.get(v), nw(t, v) || undefined);
      for (const t of T) for (const l of S.links) assert.equal(C.instant(L, t).nodeWeight.get(`${l.u}–${l.v}`), w(t, l.u, l.v) || undefined);
      for (const t of R.range(1, 5)) for (const v of ids) assert.equal(C.instant(D, t).nodeWeight.get(v) ?? 0, [t - 1, t, t + 1].filter((x) => nw(x, v)).length);
      for (const t of T) for (const v of ids) assert.equal(C.instant(U, t).nodeWeight.get(v) ?? 0, 2 * nw(t, v));
      assert.equal(C.quotientStream(S, { x: { a: [[0, 6]] }, y: { b: [[0, 6]] } }).nodeWeighted, false);
    }
  });
  test('sürekli zamanda doğrusal değişen ağırlık ve sabit weight alanı', () => {
    const S = C.createStream({ T: [0, 10], nodes: [{ id: 'a', times: [[0, 10, 0, 4]] }, { id: 'b', weight: 3 }], links: [{ u: 'a', v: 'b', times: [[2, 8]] }] });
    near(C.nodeWeightMetrics(S).node.get('a').mean, 2, 'ortalama'); near(C.nodeWeightMetrics(S).node.get('b').mean, 3, 'sabit');
    const X = C.toSpec(C.thresholdStream(S, null, { nodeTau: 2 }));
    assert.deepEqual(X.nodes[0].times, [[5, 10]]); assert.deepEqual(X.links[0].times, [[5, 8]]);
  });
});

describe('ağırlıklı ölçüler', () => {
  test('komşuluğun ağırlıklı yoğunluğu, ilinti ve anlık eğriler', () => {
    for (const s of seeds) {
      const { S, T, w, nw } = random(s), all = [...T].flatMap((t) => R.pairs(ids).map(([u, v]) => w(t, u, v))), max = Math.max(...all), node = C.weightedNode(S), m = C.weightedMetrics(S);
      for (const v of ids) {
        let a = 0, b = 0;
        for (const t of T) for (const [x, y] of R.pairs(ids.filter((u) => w(t, v, u)))) { a += w(t, x, y); b++; }
        near(node.get(v).ccDensity, b ? a / (max * b) : 0, 'δ_ω(N(v))');
      }
      const d = ids.map((v) => sum(T.map((t) => ids.filter((u) => w(t, u, v)).length))), str = ids.map((v) => sum(T.map((t) => sum(ids.map((u) => w(t, u, v))))));
      const md = sum(d) / 5, ms = sum(str) / 5, cov = sum(d.map((x, i) => (x - md) * (str[i] - ms))), vd = sum(d.map((x) => (x - md) ** 2)), vs = sum(str.map((x) => (x - ms) ** 2));
      if (vd * vs > 1e-9) near(m.degreeStrength, cov / Math.sqrt(vd * vs), 'r(d,s)');
      const series = C.weightedSeries(S);
      for (const t of T) {
        const c = series.find((x) => x.b <= t && t < x.e), P = ids.filter((v) => nw(t, v));
        if (!P.length) { assert.equal(c, undefined); continue; }
        near(c.strength, sum(P.flatMap((v) => ids.map((u) => w(t, u, v)))) / P.length, 's(t)'); near(c.nodeWeight, sum(P.map((v) => nw(t, v))) / P.length, 'ω düğüm');
        const ls = R.pairs(ids).map(([u, v]) => w(t, u, v)).filter(Boolean); near(c.weight, ls.length ? sum(ls) / ls.length : 0, 'ω bağlantı');
        let a = 0, b = 0;
        for (const v of ids) for (const [x, y] of R.pairs(ids.filter((u) => w(t, v, u)))) { b += w(t, v, x) * w(t, v, y); a += w(t, v, x) * w(t, v, y) * w(t, x, y); }
        near(c.tr, b ? a / b : 0, 'tr(t)');
      }
    }
  });
  test('eşik eğrisi her τ için S_τ ölçüsüdür', () => {
    const { S } = random(3);
    for (const x of C.thresholdCurve(S)) { const m = C.metrics(C.thresholdStream(S, x.tau)); near(x.density, m.density, 'δ'); near(x.m, m.m, 'm'); }
  });
});

describe('izdüşüm ağırlıkları', () => {
  const by = {
    count: ({ X }) => X.length, jaccard: ({ X, A, B }) => X.length / new Set([...A, ...B]).size, dice: ({ X, A, B }) => (2 * X.length) / (A.length + B.length),
    cosine: ({ X, A, B }) => X.length / Math.sqrt(A.length * B.length), overlap: ({ X, A, B }) => X.length / Math.min(A.length, B.length),
    newman: ({ X, k }) => sum(X.map((x) => 1 / (k(x) - 1))), resource: ({ X, k }) => sum(X.map((x) => 1 / k(x))), adamic: ({ X, k }) => sum(X.map((x) => 1 / Math.log(k(x)))),
    mean: ({ X, p, q }) => sum(X.map((x) => (p(x) + q(x)) / 2)), product: ({ X, p, q }) => sum(X.map((x) => p(x) * q(x))), min: ({ X, p, q }) => sum(X.map((x) => Math.min(p(x), q(x)))), max: ({ X, p, q }) => sum(X.map((x) => Math.max(p(x), q(x)))),
    weightedCosine: ({ X, A, B, p, q }) => sum(X.map((x) => p(x) * q(x))) / Math.sqrt(sum(A.map((x) => p(x) ** 2)) * sum(B.map((x) => q(x) ** 2))),
  };
  test('bütün seçenekler tanımla aynı', () => {
    assert.deepEqual(C.PROJECTION_WEIGHTS.filter((k) => !['none', 'global'].includes(k)).sort(), Object.keys(by).sort());
    for (const s of seeds) for (const side of ['top', 'bottom']) {
      const { S, M, T, w } = random(s, { bipartite: true, p: 0.7 }), V = ids.filter((v) => (v < 'd') === (side === 'top')), O = ids.filter((v) => !V.includes(v));
      const G = C.projection(S, side, { weighted: 'global' });
      for (const l of G.links) for (const x of l.pieces) near(x.w0, R.jaccard(M, l.u, l.v), 'genel Jaccard');
      for (const [kind, f] of Object.entries(by)) {
        const P = C.projection(S, side, { weighted: kind });
        for (const t of T) {
          const got = new Map(C.instant(P, t).links.map((l) => [[l.u, l.v].sort().join(), l.weight])), N = (v) => O.filter((x) => w(t, v, x));
          for (const [u, v] of R.pairs(V)) {
            const A = N(u), B = N(v), X = A.filter((x) => B.includes(x));
            assert.equal(got.has(`${u},${v}`), X.length > 0, `${kind} ${t} ${u}${v}`);
            if (X.length) near(got.get(`${u},${v}`), f({ A, B, X, k: (x) => V.filter((y) => w(t, y, x)).length, p: (x) => w(t, u, x), q: (x) => w(t, v, x) }), kind);
          }
        }
        if (P.links.length) assert.ok(C.weightedMetrics(P).wMax > 0);
      }
    }
  });
  test('sürekli zamanda uçta değen bağlantılar ve doğrusal ağırlık', () => {
    const mk = (a, b) => C.createStream({ T: [0, 10], bipartite: true, nodes: [{ id: 'A', side: 'top' }, { id: 'B', side: 'top' }, { id: 'x', side: 'bottom' }], links: [{ u: 'A', v: 'x', times: [a] }, { u: 'B', v: 'x', times: [b] }] });
    const P = C.toSpec(C.projection(mk([0, 4], [4, 8]), 'top', { weighted: 'newman' }));
    assert.deepEqual(P.links[0].times, [[4, 4, 1]]);
    const L = mk([0, 10, 0, 10], [0, 10, 2]);
    assert.deepEqual(C.toSpec(C.projection(L, 'top', { weighted: 'mean' })).links[0].times, [[0, 10, 1, 6]]);
    assert.throws(() => C.projection(L, 'top', { weighted: 'product' }), /doğrusal/);
    assert.throws(() => C.projection(L, 'top', { weighted: 'yok' }), /Bilinmeyen/);
  });
});

describe('yol ağaçları', () => {
  const kinds = { foremost: (p) => p.arrival, shortest: (p) => p.length, fastest: R.duration };
  const uniquePaths = (M, r) => R.W(M).every(([t, v]) => t >= r[0] && R.paths(M, r, [t, v]).length === 1);
  for (const directed of [false, true]) test(`ayrık zaman, ${directed ? 'yönlü' : 'yönsüz'}: tek yol ve en iyi yol`, () => {
    let grown = 0, skipped = 0;
    for (const s of seeds.slice(0, 24)) {
      const { S, M } = random(s, { directed, end: 5, p: directed ? 0.22 : 0.35 });
      for (const u of ids) {
        const a = [...M.Tv.get(u)][0];
        if (a === undefined) continue;
        for (const [kind, cost] of Object.entries(kinds)) {
          const { stream, reached, covered } = C.pathTree(S, [a, u], kind), X = R.model(C.toSpec(stream)), where = `${s} ${kind} (${a},${u})`;
          assert.ok(C.isTree(stream, [a, u]), `${where}: ağaç değil`);
          for (const [t, v] of R.W(X)) {
            const ps = R.paths(X, [a, u], [t, v]);
            assert.equal(ps.length, 1, `${where}: (${t},${v}) yol sayısı`);
            assert.equal(cost(ps[0]), Math.min(...R.paths(M, [a, u], [t, v]).map(cost)), `${where}: (${t},${v}) en iyi değil`);
          }
          assert.equal(reached, new Set([...R.reachable(M, [a, u])].map((x) => x.split('|')[1])).size);
          if (kind === 'foremost') assert.equal(covered, reached);
          grown += covered; skipped += reached - covered;
        }
      }
    }
    assert.ok(grown > 500 && skipped < grown * 0.05, `kapsam zayıf: ${grown}, dışarıda ${skipped}`);
  });
  test('isTree kaba kuvvetle aynı', () => {
    let yes = 0;
    for (const s of seeds) for (const directed of [false, true]) for (const p of [0.08, 0.2]) {
      const { S, M } = random(s + 500, { directed, end: 3, p });
      const r = R.W(M)[0], got = C.isTree(S, r);
      assert.equal(got, uniquePaths(M, r), `${s} ${directed} ${p}`); yes += got;
    }
    const F = C.createStream({ T: [0, 3], discrete: true, nodes: [{ id: 'a' }, { id: 'b', times: [[1, 3]] }], links: [{ u: 'a', v: 'b', times: [[1, 1]] }] });
    assert.ok(C.isTree(F, [0, 'a'])); assert.ok(!C.isTree(C.createStream({ ...C.toSpec(F), links: [{ u: 'a', v: 'b', times: [[1, 2]] }] }), [0, 'a']));
  });
  test('sürekli zaman: ağaç, en iyi yol ve en kısa ağacın kapsamı', () => {
    let out = 0, all = 0;
    for (const s of seeds) {
      const r = rng(s + 900), V = [...'abcdefgh'], links = [];
      for (const [u, v] of R.pairs(V)) if (r() < 0.45) links.push({ u, v, times: Array.from({ length: 1 + Math.floor(r() * 2) }, () => { const b = r() * 9; return [b, r() < 0.3 ? b : Math.min(10, b + r() * 3)]; }) });
      const S = C.createStream({ T: [0, 10], nodes: V, links }), root = [0, 'a'];
      for (const [kind, f, cost] of [['shortest', C.shortestPath, 'length'], ['fastest', C.fastestPath, 'duration'], ['foremost', C.foremostPath, 'arrival']]) {
        const { stream, reached, covered } = C.pathTree(S, root, kind);
        assert.ok(C.isTree(stream, root), `${s} ${kind}`);
        if (kind === 'shortest') assert.equal(covered, reached, `${s} kapsam`);
        if (kind === 'fastest') { all += reached; out += reached - covered; }
        for (const n of C.toSpec(stream).nodes) for (const [b, e] of n.times || [[0, 10]]) for (const t of [b, (b + e) / 2, e]) near(f(stream, root, [t, n.id])[cost], f(S, root, [t, n.id])[cost], `${s} ${kind} (${t},${n.id})`);
      }
    }
    assert.ok(out < all * 0.1, `en hızlı ağaç dışında kalan: ${out}/${all}`);
  });
});
