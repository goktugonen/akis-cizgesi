import { meet, measure, has, unite } from './time.js';
import { like, unweightedPieces } from './stream.js';

const EPS = 1e-9;
const tol = (x) => EPS * Math.max(1, Math.abs(x));

/**
 * Yollar için indirgeme: bir düğümün her kesintisiz mevcudiyeti ("oturum") ayrı bir
 * durak sayılır. Her bağlantı aralığı iki durağı birleştirir; durakta beklemek serbesttir.
 * Aralıklar kapalı kabul edilir. Yönlü akışta yalnız ok yönünde geçilir.
 */
export function pathGraph(S) {
  if (S.pathGraph) return S.pathGraph;
  const end = (iv) => (S.discrete ? iv.e - 1 : iv.e);
  const segs = [], of = new Map();
  for (const v of S.V) of.set(v, S.times.get(v).map((iv) => { segs.push({ node: v, b: iv.b, e: end(iv), iv, i: segs.length, arcs: [] }); return segs.length - 1; }));
  const at = (v, iv) => of.get(v).find((i) => meet([segs[i].iv], [iv]).length);
  const ends = new Set(), cuts = new Set();
  segs.forEach((s) => { cuts.add(s.b).add(s.e); });
  for (const l of S.links) for (const iv of l.times) {
    const a = at(l.u, iv), b = at(l.v, iv), e = end(iv);
    ends.add(e); cuts.add(iv.b).add(e);
    if (a === b) continue;
    segs[a].arcs.push({ to: b, b: iv.b, e });
    if (!S.directed) segs[b].arcs.push({ to: a, b: iv.b, e });
  }
  const num = (s) => [...s].sort((x, y) => x - y);
  const G = { S, segs, of, ends: num(ends), cuts: num(cuts) };
  Object.defineProperty(S, 'pathGraph', { value: G, enumerable: false });
  return G;
}

const segAt = (G, v, t) => {
  if (!G.of.has(v)) throw new Error(`Bilinmeyen düğüm: "${v}"`);
  return G.of.get(v).find((i) => G.segs[i].b <= t && t <= G.segs[i].e);
};

/**
 * Tek kaynaktan atlama sayısına göre katmanlı en erken varış. Her durak için
 * (h, arr) Pareto listesi: h artarken varış kesin azalır.
 * strict: "α'dan hemen sonra" (sürekli zamanda α⁺) başlar.
 */
export function layers(G, src, alpha, { gamma = 0, nodeDelay = 0, strict = false } = {}) {
  const best = G.segs.map(() => null);
  best[src] = [{ h: 0, arr: alpha, seg: src, prev: null, t: null }];
  let frontier = [best[src][0]];
  for (let h = 1; frontier.length; h++) {
    const next = new Map();
    for (const L of frontier) for (const a of G.segs[L.seg].arcs) {
      if (strict && a.e <= alpha) continue;
      const dep = Math.max(L.arr + (h > 1 ? nodeDelay : 0), a.b);
      if (dep + gamma > a.e + (gamma || nodeDelay ? tol(a.e) : 0)) continue;
      const arr = dep + gamma, cur = next.get(a.to);
      const known = best[a.to];
      if (known && known[known.length - 1].arr <= arr) continue;
      if (cur && cur.arr <= arr) continue;
      next.set(a.to, { h, arr, seg: a.to, prev: L, t: dep });
    }
    frontier = [...next.values()];
    for (const L of frontier) (best[L.seg] ||= []).push(L);
  }
  return best;
}

function toPath(G, L, alpha, gamma) {
  const hops = [];
  for (let x = L; x.prev; x = x.prev) hops.push({ t: x.t, u: G.segs[x.prev.seg].node, v: G.segs[x.seg].node });
  hops.reverse();
  if (!hops.length) return { hops, length: 0, duration: 0, start: alpha, arrival: alpha, timeToReach: 0 };
  // İlk atlamalar gerekmedikçe geciktirilmez; süre ilk atlamadan varışa ölçülür.
  const start = hops[0].t, arrival = hops[hops.length - 1].t + gamma;
  return { hops, length: hops.length, duration: arrival - start, start, arrival, timeToReach: arrival - alpha };
}

function query(S, [alpha, u], [omega, v], o = {}) {
  const G = pathGraph(S), gamma = o.gamma || 0, nodeDelay = o.nodeDelay || 0;
  alpha = Number(alpha); omega = Number(omega);
  const s = segAt(G, String(u), alpha), d = segAt(G, String(v), omega);
  if (s === undefined) throw new Error(`"${u}" düğümü ${alpha} anında mevcut değil`);
  if (d === undefined) throw new Error(`"${v}" düğümü ${omega} anında mevcut değil`);
  return { G, alpha, omega, s, d, opt: { gamma, nodeDelay }, gamma, nodeDelay, ok: omega >= alpha };
}

/** En geç kalkış, hep bir bağlantı sonundan (ya da ω'dan) geriye sıkı zincirle belirlenir. */
function starts(q) {
  const { G, alpha, omega, s, gamma, nodeDelay } = q;
  const hi = Math.min(omega, G.segs[s].e), out = new Set([alpha]);
  const chain = gamma + nodeDelay > 0 ? G.segs.length : 1;
  for (const e of [...G.ends, omega]) for (let k = 0, x = Math.min(e, omega) - gamma; k < chain && x >= alpha; k++, x -= gamma + nodeDelay) if (x <= hi) out.add(x);
  return [...out].sort((a, b) => a - b);
}

export function foremostPath(S, from, to, o) {
  const q = query(S, from, to, o);
  const L = q.ok && layers(q.G, q.s, q.alpha, q.opt)[q.d];
  if (!L) return null;
  const x = L[L.length - 1];
  return x.arr <= q.omega + tol(q.omega) * (q.gamma ? 1 : 0) ? toPath(q.G, x, q.alpha, q.gamma) : null;
}
export function shortestPath(S, from, to, o) {
  const q = query(S, from, to, o);
  const L = q.ok && layers(q.G, q.s, q.alpha, q.opt)[q.d];
  const x = L && L.find((y) => y.arr <= q.omega + (q.gamma ? tol(q.omega) : 0));
  return x ? toPath(q.G, x, q.alpha, q.gamma) : null;
}
/** Bütün aday kalkışlarda (süre, uzunluk) çiftlerini tarar. */
function scan(S, from, to, o, better) {
  const q = query(S, from, to, o);
  if (!q.ok) return null;
  let best = null;
  for (const a of starts(q)) {
    const L = layers(q.G, q.s, a, q.opt)[q.d];
    if (!L) continue;
    for (const x of L) {
      if (x.arr > q.omega + (q.gamma ? tol(q.omega) : 0)) continue;
      const c = { h: x.h, lat: x.h ? x.arr - a : 0, x, a };
      if (!best || better(c, best)) best = c;
    }
  }
  if (!best) return null;
  const P = toPath(q.G, best.x, best.a, q.gamma);
  P.timeToReach = P.arrival - q.alpha;
  return P;
}
const eq = (a, b) => Math.abs(a - b) <= tol(a);
export const shortestFastestPath = (S, f, t, o) => scan(S, f, t, o, (a, b) => (eq(a.lat, b.lat) ? a.h < b.h : a.lat < b.lat));
export const fastestPath = shortestFastestPath;
export const fastestShortestPath = (S, f, t, o) => scan(S, f, t, o, (a, b) => (a.h === b.h ? a.lat < b.lat && !eq(a.lat, b.lat) : a.h < b.h));

/** Kaynak durak için birbirinden farklı davranan bütün başlangıç anları, sıralı. */
function startClasses(G, seg) {
  const { b, e } = G.segs[seg], out = [];
  const xs = new Set();
  for (const c of G.cuts) {
    if (c < b || c > e) continue;
    xs.add(c);
    if (G.S.discrete) { if (c - 1 >= b) xs.add(c - 1); if (c + 1 <= e) xs.add(c + 1); }
  }
  xs.add(b);
  for (const x of [...xs].sort((p, q) => p - q)) {
    out.push({ x, strict: false });
    if (!G.S.discrete && x < e) out.push({ x, strict: true });
  }
  return out;
}

/** Bütün düğüm çiftleri: ∂(u,v), ℓ(u,v); çap, süre (lapse) ve taşma zamanı. */
export function pathSummary(S, onProgress) {
  const G = pathGraph(S);
  const blank = () => new Map(S.V.map((u) => [u, new Map(S.V.map((v) => [v, u === v ? 0 : Infinity]))]));
  const distance = blank(), latency = blank();
  let diameter = 0, lapse = 0, floodTime = 0;
  G.segs.forEach((src, si) => {
    const D = distance.get(src.node), Y = latency.get(src.node);
    let prev = null; // önceki başlangıcın {x, son varışlar}
    const settle = (now) => {
      if (!prev) return;
      prev.arr.forEach((a, d) => {
        if (a === null || d === si) return;
        const later = now?.arr[d];
        if (later !== null && later !== undefined && later <= a) return; // daha geç kalkıp aynı anda varılabiliyor
        const lat = a - prev.x, v = G.segs[d].node;
        lapse = Math.max(lapse, lat);
        if (lat < Y.get(v)) Y.set(v, lat);
      });
    };
    for (const { x, strict } of startClasses(G, si)) {
      const best = layers(G, si, x, { strict });
      const arr = best.map((L) => (L ? L[L.length - 1].arr : null));
      best.forEach((L, d) => {
        if (!L || d === si) return;
        const v = G.segs[d].node, end = L[L.length - 1];
        if (L[0].h < D.get(v)) D.set(v, L[0].h);
        diameter = Math.max(diameter, end.h);
        floodTime = Math.max(floodTime, end.arr - x);
        if (end.arr === x && 0 < Y.get(v)) Y.set(v, 0);
      });
      const now = { x, arr };
      settle(now);
      prev = now;
    }
    settle(null);
    onProgress?.((si + 1) / G.segs.length);
  });
  return { distance, latency, diameter, lapse, floodTime };
}

/** Öncü yollar ağacı: her durağa en erken varış ve o varışı veren tek önceki durak. */
function foremostTree(S, [alpha, u]) {
  const G = pathGraph(S), s = segAt(G, String(u), Number(alpha));
  if (s === undefined) throw new Error(`"${u}" düğümü ${alpha} anında mevcut değil`);
  const arr = G.segs.map(() => Infinity), hop = G.segs.map(() => Infinity), prev = [], done = [];
  arr[s] = Number(alpha); hop[s] = 0;
  const heap = [[arr[s], 0, s]];
  const lt = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (x) => { let i = heap.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (!lt(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => {
    const top = heap[0], x = heap.pop();
    if (heap.length) { heap[0] = x; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && lt(heap[c + 1], heap[c])) c++; if (!lt(heap[c], heap[i])) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } }
    return top;
  };
  while (heap.length) {
    const [t, h, i] = pop();
    if (done[i]) continue;
    done[i] = true;
    for (const a of G.segs[i].arcs) {
      const at = Math.max(t, a.b);
      if (at > a.e || done[a.to]) continue;
      if (at < arr[a.to] || (at === arr[a.to] && h + 1 < hop[a.to])) { arr[a.to] = at; hop[a.to] = h + 1; prev[a.to] = i; push([at, h + 1, a.to]); }
    }
  }
  return { G, s, arr, hop, prev };
}

/** R(r): r'den erişilebilen (t,v) kümesi. */
export function reachable(S, r) {
  const { G, arr } = foremostTree(S, r);
  return G.segs.flatMap((x, i) => (arr[i] < Infinity ? [{ id: x.node, b: arr[i], e: x.e }] : []));
}

/** Kök r'nin çağlayanı: en büyük öncü yol ağacı, alt akış olarak. */
export function cascade(S, r) {
  const { G, arr, prev } = foremostTree(S, r);
  return treeStream(G, G.segs.flatMap((x, i) => (arr[i] === Infinity ? [] : [{ seg: i, b: arr[i], e: x.e, from: prev[i] }])));
}

/** Ağacın düğüm parçaları {seg, b, e, from} → alt akış; her bağlantı tek anlıktır (t = b). */
function treeStream(G, parts) {
  const S = G.S, times = new Map(S.V.map((v) => [v, []])), at = new Map();
  const iv = (b, e) => (S.discrete ? { b, bs: 0, e: e + 1, es: 0 } : { b, bs: 0, e, es: 1 });
  for (const { seg, b, e, from } of parts) {
    const x = G.segs[seg];
    times.get(x.node).push(e === x.e ? { b, bs: 0, e: x.iv.e, es: x.iv.es } : iv(b, e));
    if (from === undefined) continue;
    const p = G.segs[from].node, swap = !S.directed && at.has(x.node + '\0' + p);
    const [u, v] = swap ? [x.node, p] : [p, x.node], k = u + '\0' + v;
    if (!at.has(k)) at.set(k, { u, v, times: [] });
    at.get(k).times.push(iv(b, b));
  }
  const links = [...at.values()].map((l) => { l.times = unite(l.times); return { ...l, pieces: unweightedPieces(l.times) }; });
  return like(S, { times: new Map([...times].map(([v, ts]) => [v, unite(ts)])), links, weighted: false });
}

/**
 * Kök r'nin yol ağacı: r'den her (t,v) ∈ W' öğesine tek yol vardır ve bu yol S'de de en iyisidir.
 * kind: 'foremost' (çağlayan), 'shortest', 'fastest'. { stream, reached, covered } döner;
 * reached erişilebilen, covered ağaçta yer alan düğüm sayısıdır.
 * En kısa ve en hızlı ağaçta düğüm, yolunun en iyi olduğu zamanlarda yer alır. En hızlı yolların
 * hepsini tek ağaçta tutmak her akışta olanaklı değildir; sığmayan düğümler dışarıda kalır.
 */
export function pathTree(S, r, kind = 'foremost') {
  const reached = new Set(reachable(S, r).map((x) => x.id)).size;
  const stream = kind === 'foremost' ? cascade(S, r) : { shortest: shortestTree, fastest: fastestTree }[kind](S, r);
  return { stream, reached, covered: S.V.filter((v) => stream.times.get(v).length).length };
}

const rootSeg = (G, [alpha, u]) => {
  const s = segAt(G, String(u), Number(alpha));
  if (s === undefined) throw new Error(`"${u}" düğümü ${alpha} anında mevcut değil`);
  return s;
};
/** İki parça arasında beklenerek geçilemez mi? */
const apart = (S, x, y) => (x.b > y.b ? apart(S, y, x) : y.b - x.e > (S.discrete ? 1 : 0));

function shortestTree(S, r) {
  const G = pathGraph(S), s = rootSeg(G, r), best = layers(G, s, Number(r[0]));
  // Her durağın en az atlamalı katmanı sonuna kadar, ara katmanlar yalnız gereken son kalkışa kadar tutulur.
  const need = new Map();
  best.forEach((L, i) => { if (L) need.set(L[0], G.segs[i].e); });
  for (const L of best.flatMap((x) => (x ? [x[0]] : []))) for (let x = L; x.prev; x = x.prev) if ((need.get(x.prev) ?? -Infinity) < x.t) need.set(x.prev, x.t);
  const parts = new Map([...need].map(([L, e]) => [L, { seg: L.seg, b: L.arr, e, from: L.prev?.seg, L }]));
  const kept = [];
  // Ayrık zamanda bitişik iki parça tek mevcudiyet sayılır ve ikinci bir yol doğurur; sonraki parça bırakılır.
  for (const p of [...parts.values()].sort((a, b) => a.L.h - b.L.h || a.b - b.b)) {
    if (p.L.prev && !parts.get(p.L.prev).in) continue;
    if (kept.some((q) => q.seg === p.seg && !apart(S, p, q))) continue;
    p.in = true; kept.push(p);
  }
  return treeStream(G, kept);
}

function fastestTree(S, r) {
  const G = pathGraph(S), s = rootSeg(G, r), alpha = Number(r[0]), end = G.segs[s].e;
  const starts = [...new Set([alpha, ...G.cuts.filter((c) => c > alpha && c <= end)])];
  const runs = starts.map((a) => ({ a, L: layers(G, s, a).map((x) => x && x[x.length - 1]) }));
  /** r'den (t, durak) öğesine gecikme. */
  const latency = (seg, t) => (seg === s ? 0 : runs.reduce((m, { a, L }) => (L[seg] && L[seg].arr <= t ? Math.min(m, L[seg].arr - a) : m), Infinity));
  const placed = G.segs.map(() => []);
  placed[s].push({ seg: s, b: alpha, e: end, a: null });
  const goals = G.segs.flatMap((x, i) => {
    const lat = latency(i, x.e);
    return i === s || lat === Infinity ? [] : [{ i, lat, ways: runs.filter(({ a, L }) => L[i] && eq(L[i].arr - a, lat)).map(({ a, L }) => ({ a, L: L[i] })).sort((p, q) => p.L.h - q.L.h || p.L.arr - q.L.arr) }];
  }).sort((p, q) => p.ways[0].L.h - q.ways[0].L.h || p.lat - q.lat);
  /** Yolu ağaca ekler; ağacı ya da en hızlı olma koşulunu bozuyorsa hiçbir şeyi değiştirmez. */
  const graft = ({ i }, { a, L }) => {
    const hops = [];
    for (let x = L; x.prev; x = x.prev) hops.push(x);
    let need = { seg: i, b: L.arr, e: L.arr }, from = null;
    const add = [], grow = [];
    for (const x of hops) {
      const P = x.prev.seg;
      const hit = placed[need.seg].filter((q) => !apart(S, need, q));
      if (hit.length) {
        const q = hit[0];
        if (hit.length > 1 || q.a !== a || q.b > need.b) return false;
        grow.push([q, Math.max(q.e, need.e)]); from = q; break;
      }
      if (!eq(latency(need.seg, need.e), need.b - a)) return false;
      add.push({ ...need, a, from: P });
      need = { seg: P, b: x.prev.arr, e: x.t };
      if (P === s) { from = placed[s][0]; break; }
    }
    if (!from) return false;
    for (const [q, e] of grow) {
      if (placed[q.seg].some((o) => o !== q && !apart(S, { ...q, e }, o)) || !eq(latency(q.seg, e), q.b - a)) return false;
    }
    for (const [q, e] of grow) q.e = e;
    for (const p of add) placed[p.seg].push(p);
    return true;
  };
  for (const g of goals) g.ways.some((w) => graft(g, w));
  // Yollar yerleştikten sonra her durağın son parçası, yolu hâlâ en hızlıysa durağın sonuna uzar.
  placed.forEach((ps, i) => {
    const q = ps.sort((x, y) => x.b - y.b)[ps.length - 1];
    if (q && i !== s && eq(latency(i, G.segs[i].e), q.b - q.a)) q.e = G.segs[i].e;
  });
  return treeStream(G, placed.flat());
}

/** S, r kökünden bir ağaç mı: W'nin her öğesine r'den tek basit yol var mı ([1] bölüm 16). */
export function isTree(S, r) {
  const { G, arr, prev } = foremostTree(S, r);
  if (G.segs.some((x, i) => arr[i] !== x.b)) return false;
  const above = (x, y) => { for (let i = x; i !== undefined; i = prev[i]) if (i === y) return true; return false; };
  // Ağaçtaki tek anlık giriş ya da ataya dönüş dışındaki her geçiş ikinci bir basit yol verir.
  return G.segs.every((x, i) => x.arcs.every((a) => above(i, a.to) || (prev[a.to] === i && a.b === a.e && a.b === G.segs[a.to].b)));
}

/** S güçlü bağlı mı: α ≤ ω olan her (α,u), (ω,v) ∈ W için yol var mı. */
export function isStronglyConnected(S) {
  const G = pathGraph(S);
  return G.segs.every((src, si) => startClasses(G, si).every(({ x, strict }) => {
    const best = layers(G, si, x, { strict });
    return G.segs.every((d, j) => d.e < x || (strict && d.e === x) || (best[j] && best[j][best[j].length - 1].arr <= Math.max(x, d.b)));
  }));
}

/**
 * C_t(v) = Σ_u ∫ ds / c_t(v,(s,u)).
 * cost 'distance': en kısa öncü yolun uzunluğu; 'time': erişme süresi + γ·uzunluk.
 * Maliyeti 0 olan terimler (kaynağın kendisi, γ=0'da aynı an) tanım gereği dışarıda.
 */
export function closeness(S, v, t, { cost = 'distance', gamma = 0 } = {}) {
  const G = pathGraph(S), s = segAt(G, String(v), t);
  if (s === undefined) return 0;
  let sum = 0;
  layers(G, s, t).forEach((L, i) => {
    if (!L || i === s) return;
    const x = L[L.length - 1], c = cost === 'time' ? x.arr - t + gamma * x.h : x.h;
    if (c > 0) sum += (G.segs[i].e - x.arr + (S.discrete ? 1 : 0)) / c;
  });
  return sum;
}
export { has, measure };
