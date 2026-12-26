// Rust çekirdeğini (WebAssembly) JavaScript başvuru uygulamasıyla karşılaştırır.
// Rastgele akışların her türünde bütün işlemler iki uygulamada da çalışır ve sonuçlar eşleşmelidir.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as C from '../src/core/index.js';
import { find, weightAt } from '../src/core/time.js';
import { OPS } from '../src/core/ops.js';
import { createEngine } from '../src/engine/engine.js';
import { shape } from '../src/engine/shape.js';

const file = new URL('../src/engine/cekirdek.wasm', import.meta.url), skip = existsSync(file) ? false : 'cekirdek.wasm yok (npm run rust)';
const N = Number(process.env.SEEDS || 200);
export const E = skip ? null : await createEngine(readFileSync(file));

function rng(a) { return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Rastgele akış: sürekli/ayrık, açık uçlar, anlık bağlar, parçalı T, ağırlık (sabit ve doğrusal), taraf, yön. */
export function randomSpec(seed) {
  const r = rng(seed * 7919), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = (x) => x[int(0, x.length - 1)];
  const discrete = r() < 0.4, kind = ['plain', 'weighted', 'bipartite', 'directed', 'bw', 'dw'][seed % 6];
  const bipartite = kind[0] === 'b', directed = kind[0] === 'd', weighted = kind === 'weighted' || kind === 'bw' || kind === 'dw', nw = r() < 0.2;
  const grid = pick([1, 0.5, weighted || nw ? 0.25 : 0.1]), end = int(5, 10), at = () => (discrete ? int(0, end) : Math.round(int(0, end / grid)) * grid);
  const open = () => (discrete || r() < 0.75 ? [] : [r() < 0.5, r() < 0.5]);
  const iv = (w) => { let a = at(), b = at(); if (a > b) [a, b] = [b, a]; if (a === b) return w ? [a, b, w()] : [a, b]; const o = open(); if (!w) return [a, b, ...o]; const x = w(); return r() < 0.3 || o.length ? [a, b, x, r() < 0.5 ? x : w(), ...o] : [a, b, x]; };
  const W = () => pick([0.25, 0.5, 1, 2, 3, 0.125]);
  const n = int(3, 6), ids = Array.from({ length: n }, (_, i) => `d${i}`), split = int(1, n - 1);
  const T = !discrete && r() < 0.15 ? [[0, end / 2 - 0.5], [end / 2, end]] : [0, end];
  const nodes = ids.map((id, i) => ({ id, ...(bipartite ? { side: i < split ? 'top' : 'bottom' } : {}), ...(r() < 0.5 ? { times: Array.from({ length: int(1, 2) }, () => iv(nw ? W : null)) } : {}) }));
  const links = [], p = pick([0.4, 0.6, 0.9]);
  ids.forEach((u, i) => ids.forEach((v, j) => {
    if (directed ? i === j && r() < 0.8 : j <= i) return;
    if (bipartite && !(i < split && j >= split)) return;
    if (r() > p) return;
    links.push({ u, v, times: Array.from({ length: int(1, 3) }, () => iv(weighted ? W : null)) });
  }));
  return { T, discrete, directed, bipartite, nodes, links };
}

const TOL = 1e-9;
const close = (a, b) => a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= TOL * Math.max(1, Math.abs(a), Math.abs(b)));
const order = (x) => JSON.stringify(x, (k, v) => (v instanceof Map ? [...v].sort() : typeof v === 'number' ? Number(v.toPrecision(6)) : k === 'nodes' && Array.isArray(v) ? [...v].sort() : v));
/** js'teki her alan rs'de de aynı değerde olmalı; dizilerin sırası önemsizdir. */
export function same(rs, js, at) {
  if (typeof js === 'number') return assert.ok(typeof rs === 'number' && close(rs, js), `${at}: Rust ${rs}, JS ${js}`);
  if (js === null || js === undefined || typeof js !== 'object') return assert.ok(rs === js || (js === undefined && rs == null) || (js === null && rs == null), `${at}: Rust ${JSON.stringify(rs)}, JS ${js}`);
  assert.ok(rs && typeof rs === 'object', `${at}: Rust ${JSON.stringify(rs)}, JS ${JSON.stringify(js)?.slice(0, 200)}`);
  if (js instanceof Map) { assert.ok(rs instanceof Map, `${at}: eşlem değil`); assert.equal(rs.size, js.size, `${at}: eşlem boyu`); for (const [k, v] of js) same(rs.get(k), v, `${at}[${k}]`); return; }
  if (Array.isArray(js)) {
    assert.equal(rs.length, js.length, `${at}: uzunluk\nRust ${JSON.stringify(rs).slice(0, 900)}\nJS   ${JSON.stringify(js).slice(0, 900)}`);
    const obj = js.length && typeof js[0] === 'object' && !/hops|series|Curve/.test(at), s = (x) => (obj ? [...x].sort((a, b) => (order(a) < order(b) ? -1 : 1)) : x), a = s(rs), b = /\.nodes$/.test(at) ? [...js].sort() : s(js), c = /\.nodes$/.test(at) ? [...rs].sort() : a;
    b.forEach((v, i) => same(c[i], v, `${at}[${i}]`));
    return;
  }
  for (const k of Object.keys(js)) same(rs[k], js[k], `${at}.${k}`);
}
/** İki akış aynı mı: düğümler, mevcudiyetler, bağlantılar ve her andaki ağırlık. */
export function sameStream(rs, js, at) {
  const A = C.createStream(rs), B = C.createStream(js), name = (x) => x.split('–').sort().join('–');
  assert.deepEqual([A.discrete, A.directed, A.bipartite, A.nodeWeighted], [B.discrete, B.directed, B.bipartite, B.nodeWeighted], `${at}: tür`);
  const table = (S, what) => new Map(what === 'node' ? S.V.map((v) => [name(v), S.nodeWeighted ? S.nodePieces.get(v) : S.times.get(v)]) : S.links.filter((l) => l.times.length).map((l) => [S.directed ? `${name(l.u)}>${name(l.v)}` : [name(l.u), name(l.v)].sort().join('~'), S.weighted ? l.pieces : l.times]));
  const value = (ps, S, t) => { const x = find(ps, t); return x ? (x.w0 === undefined ? 1 : weightAt(x, t, S.discrete)) : 0; };
  for (const what of ['node', 'link']) {
    const a = table(A, what), b = table(B, what);
    assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort(), `${at}: ${what} kümesi`);
    for (const [k, p] of b) {
      const q = a.get(k), cuts = [...new Set([...p, ...q].flatMap((x) => [x.b, x.e]))].sort((x, y) => x - y), near = cuts.filter((x, i) => !i || x - cuts[i - 1] > 1e-7);
      const pts = A.discrete ? near : near.flatMap((t, i) => (i ? [(t + near[i - 1]) / 2, t] : [t])).filter((t) => !near.includes(t) || near.length === cuts.length);
      for (const t of pts) assert.ok(close(value(q, A, t), value(p, B, t)), `${at}: ${what} ${k} t=${t}: Rust ${value(q, A, t)}, JS ${value(p, B, t)}\n${JSON.stringify(q)}\n${JSON.stringify(p)}`);
    }
  }
}

function randomCluster(r, S) {
  const out = {};
  for (const v of S.V) for (const x of S.times.get(v)) if (r() < 0.6) (out[v] ||= []).push(C.rawCluster(S, new Map([[v, [x]]]))[v][0]);
  if (!S.discrete) for (const v of Object.keys(out)) if (r() < 0.4 && out[v][0][1] - out[v][0][0] > 1) out[v] = [[out[v][0][0] + 0.25, out[v][0][1] - 0.5]];
  return out;
}

/** Bir işlemi iki uygulamada çalıştırır; ikisi de hata veriyorsa eşleşmiş sayılır. */
function both(spec, S, op, args, where) {
  let js, rs, e1, e2;
  try { js = OPS[op](S, () => {}, args || {}); } catch (e) { e1 = e; }
  try { rs = shape(op, E.call(op, args)); } catch (e) { e2 = e; }
  assert.equal(!!e2, !!e1, `${where}: Rust ${e2?.message || 'sonuç verdi'}, JS ${e1?.message || 'sonuç verdi'}`);
  if (e1) return;
  if (op === 'transform') return sameStream(rs, js, where);
  // Eşit uzunlukta birden çok yol varsa seçim serbesttir: ölçüler aynı, yol geçerli olmalı.
  // JavaScript toplamlarının yuvarlama kırıntısı aynı eşiği iki kez üretebilir.
  if (op === 'thresholdCurve') [js, rs] = [js, rs].map((r) => r.filter((x, i) => !i || x.tau - r[i - 1].tau > 1e-9 * x.tau));
  if (op === 'reachable') {
    const { tree } = rs, R = C.createStream(tree), end = (x) => (S.discrete ? x.e - 1 : x.e);
    for (const l of R.links) for (const x of l.times) assert.ok(C.linkTimes(S, l.u, l.v).some((y) => y.b - 1e-9 <= x.b && x.e <= y.e + 1e-9), `${where}: olmayan bağ`);
    if (args.kind !== 'foremost') {
      const open = JSON.stringify(spec).includes('true'); // açık uçta en iyi yol yalnız sınırda vardır
      // Eşit yollar arasındaki seçim ağacı değiştirebilir: ağaç olmalı ve yolları S'dekiler kadar iyi olmalı.
      if (!open) for (const v of R.V) for (const x of R.times.get(v)) if (v !== args.from[1] && x.es !== 0 && (S.discrete || x.bs === 0)) { const to = [end(x), v]; const d = (Q) => (args.kind === 'fastest' ? C.fastestPath(Q, args.from, to, {})?.duration : C.shortestPath(Q, args.from, to, {})?.length); assert.ok(close(d(R), d(S)), `${where}: ${to} ağaçta ${d(R)}, akışta ${d(S)}`); }
      delete js.covered;
    } else sameStream({ ...tree, links: [] }, { ...js.tree, links: [] }, `${where}.tree`);
    delete js.tree;
  }
  if (op === 'paths') for (const [k, p] of Object.entries(js)) if (p) {
    // Eşit iyilikteki yolların kalkışı farklı olabilir: ölçülen süre ve uzunluk aynı, yolun kendi alanları tutarlı olmalı.
    js[k] = k === 'foremostPath' ? { arrival: p.arrival, timeToReach: p.timeToReach } : k === 'shortestPath' ? { length: p.length } : { duration: p.duration, length: p.length };
    const q = rs[k], last = q.hops.at(-1);
    if (last) same(q, { start: q.hops[0].t, arrival: last.t + args.gamma, duration: last.t + args.gamma - q.hops[0].t, length: q.hops.length, timeToReach: last.t + args.gamma - args.from[0] }, `${where}.${k}`);
    assert.ok(q.arrival <= args.to[0] + 1e-9, `${where}.${k}: geç varıyor`);
    let at = args.from[1], t = args.from[0];
    rs[k].hops.forEach((h, i) => { assert.ok(h.u === at && h.t >= t - 1e-9 && C.linkTimes(S, h.u, h.v).some((x) => x.b - 1e-9 <= h.t && h.t + args.gamma <= x.e + 1e-9), `${where}.${k}: geçersiz atlama ${JSON.stringify(rs[k].hops)}`); at = h.v; t = h.t + args.gamma + args.nodeDelay; });
    assert.equal(at, args.to[1], `${where}.${k}: hedefe varmıyor`);
  }
  same(rs, js, where);
}

const plan = {
  overview: () => [{}], bipartiteNode: (S) => (S.bipartite ? [{}] : []), bipartiteFive: (S) => (S.bipartite ? [{}] : []), jaccardPairs: (S) => (S.bipartite ? [{ side: 'top' }, { side: 'bottom' }] : []),
  cliques: () => [{}, { minSize: 3 }], strong: () => [{}], strongClusters: () => [{}], weak: () => [{}], connected: () => [{}], cores: () => [{}], thresholdCurve: () => [{}],
  summary: () => [{}], closeness: (S, r, t) => [{ t, cost: 'hops' }, { t, cost: 'time', gamma: 0.5 }, { t, cost: 'time', gamma: 0 }], betweenness: () => [{}], betweennessAt: (S, r, t) => [{ t }], betweennessOf: (S, r) => [{ X: randomCluster(r, S) }],
  clusters: (S, r) => [{ family: { A: randomCluster(r, S), B: randomCluster(r, S) } }],
  paths: (S, r, t) => { const pick = () => S.V[Math.floor(r() * S.V.length)]; return [0, 0, 0].map((_, i) => ({ from: [i ? S.T[0].b : t, pick()], to: [S.discrete ? S.T.at(-1).e - 1 : S.T.at(-1).e, pick()], gamma: S.discrete ? i : i / 2, nodeDelay: i === 2 ? 1 : 0 })); },
  reachable: (S, r, t) => ['foremost', 'shortest', 'fastest'].map((kind) => ({ from: [t, S.V[Math.floor(r() * S.V.length)]], kind })),
  transform: (S, r, t) => {
    const w = Object.keys(C.PROJECTION_WEIGHTS), X = () => randomCluster(r, S);
    return [{ kind: 'sub', args: { time: [[1, t]], nodes: S.V.slice(1) } }, { kind: 'sub', args: { cluster: X() } }, { kind: 'delta', args: { delta: 2 } }, { kind: 'delta', args: { delta: 1, weighted: true } }, { kind: 'threshold', args: { tau: 1 } }, { kind: 'threshold', args: { tau: 0.7, nodeTau: 0.5 } },
      { kind: 'line' }, { kind: 'reach' }, { kind: 'undirected' }, { kind: 'quotient', args: { family: { A: X(), B: X() } } }, { kind: 'core', args: { k: 1 } }, { kind: 'core', args: { k: 2 } }, { kind: 'shell', args: { k: 1 } },
      ...(S.bipartite ? w.flatMap((weighted) => ['top', 'bottom'].map((kind) => ({ kind, args: { weighted } }))) : [])];
  },
};
const only = process.env.OP?.split(',');
describe('Rust çekirdeği ile JavaScript çekirdeği aynı sonucu verir', { skip }, () => {
  for (const [op, args] of Object.entries(plan)) {
    if (only && !only.includes(op)) continue;
    test(op, () => {
      const fails = [];
      for (let seed = 1; seed <= N; seed++) {
        if (process.env.SEED && +process.env.SEED !== seed) continue;
        const spec = randomSpec(seed), S = C.createStream(spec), r = rng(seed), t = Math.floor(r() * 6) + (S.discrete ? 0 : 0.5);
        E.load(spec);
        for (const a of args(S, r, t)) {
          try { both(spec, S, op, a, `${op} #${seed} ${JSON.stringify(a).slice(0, 160)}`); } catch (e) { fails.push(e.message); }
        }
      }
      assert.ok(!fails.length, `${fails.length} uyuşmazlık\n${fails.slice(0, Number(process.env.SHOW || 3)).join('\n---\n')}`);
    });
  }
});
