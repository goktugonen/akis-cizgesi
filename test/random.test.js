// Çekirdeği (src/core/index.js) bağımsız başvuru hesabıyla karşılaştırır.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as R from './reference.js';

const coreUrl = new URL('../src/core/index.js', import.meta.url);
const C = existsSync(coreUrl) ? await import(coreUrl.href) : null;
const skip = C ? false : 'src/core/index.js henüz yok';

/* ------------------------------------------------------------- yardımcılar */

function near(actual, expected, where) {
  if (typeof expected === 'number') {
    assert.equal(typeof actual, 'number', `${where}: sayı bekleniyordu (${expected}), gelen ${actual}`);
    const ok = actual === expected || Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
    assert.ok(ok, `${where}: çekirdek ${actual}, başvuru ${expected}`);
  } else {
    assert.equal(actual, expected, `${where}: çekirdek ${actual}, başvuru ${expected}`);
  }
}

// başvurudaki her alan için karşılaştır (iç içe nesne ve Map dahil)
function same(actual, expected, where) {
  if (expected instanceof Map) {
    for (const [k, v] of expected) same(actual.get(k), v, `${where}[${k}]`);
  } else if (expected && typeof expected === 'object') {
    assert.ok(actual, `${where}: değer yok`);
    for (const [k, v] of Object.entries(expected)) same(actual[k], v, `${where}.${k}`);
  } else {
    near(actual, expected, where);
  }
}

const sameSet = (actual, expected, where) => assert.deepEqual([...actual].sort(), [...expected].sort(), where);

// küme {a:[[b,e]]} → "t|v" noktaları
const points = (cluster) => Object.entries(cluster)
  .flatMap(([v, ivs]) => ivs.flatMap(([b, e]) => R.range(b, e).map((t) => `${t}|${v}`)));

const canon = (id) => String(id).split('–').sort().join('–');
const linkName = (l, directed) => {
  const [u, v] = Array.isArray(l) ? l : [l.u, l.v];
  const ends = [canon(u), canon(v)];
  return (directed ? ends : ends.sort()).join('>');
};

// çekirdeğin ürettiği akış, başvuru akışı M ile aynı mı?
function sameStream(S, M, where) {
  const got = C.metrics(S);
  near(got.sizeW, R.sizeW(M), `${where}: sizeW`);
  near(got.sizeE, R.sizeE(M), `${where}: sizeE`);
  for (const t of M.T) {
    const g = C.instant(S, t);
    sameSet([...g.nodes].map((x) => canon(x.id ?? x)), R.Vt(M, t).map(canon), `${where}: V_${t}`);
    sameSet([...g.links].map((l) => linkName(l, M.directed)),
      R.Et(M, t).map((l) => linkName(l, M.directed)), `${where}: E_${t}`);
  }
}

/* ------------------------------------------------------------- üreteç */

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
const pick = (r, xs) => xs[int(r, 0, xs.length - 1)];

function randomSpec(seed, kind, { T: fixedT, ids: fixedIds } = {}) {
  const r = rng(seed);
  const T = fixedT ?? [0, int(r, 4, 6)];
  const ids = fixedIds ?? ['a', 'b', 'c', 'd', 'e'].slice(0, int(r, 4, 5));
  const linkStream = seed % 7 === 0;
  const graphEq = seed % 14 === 0;
  const presence = new Map(ids.map((v) => {
    let ts = R.range(...T).filter(() => linkStream || r() < 0.75);
    if (!ts.length) ts = [int(r, ...T)];
    return [v, new Set(ts)];
  }));
  const nodes = ids.map((id, i) => ({
    id,
    times: R.intervals(presence.get(id)),
    ...(kind === 'bipartite' ? { side: i < 2 ? 'top' : 'bottom' } : {}),
  }));
  const p = pick(r, [0.3, 0.45, 0.65]) + (kind === 'bipartite' ? 0.15 : 0);
  const links = [];
  for (const [i, u] of ids.entries()) {
    for (const [j, v] of ids.entries()) {
      if (kind === 'directed' ? false : j <= i) continue;
      if (kind === 'bipartite' && !(nodes[i].side === 'top' && nodes[j].side === 'bottom')) continue;
      if (kind === 'directed' && u === v && r() < 0.6) continue;
      const q = kind === 'directed' ? p * 0.8 : p;
      const ts = R.range(...T).filter((t) => presence.get(u).has(t) && presence.get(v).has(t))
        .filter(() => graphEq || r() < q);
      if (!ts.length) continue;
      let times = R.intervals(ts);
      if (kind === 'weighted' || kind === 'directed') {
        times = ts.map((t) => [t, t, pick(r, [0.25, 0.5, 1, 2, 3])]);
        // üst üste binen aralıkların ağırlıkları toplanır
        if (r() < 0.25) times.push([ts[0], ts[0], 0.5]);
      }
      links.push({ u, v, times });
    }
  }
  return {
    T,
    discrete: true,
    directed: kind === 'directed',
    bipartite: kind === 'bipartite',
    nodes,
    links,
  };
}

const make = (seed, kind, opts) => {
  const spec = randomSpec(seed, kind, opts);
  return { seed, spec, M: R.model(spec), r: rng(seed * 7919 + 1) };
};

function randomCluster(r, M, p = 0.6) {
  const out = {};
  for (const v of M.V) {
    const ts = [...M.Tv.get(v)].filter(() => r() < p);
    if (ts.length) out[v] = R.intervals(ts);
  }
  return out;
}

const seeds = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const UNDIRECTED = seeds(1, 40);
const WEIGHTED = seeds(1001, 25);
const BIPARTITE = seeds(2001, 25);
const DIRECTED = seeds(3001, 25);

// her tohum için f; ilk uyuşmazlıkta tohum ve akış tanımı yazılır
function each(name, list, kind, f) {
  test(name, { skip }, () => {
    for (const seed of list) {
      const x = make(seed, kind);
      try {
        f({ ...x, S: C.createStream(x.spec) });
      } catch (err) {
        err.message = `[tohum ${seed}] ${err.message}\nakış: ${JSON.stringify(x.spec)}`;
        throw err;
      }
    }
  });
}

/* ------------------------------------------------- Fig. 20 (çekirdeksiz) */

const FIG20 = {
  T: [0, 13],
  discrete: true,
  nodes: [
    { id: 'a', times: [[0, 13]] },
    { id: 'b', times: [[1, 5], [7, 13]] },
    { id: 'c', times: [[5, 12]] },
    { id: 'd', times: [[1, 3]] },
  ],
  links: [
    { u: 'a', v: 'b', times: [[1, 4], [9, 10]] },
    { u: 'a', v: 'c', times: [[6, 9]] },
    { u: 'b', v: 'c', times: [[8, 12]] },
    { u: 'b', v: 'd', times: [[2, 3]] },
  ],
};

describe('başvuru hesabı, [1] Fig. 20', () => {
  const M = R.model(FIG20);

  test('boyutlar, kapsama, yoğunluk, derece', () => {
    const m = R.metrics(M);
    near(m.cov, 37 / 56, 'cov');
    near(m.n, 37 / 14, 'n');
    // makale toplamları 17 ve 33 verir, sonucu "= 0.5" diye yazar
    near(m.sizeE, 17, '|E|');
    near(m.density, 17 / 33, 'delta');
    assert.equal(m.density.toFixed(1), '0.5');
    near(R.instant(M, 0).k, 0.25, 'k_0');
    near(R.instant(M, 1).k, 0.75, 'k_1');
    near(R.instant(M, 10).l, 2 / 6, 'l_10');
    near(R.nodeMetrics(M).get('a').n, 1, 'n_a');
    near(R.nodeMetrics(M).get('d').n, 3 / 14, 'n_d');
    near(R.nodeMetrics(M).get('d').degree, 2 / 14, 'd(d)');
  });

  test('klik ve yollar', () => {
    const cliques = R.maximalCliques(M);
    assert.ok(cliques.some((c) => c.b === 9 && c.e === 9 && c.nodes.join('') === 'abc'));
    const o = R.optimal(M, [0, 'a'], [9, 'b']);
    near(o.shortestPath.length, 1, 'uzunluk');
    near(o.fastestPath.duration, 0, 'süre');
    assert.ok(R.isPath(M, [0, 'a'], [9, 'b'], [{ t: 7, u: 'a', v: 'c' }, { t: 8, u: 'c', v: 'b' }]));
  });

  test('sigma((0,a),(3,d),(2,b)) / sigma((0,a),(3,d)) = 0.5', () => {
    const ps = R.paths(M, [0, 'a'], [3, 'd']);
    const fast = ps.filter((p) => R.duration(p) === Math.min(...ps.map(R.duration)));
    const best = fast.filter((p) => p.length === Math.min(...fast.map((q) => q.length)));
    assert.equal(best.length, 2);
    assert.deepEqual(best.map((p) => p.hops.map((h) => `${h.t}${h.u}${h.v}`).join()).sort(),
      ['2ab,2bd', '3ab,3bd']);
    near(best.filter((p) => R.involved(p).has('2|b')).length / best.length, 0.5, 'oran');
  });
});

/* ------------------------------------------------------------ yönsüz */

describe('yönsüz akışlar', () => {
  each('metrics', UNDIRECTED, 'plain', ({ S, M }) => same(C.metrics(S), R.metrics(M), 'metrics'));
  each('nodeMetrics', UNDIRECTED, 'plain', ({ S, M }) => same(C.nodeMetrics(S), R.nodeMetrics(M), 'nodeMetrics'));
  each('pairMetrics', UNDIRECTED, 'plain', ({ S, M }) => {
    for (const [u, v] of R.pairs(M.V)) same(C.pairMetrics(S, u, v), R.pairMetrics(M, u, v), `pairMetrics(${u},${v})`);
  });
  each('instant', UNDIRECTED, 'plain', ({ S, M }) => {
    for (const t of M.T) {
      const { nodes, links, degree, ccv, ...numbers } = R.instant(M, t);
      const got = C.instant(S, t);
      same(got, numbers, `instant(${t})`);
      for (const v of M.V) {
        near(got.degree.get(v) ?? 0, degree.get(v), `instant(${t}).degree[${v}]`);
        near(got.ccv.get(v) ?? 0, ccv.get(v), `instant(${t}).ccv[${v}]`);
      }
    }
    sameStream(S, M, 'createStream');
  });
  each('subStream', UNDIRECTED, 'plain', ({ S, M, r }) => {
    const b = M.T[int(r, 0, 2)];
    for (const opts of [
      { nodes: M.V.filter(() => r() < 0.7) },
      { time: [b, b + 2] },
      { cluster: randomCluster(r, M) },
      { nodes: M.V.slice(1), time: [1, 3], cluster: randomCluster(r, M, 0.8) },
    ]) {
      const want = R.subStream(M, opts);
      if (!want.V.length) continue;
      const got = C.subStream(S, opts);
      sameStream(got, want, `subStream(${JSON.stringify(opts)})`);
      near(C.metrics(got).density, R.metrics(want).density, 'subStream yoğunluk');
      near(C.metrics(got).sizeT, want.T.length, 'subStream |T|');
    }
  });
  each('intersect, union', UNDIRECTED, 'plain', ({ S, M, seed }) => {
    const other = make(seed + 500, 'plain', { T: [2, 8], ids: ['b', 'c', 'd', 'e', 'f'] });
    const S2 = C.createStream(other.spec);
    for (const [name, got, want] of [
      ['intersect', C.intersect(S, S2), R.intersect(M, other.M)],
      ['union', C.union(S, S2), R.unite(M, other.M)],
    ]) {
      sameStream(got, want, name);
      near(C.metrics(got).sizeT, want.T.length, `${name} |T|`);
    }
  });
  each('isClique, maximalCliques', UNDIRECTED, 'plain', ({ S, M, r }) => {
    const name = (c) => `${[...c.nodes].sort().join('')}@${c.b}-${c.e}`;
    sameSet(C.maximalCliques(S).map(name), R.maximalCliques(M).map(name), 'maximalCliques');
    for (let i = 0; i < 8; i++) {
      const X = randomCluster(r, M, 0.35);
      assert.equal(C.isClique(S, X), R.isClique(M, X), `isClique(${JSON.stringify(X)})`);
    }
  });
  each('clusterDegrees', UNDIRECTED, 'plain', ({ S, M, r }) => {
    for (let i = 0; i < 3; i++) {
      const X = randomCluster(r, M);
      const { nodes, ...want } = R.clusterDegrees(M, X);
      const got = C.clusterDegrees(S, X);
      same(got, want, `clusterDegrees(${JSON.stringify(X)})`);
      for (const [v, d] of nodes) same(got.nodes.get(v) ?? { int: 0, ext: 0 }, d, `clusterDegrees.nodes[${v}]`);
    }
  });
  each('familyDensities, externalDensity', UNDIRECTED, 'plain', ({ S, M, r }) => {
    const F = { A: randomCluster(r, M, 0.5), B: randomCluster(r, M, 0.5), D: randomCluster(r, M, 0.3) };
    same(C.familyDensities(S, F), R.familyDensities(M, F), `familyDensities(${JSON.stringify(F)})`);
    near(C.externalDensity(S, F.A), R.externalDensity(M, F.A), `externalDensity(${JSON.stringify(F.A)})`);
  });
  each('quotientStream', UNDIRECTED, 'plain', ({ S, M, r }) => {
    const F = { A: randomCluster(r, M, 0.4), B: randomCluster(r, M, 0.4), D: randomCluster(r, M, 0.4) };
    sameStream(C.quotientStream(S, F), R.quotientStream(M, F), `quotientStream(${JSON.stringify(F)})`);
  });
  each('lineStream', UNDIRECTED, 'plain', ({ S, M }) => {
    const want = R.lineStream(M);
    if (want.V.length) sameStream(C.lineStream(S), want, 'lineStream');
  });
  each('deltaStream (Δ çift ve tek)', UNDIRECTED, 'plain', ({ S, M }) => {
    for (const D of [1, 2, 3, 4]) {
      const want = R.deltaStream(M, D);
      const got = C.deltaStream(S, D);
      sameStream(got, want, `deltaStream(${D})`);
      near(C.metrics(got).sizeT, want.T.length, `deltaStream(${D}) |T|`);
      const w = R.deltaStream(M, D, { weighted: true });
      const gw = C.deltaStream(S, D, { weighted: true });
      sameStream(gw, w, `deltaStream(${D}, weighted)`);
      for (const [v, x] of R.weightedNode(w)) {
        near(C.weightedNode(gw).get(v).strength, x.strength, `deltaStream(${D}) strength[${v}]`);
      }
    }
  });
  each('coreNumbers, kCore', UNDIRECTED, 'plain', ({ S, M }) => {
    const got = C.coreNumbers(S)
      .flatMap((x) => R.range(x.b, x.e).map((t) => `${t}|${x.id}=${x.core}`));
    sameSet(got, [...R.coreNumbers(M)].map(([k, v]) => `${k}=${v}`), 'coreNumbers');
    for (let k = 0; k <= 4; k++) sameSet(points(C.kCore(S, k)), R.kCorePoints(M, k), `kCore(${k})`);
  });
  each('bağlantılılık', UNDIRECTED, 'plain', ({ S, M }) => {
    const weak = R.weakComponents(M);
    const name = (ps) => [...ps].sort().join(',');
    sameSet(C.weakComponents(S).map((c) => name(points(c))), weak.map(name), 'weakComponents');
    if (weak.length) assert.equal(C.isWeaklyConnected(S), weak.length === 1, 'isWeaklyConnected');
    const comp = (c) => `${[...c.nodes].sort().join('')}@${c.b}-${c.e}`;
    sameSet(C.strongComponents(S).map(comp), R.strongComponents(M).map(comp), 'strongComponents');
    assert.equal(C.isStronglyConnected(S), R.isStronglyConnected(M), 'isStronglyConnected');
    sameStream(C.reachabilityStream(S), R.reachabilityStream(M), 'reachabilityStream');
  });
});

/* ------------------------------------------------------------ yollar */

const PATHS = ['foremostPath', 'shortestPath', 'fastestPath', 'shortestFastestPath', 'fastestShortestPath'];

function comparePaths({ S, M, r }, gamma, queries) {
  const all = R.W(M);
  for (let q = 0; q < queries; q++) {
    const from = pick(r, all);
    const later = all.filter(([t]) => t >= from[0]);
    const to = pick(r, later);
    const want = R.optimal(M, from, to, gamma);
    for (const name of PATHS) {
      const where = `${name}((${from}),(${to}), gamma=${gamma})`;
      const got = C[name](S, from, to, gamma ? { gamma } : undefined);
      if (!want) {
        assert.equal(got, null, `${where}: yol yok, null beklenir`);
        continue;
      }
      assert.ok(got, `${where}: çekirdek yol bulamadı`);
      assert.ok(R.isPath(M, from, to, got.hops, gamma), `${where}: geçersiz yol ${JSON.stringify(got.hops)}`);
      near(got.length, got.hops.length, `${where}.length = hops`);
      // boş yol: yalnız uzunluk ve süre denetlenir
      if (!got.hops.length) {
        near(got.duration, 0, `${where}.duration`);
      } else {
        const arrival = got.hops.at(-1).t + gamma;
        near(got.start, got.hops[0].t, `${where}.start`);
        near(got.arrival, arrival, `${where}.arrival`);
        near(got.duration, arrival - got.hops[0].t, `${where}.duration`);
        near(got.timeToReach, arrival - from[0], `${where}.timeToReach`);
      }
      for (const [k, v] of Object.entries(want[name])) {
        if (k === 'arrival' && !got.hops.length) continue;
        near(got[k], v, `${where}.${k}`);
      }
    }
  }
}

describe('yollar ve merkezilik', () => {
  each('beş yol işlevi', UNDIRECTED, 'plain', (x) => comparePaths(x, 0, 40));
  each('beş yol işlevi, gamma=1', UNDIRECTED, 'plain', (x) => comparePaths(x, 1, 30));
  each('beş yol işlevi, yönlü', DIRECTED, 'directed', (x) => comparePaths(x, 0, 30));
  each('pathSummary', UNDIRECTED, 'plain', ({ S, M }) => {
    const want = R.pathSummary(M);
    const got = C.pathSummary(S);
    for (const u of M.V) {
      for (const v of M.V) {
        if (u === v) continue;
        near(got.distance.get(u).get(v), want.distance.get(u).get(v), `distance[${u}][${v}]`);
        near(got.latency.get(u).get(v), want.latency.get(u).get(v), `latency[${u}][${v}]`);
      }
    }
    near(got.diameter, want.diameter, 'diameter');
    near(got.lapse, want.lapse, 'lapse');
    near(got.floodTime, want.floodTime, 'floodTime');
  });
  each('reachable', UNDIRECTED, 'plain', ({ S, M }) => {
    for (const from of R.W(M)) {
      const got = C.reachable(S, from).flatMap((x) => R.range(x.b, x.e).map((t) => `${t}|${x.id}`));
      sameSet(got, R.reachable(M, from), `reachable(${from})`);
    }
  });
  each('closeness', UNDIRECTED, 'plain', ({ S, M }) => {
    for (const [t, v] of R.W(M)) {
      for (const opts of [{ cost: 'distance' }, { cost: 'time', gamma: 0 }, { cost: 'time', gamma: 0.5 }]) {
        near(C.closeness(S, v, t, opts), R.closeness(M, v, t, opts), `closeness(${v},${t},${JSON.stringify(opts)})`);
      }
    }
  });
  each('betweenness', UNDIRECTED, 'plain', ({ S, M, r }) => {
    const [t, v] = pick(r, R.W(M));
    const X = randomCluster(r, M, 0.3);
    const single = { [v]: [[t, t]] };
    const nodeSet = { [v]: R.intervals(M.Tv.get(v)) };
    const timeSet = Object.fromEntries(R.Vt(M, t).map((u) => [u, [[t, t]]]));
    const [one, node, time, cluster] = R.betweennessMany(M,
      [single, nodeSet, timeSet, X].map((c) => new Set(points(c))));
    near(C.betweenness(S, single), one, `betweenness({(${t},${v})})`);
    near(C.betweennessAt(S, t, v), one, `betweennessAt(${t},${v})`);
    near(C.betweennessNode(S, v), node, `betweennessNode(${v})`);
    near(C.betweennessTime(S, t), time, `betweennessTime(${t})`);
    near(C.betweenness(S, X), cluster, `betweenness(${JSON.stringify(X)})`);
  });
});

/* ------------------------------------------------------------ ağırlıklı */

describe('ağırlıklı akışlar', () => {
  each('weightedMetrics', WEIGHTED, 'weighted', ({ S, M }) => {
    if (R.sizeE(M)) same(C.weightedMetrics(S), R.weightedMetrics(M), 'weightedMetrics');
  });
  each('weightedNode: strength', WEIGHTED, 'weighted', ({ S, M }) => {
    for (const [v, x] of R.weightedNode(M)) near(C.weightedNode(S).get(v).strength, x.strength, `strength[${v}]`);
  });
  each('weightedNode: ccBarrat', WEIGHTED, 'weighted', ({ S, M }) => {
    for (const [v, x] of R.weightedNode(M)) near(C.weightedNode(S).get(v).ccBarrat, x.ccBarrat, `ccBarrat[${v}]`);
  });
  each('weightedNode: cc', WEIGHTED, 'weighted', ({ S, M }) => {
    for (const [v, x] of R.weightedNode(M)) same(C.weightedNode(S).get(v).cc, x.cc, `cc[${v}]`);
  });
  each('thresholdStream', WEIGHTED, 'weighted', ({ S, M }) => {
    for (const tau of [0.5, 1, 2]) sameStream(C.thresholdStream(S, tau), R.thresholdStream(M, tau), `threshold(${tau})`);
  });
});

/* ------------------------------------------------------------ iki parçalı */

describe('iki parçalı akışlar', () => {
  each('bipartiteMetrics, bipartiteTr5', BIPARTITE, 'bipartite', ({ S, M }) => {
    same(C.bipartiteMetrics(S), R.bipartiteMetrics(M), 'bipartiteMetrics');
    near(C.bipartiteTr5(S), R.bipartiteTr5(M), 'bipartiteTr5');
  });
  each('projection', BIPARTITE, 'bipartite', ({ S, M }) => {
    for (const s of ['top', 'bottom']) {
      sameStream(C.projection(S, s), R.projection(M, s), `projection(${s})`);
      const w = R.projection(M, s, { weighted: true });
      const got = C.projection(S, s, { weighted: true });
      sameStream(got, w, `projection(${s}, weighted)`);
      for (const [v, x] of R.weightedNode(w)) {
        near(C.weightedNode(got).get(v).strength, x.strength, `projection(${s}) strength[${v}]`);
      }
    }
  });
  each('jaccard, jaccardAt', BIPARTITE, 'bipartite', ({ S, M }) => {
    for (const [u, v] of R.pairs(M.V)) {
      near(C.jaccard(S, u, v), R.jaccard(M, u, v), `jaccard(${u},${v})`);
      for (const t of M.T) near(C.jaccardAt(S, t, u, v), R.jaccardAt(M, t, u, v), `jaccardAt(${t},${u},${v})`);
    }
  });
  each('bipartiteNode', BIPARTITE, 'bipartite', ({ S, M }) => same(C.bipartiteNode(S), R.bipartiteNode(M), 'bipartiteNode'));
  each('ccStar', BIPARTITE, 'bipartite', ({ S, M }) => same(C.ccStar(S), R.ccStar(M), 'ccStar'));
});

/* ------------------------------------------------------------ yönlü */

describe('yönlü akışlar', () => {
  each('directedMetrics', DIRECTED, 'directed', ({ S, M }) => same(C.directedMetrics(S), R.directedMetrics(M), 'directedMetrics'));
  each('directedNode: derece ve güç', DIRECTED, 'directed', ({ S, M }) => {
    const got = C.directedNode(S);
    for (const [v, x] of R.directedNode(M)) {
      for (const k of ['dOut', 'dIn', 'sOut', 'sIn']) near(got.get(v)[k], x[k], `${k}[${v}]`);
    }
  });
  each('directedNode: ccOut, ccIn', DIRECTED, 'directed', ({ S, M }) => {
    const got = C.directedNode(S);
    for (const [v, x] of R.directedNode(M)) {
      for (const k of ['ccOut', 'ccIn']) near(got.get(v)[k], x[k], `${k}[${v}]`);
    }
  });
  each('directedNode: ccCyclic, ccTransitive', DIRECTED, 'directed', ({ S, M }) => {
    const got = C.directedNode(S);
    for (const [v, x] of R.directedNode(M)) {
      for (const k of ['ccCyclic', 'ccTransitive']) near(got.get(v)[k], x[k], `${k}[${v}]`);
    }
  });
  each('undirectedView', DIRECTED, 'directed', ({ S, M }) => sameStream(C.undirectedView(S), R.undirectedView(M), 'undirectedView'));
});
