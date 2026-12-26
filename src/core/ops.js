// İşçide çalışan işlemler. Her biri yapısal kopyalanabilir sonuç döndürür.
import * as C from './index.js';
import { pathSummary } from './paths.js';
import { betweennessAll, createBetweenness } from './between.js';

const opt = (f) => { try { return f(); } catch { return null; } };
export const OPS = {
  overview: (S) => ({
    metrics: C.metrics(S), nodes: C.nodeMetrics(S), series: C.timeSeries(S),
    weighted: S.weighted ? { m: C.weightedMetrics(S), n: C.weightedNode(S) } : null,
    nodeWeight: S.nodeWeighted ? C.nodeWeightMetrics(S) : null,
    weightSeries: S.weighted || S.nodeWeighted ? C.weightedSeries(S) : null,
    bipartite: S.bipartite ? { m: C.bipartiteMetrics(S) } : null,
    directed: S.directed ? { m: C.directedMetrics(S), n: C.directedNode(S) } : null,
    links: C.inducedGraph(S).links.map((l) => ({ ...l, ...opt(() => C.pairMetrics(S, l.u, l.v)) })),
  }),
  bipartiteNode: (S) => C.bipartiteNode(S),
  jaccardPairs: (S, p, { side }) => C.jaccardPairs(S, side),
  bipartiteFive: (S) => ({ node: C.ccStar(S), tr: C.bipartiteTr5(S) }),
  cliques: (S, p, o) => C.maximalCliques(S, { limit: 20000, ...o }),
  strong: (S) => C.strongComponents(S),
  strongClusters: (S) => C.maximalStrongClusters(S, { limit: 20000 }),
  weak: (S) => C.weakComponents(S),
  connected: (S) => ({ weak: C.isWeaklyConnected(S), strong: C.isStronglyConnected(S) }),
  cores: (S) => C.coreNumbers(S),
  paths: (S, p, { from, to, gamma, nodeDelay }) => Object.fromEntries(['foremostPath', 'shortestPath', 'fastestPath', 'shortestFastestPath', 'fastestShortestPath'].map((k) => [k, C[k](S, from, to, { gamma, nodeDelay })])),
  reachable: (S, p, { from, kind }) => { const { stream, reached, covered } = C.pathTree(S, from, kind); return { cluster: C.reachable(S, from), tree: C.toSpec(stream), reached, covered, isTree: C.isTree(S, from) }; },
  thresholdCurve: (S) => C.thresholdCurve(S),
  betweennessAt: (S, p, { t }) => { const of = createBetweenness(S, [Object.fromEntries(S.V.map((v) => [v, [[t, t]]]))], { onProgress: p }).of, live = C.instant(S, t).nodes; return { node: live.map((v) => [v, of({ [v]: [[t, t]] })]), time: of(Object.fromEntries(live.map((v) => [v, [[t, t]]]))) }; },
  summary: (S, p) => pathSummary(S, p),
  closeness: (S, p, { t, cost, gamma }) => new Map(S.V.map((v) => [v, C.closeness(S, v, t, { cost, gamma })])),
  betweenness: (S, p) => { const all = betweennessAll(S, { onProgress: p }); return all; },
  betweennessOf: (S, p, { X }) => createBetweenness(S, [X], { onProgress: p }).of(X),
  clusters: (S, p, { family }) => ({
    each: Object.fromEntries(Object.entries(family).map(([k, X]) => {
      const I = C.induce(S, C.cluster(S, X)), m = C.metrics(I);
      return [k, { n: m.n, density: S.bipartite ? C.bipartiteMetrics(I).density : m.density, external: S.bipartite ? null : C.externalDensity(S, X), degrees: C.clusterDegrees(S, X), clique: C.isClique(S, X), compact: Math.abs(m.compactness - 1) < 1e-12 }];
    })), family: C.familyDensities(S, family),
  }),
  transform: (S, p, { kind, args = {}, other }) => {
    const T = {
      sub: () => C.subStream(S, args), delta: () => C.deltaStream(S, args.delta, { weighted: args.weighted }), threshold: () => C.thresholdStream(S, args.tau, args),
      line: () => C.lineStream(S), reach: () => C.reachabilityStream(S), undirected: () => C.undirectedView(S), top: () => C.projection(S, 'top', args), bottom: () => C.projection(S, 'bottom', args),
      quotient: () => C.quotientStream(S, args.family), core: () => C.subStream(S, { cluster: C.kCore(S, args.k) }), shell: () => C.subStream(S, { cluster: C.kShell(S, args.k) }),
      union: () => C.union(S, C.createStream(other)), intersect: () => C.intersect(S, C.createStream(other)),
    };
    return C.toSpec(T[kind]());
  },
};
