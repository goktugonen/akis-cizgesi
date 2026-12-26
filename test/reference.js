// Bağımsız, kaba kuvvet başvuru hesabı: yalnız ayrık zaman.
// Her ölçü makaledeki küme tek tek sayılarak bulunur; src/ hiç kullanılmaz.
//   [1] Latapy, Viard, Magnien 2018 (Stream graphs and link streams ...)
//   [2] Latapy, Magnien, Viard 2021 (Weighted, Bipartite, or Directed ...)

export const range = (b, e) => Array.from({ length: Math.max(0, e - b + 1) }, (_, i) => b + i);
const sum = (xs, f = (x) => x) => xs.reduce((s, x) => s + f(x), 0);
export const div = (a, b) => (b === 0 ? 0 : a / b);
const inter = (A, B) => [...A].filter((x) => B.has(x));
const union = (A, B) => new Set([...A, ...B]);

export function subsets(xs) {
  let out = [[]];
  for (const x of xs) out = out.concat(out.map((s) => [...s, x]));
  return out;
}

export function intervals(points) {
  const out = [];
  for (const t of [...points].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] === t - 1) last[1] = t;
    else out.push([t, t]);
  }
  return out;
}

/* ---------------------------------------------------------------- model */

export function model(spec) {
  const Ts = Array.isArray(spec.T[0]) ? spec.T : [spec.T];
  const T = Ts.flatMap(([b, e]) => range(b, e));
  const directed = !!spec.directed;
  const V = spec.nodes.map((n) => n.id);
  const side = new Map(spec.nodes.map((n) => [n.id, n.side]));
  const Tv = new Map(spec.nodes.map((n) => [
    n.id,
    new Set(n.times ? n.times.flatMap(([b, e]) => range(b, e)).filter((t) => T.includes(t)) : T),
  ]));
  const M = { T, V, side, Tv, directed, E: new Map() };
  for (const l of spec.links) {
    const key = linkKey(M, l.u, l.v);
    if (!M.E.has(key)) M.E.set(key, new Map());
    const times = M.E.get(key);
    for (const iv of l.times) {
      const [b, e] = iv;
      const w = iv.length > 2 ? iv[2] : (l.weight ?? 1);
      for (const t of range(b, e)) {
        if (Tv.get(l.u).has(t) && Tv.get(l.v).has(t)) times.set(t, (times.get(t) ?? 0) + w);
      }
    }
  }
  return M;
}

export const linkKey = (M, u, v) => (M.directed || u < v ? `${u}>${v}` : `${v}>${u}`);
export const has = (M, t, u, v) => !!M.E.get(linkKey(M, u, v))?.has(t);
export const weight = (M, t, u, v) => M.E.get(linkKey(M, u, v))?.get(t) ?? 0;
export const present = (M, t, v) => M.Tv.get(v).has(t);
export const Tuv = (M, u, v) => new Set(M.E.get(linkKey(M, u, v))?.keys() ?? []);
export const Vt = (M, t) => M.V.filter((v) => present(M, t, v));
export const W = (M) => M.T.flatMap((t) => Vt(M, t).map((v) => [t, v]));
export const pairs = (V) => V.flatMap((u, i) => V.slice(i + 1).map((v) => [u, v])); // V ⊗ V
export const Et = (M, t) => (M.directed
  ? M.V.flatMap((u) => M.V.filter((v) => has(M, t, u, v)).map((v) => [u, v]))
  : pairs(M.V).filter(([u, v]) => has(M, t, u, v)));
export const sizeW = (M) => W(M).length;
export const sizeE = (M) => sum(M.T, (t) => Et(M, t).length);
// (t, a, b, c, ...) için düğüm dizileri: ardışık düğümler t anında bağlı, hepsi farklı
function walks(M, t, k) {
  let out = M.V.map((v) => [v]);
  for (let i = 1; i < k; i++) {
    out = out.flatMap((p) => M.V
      .filter((v) => !p.includes(v) && has(M, t, p[i - 1], v))
      .map((v) => [...p, v]));
  }
  return out;
}

/* ---------------------------------------------------- anlık ve genel ölçüler */

const neighbours = (M, t, v) => M.V.filter((u) => u !== v && has(M, t, v, u));

// bağlı üçlüler (t sabit): merkezde v, sıralı (u, v, w)
const triplets = (M, t, v) => neighbours(M, t, v).flatMap((u) => neighbours(M, t, v)
  .filter((w) => w !== u).map((w) => [u, w]));

function trAt(M, t, centres) {
  let all = 0;
  let closed = 0;
  for (const v of centres) {
    for (const [u, w] of triplets(M, t, v)) {
      all++;
      if (has(M, t, u, w)) closed++;
    }
  }
  return [closed, all];
}

export function instant(M, t) {
  const nodes = Vt(M, t);
  const links = Et(M, t);
  const degree = new Map(M.V.map((v) => [v, neighbours(M, t, v).length]));
  const ccv = new Map(M.V.map((v) => [v, div(...trAt(M, t, [v]))]));
  const sumCc = sum(nodes, (v) => ccv.get(v));
  return {
    nodes,
    links,
    k: div(nodes.length, M.V.length),
    l: div(links.length, pairs(M.V).length),
    d: div(sum(M.V, (v) => degree.get(v)), M.V.length),
    dExp: div(sum(nodes, (v) => degree.get(v)), nodes.length),
    density: div(links.length, pairs(nodes).length),
    cc: div(...trAt(M, t, M.V)),
    ccMeanPresent: div(sumCc, nodes.length),
    ccMeanAll: div(sumCc, M.V.length),
    degree,
    ccv,
  };
}

const degreeOf = (M, v) => div(sum(M.V.filter((u) => u !== v), (u) => Tuv(M, u, v).size), M.T.length);

function ccNode(M, v) {
  let num = 0;
  let den = 0;
  for (const [u, w] of pairs(M.V.filter((x) => x !== v))) {
    for (const t of M.T) {
      if (has(M, t, v, u) && has(M, t, v, w)) {
        den++;
        if (has(M, t, u, w)) num++;
      }
    }
  }
  return div(num, den);
}

export function metrics(M) {
  const { T, V, Tv } = M;
  const w = sizeW(M);
  const e = sizeE(M);
  const copresence = sum(pairs(V), ([u, v]) => inter(Tv.get(u), Tv.get(v)).length);
  const at = new Map(T.map((t) => [t, instant(M, t)]));
  const times = W(M).map(([t]) => t);
  const span = times.length ? range(Math.min(...times), Math.max(...times)).filter((t) => T.includes(t)) : [];
  const appearing = V.filter((v) => Tv.get(v).size > 0);
  const closed = sum(T, (t) => trAt(M, t, V)[0]);
  const open = sum(T, (t) => trAt(M, t, V)[1]);
  const isLinkStream = V.every((v) => Tv.get(v).size === T.length);
  return {
    cov: div(w, T.length * V.length),
    n: div(w, T.length),
    m: div(e, T.length),
    k: div(w, V.length),
    l: div(e, pairs(V).length),
    uniformity: div(copresence, sum(pairs(V), ([u, v]) => union(Tv.get(u), Tv.get(v)).size)),
    compactness: div(w, span.length * appearing.length),
    density: div(e, copresence),
    dV: sum(V, (v) => div(Tv.get(v).size, w) * degreeOf(M, v)),
    dT: sum(T, (t) => div(at.get(t).nodes.length, w) * at.get(t).d),
    dS: div(sum(V, (v) => degreeOf(M, v)), V.length),
    dSExp: div(sum(W(M), ([t, v]) => at.get(t).degree.get(v)), w),
    ccV: sum(V, (v) => div(Tv.get(v).size, w) * ccNode(M, v)),
    ccT: sum(T, (t) => div(at.get(t).nodes.length, w) * at.get(t).cc),
    ccS: div(sum(T, (t) => sum(V, (v) => at.get(t).ccv.get(v))), T.length * V.length),
    tr: div(closed, open),
    sizeT: T.length,
    sizeW: w,
    sizeE: e,
    isLinkStream,
    isGraphEquivalent: isLinkStream && pairs(V).every(([u, v]) => [0, T.length].includes(Tuv(M, u, v).size)),
  };
}

export function nodeMetrics(M) {
  return new Map(M.V.map((v) => {
    const others = M.V.filter((u) => u !== v);
    const links = sum(others, (u) => Tuv(M, u, v).size);
    const ccSum = sum(M.T, (t) => instant(M, t).ccv.get(v));
    return [v, {
      n: div(M.Tv.get(v).size, M.T.length),
      presence: M.Tv.get(v).size,
      density: div(links, sum(others, (u) => inter(M.Tv.get(u), M.Tv.get(v)).length)),
      degree: degreeOf(M, v),
      expDegree: div(links, M.Tv.get(v).size),
      cc: ccNode(M, v),
      ccMeanPresent: div(ccSum, M.Tv.get(v).size),
      ccMeanAll: div(ccSum, M.T.length),
    }];
  }));
}

export function pairMetrics(M, u, v) {
  const both = inter(M.Tv.get(u), M.Tv.get(v)).length;
  return {
    m: div(Tuv(M, u, v).size, M.T.length),
    presence: Tuv(M, u, v).size,
    density: div(Tuv(M, u, v).size, both),
    uniformity: div(both, union(M.Tv.get(u), M.Tv.get(v)).size),
  };
}

/* ------------------------------------------------------- akış dönüşümleri */

// Noktalardan yeni akış: present(t,v), linked(t,u,v) -> ağırlık (0 = yok)
export function build(T, ids, isPresent, linked, { directed = false, side } = {}) {
  const M = {
    T: [...T],
    V: [...ids],
    directed,
    side: side ?? new Map(),
    Tv: new Map(ids.map((v) => [v, new Set(T.filter((t) => isPresent(t, v)))])),
    E: new Map(),
  };
  for (const u of ids) {
    for (const v of ids) {
      if (!directed && !(u < v)) continue;
      const times = new Map();
      for (const t of T) {
        if (!M.Tv.get(u).has(t) || !M.Tv.get(v).has(t)) continue;
        const w = linked(t, u, v);
        if (w) times.set(t, Number(w));
      }
      if (times.size) M.E.set(linkKey(M, u, v), times);
    }
  }
  return M;
}

export const clusterHas = (C, t, v) => !!C[v]?.some(([b, e]) => b <= t && t <= e);

export function subStream(M, { nodes, time, cluster }) {
  const T = time ? M.T.filter((t) => time[0] <= t && t <= time[1]) : M.T;
  return build(T, nodes ?? M.V, (t, v) => present(M, t, v) && (!cluster || clusterHas(cluster, t, v)),
    (t, u, v) => weight(M, t, u, v), M);
}

export function intersect(A, B) {
  const T = A.T.filter((t) => B.T.includes(t));
  const V = A.V.filter((v) => B.V.includes(v));
  return build(T, V, (t, v) => present(A, t, v) && present(B, t, v),
    (t, u, v) => has(A, t, u, v) && has(B, t, u, v), A);
}

export function unite(A, B) {
  const T = [...union(A.T, B.T)].sort((a, b) => a - b);
  const V = [...union(A.V, B.V)];
  const p = (S, t, v) => S.V.includes(v) && present(S, t, v);
  const l = (S, t, u, v) => S.V.includes(u) && S.V.includes(v) && has(S, t, u, v);
  return build(T, V, (t, v) => p(A, t, v) || p(B, t, v), (t, u, v) => l(A, t, u, v) || l(B, t, u, v), A);
}

export function quotientStream(M, F) {
  const ids = Object.keys(F);
  const members = (t, i) => M.V.filter((v) => clusterHas(F[i], t, v));
  return build(M.T, ids, (t, i) => members(t, i).length > 0,
    (t, i, j) => members(t, i).some((u) => members(t, j).some((v) => u !== v && has(M, t, u, v))));
}

export function lineStream(M) {
  const nodes = pairs([...M.V].sort()).filter(([u, v]) => Tuv(M, u, v).size);
  const id = new Map(nodes.map(([u, v]) => [`${u}–${v}`, [u, v]]));
  return build(M.T, [...id.keys()], (t, a) => has(M, t, ...id.get(a)),
    (t, a, b) => id.get(a).some((x) => id.get(b).includes(x)));
}

// [1] §19: T_Δ = [α+Δ/2, ω−Δ/2] ∩ ℕ, |t'−t| ≤ Δ/2
export function deltaStream(M, D, { weighted = false } = {}) {
  const alpha = Math.min(...M.T);
  const omega = Math.max(...M.T);
  const T = M.T.filter((t) => t >= alpha + D / 2 && t <= omega - D / 2);
  const window = (t) => M.T.filter((s) => Math.abs(s - t) <= D / 2);
  return build(T, M.V, (t, v) => window(t).some((s) => present(M, s, v)), (t, u, v) => {
    const c = window(t).filter((s) => has(M, s, u, v)).length;
    return weighted ? c : c > 0;
  }, M);
}

export const thresholdStream = (M, tau) => build(M.T, M.V, (t, v) => present(M, t, v),
  (t, u, v) => (has(M, t, u, v) && weight(M, t, u, v) >= tau ? weight(M, t, u, v) : 0), M);

export const undirectedView = (M) => build(M.T, M.V, (t, v) => present(M, t, v),
  (t, u, v) => has(M, t, u, v) || has(M, t, v, u));

/* ------------------------------------------ kümeler, klikler, çekirdekler */

export function isClique(M, C) {
  return M.T.every((t) => pairs(M.V.filter((v) => clusterHas(C, t, v))).every(([u, v]) => has(M, t, u, v)));
}

export function maximalCliques(M) {
  const all = [];
  for (const nodes of subsets(M.V).filter((s) => s.length >= 2)) {
    for (const b of M.T) {
      for (const e of M.T) {
        if (e < b) continue;
        const ok = range(b, e).every((t) => M.T.includes(t) && pairs(nodes).every(([u, v]) => has(M, t, u, v)));
        if (ok) all.push({ nodes, b, e });
      }
    }
  }
  return all.filter((c) => !all.some((d) => d !== c && d.b <= c.b && c.e <= d.e
    && c.nodes.every((v) => d.nodes.includes(v))));
}

export function clusterDegrees(M, C) {
  const inC = (t, v) => present(M, t, v) && clusterHas(C, t, v);
  const neighbourhood = new Set();
  const nodes = new Map();
  let weighted = 0;
  let size = 0;
  for (const v of M.V) {
    const int = new Set();
    const ext = new Set();
    let tv = 0;
    for (const t of M.T) {
      if (!inC(t, v)) continue;
      tv++;
      for (const u of neighbours(M, t, v)) {
        neighbourhood.add(`${t}|${u}`);
        (inC(t, u) ? int : ext).add(`${t}|${u}`);
      }
    }
    nodes.set(v, { int: div(int.size, M.T.length), ext: div(ext.size, M.T.length) });
    weighted += tv * nodes.get(v).int;
    size += tv;
  }
  const inside = [...neighbourhood].filter((x) => {
    const [t, u] = x.split('|');
    return inC(Number(t), u);
  }).length;
  return {
    internal: div(inside, M.T.length),
    external: div(neighbourhood.size - inside, M.T.length),
    avg: div(weighted, size),
    nodes,
  };
}

// Σ_{(i,j)} Σ_{u≠v} |T^i_u ∩ T^j_v ∩ Tuv| / |T^i_u ∩ T^j_v|
function familyRatio(M, families) {
  let num = 0;
  let den = 0;
  for (const [ci, cj] of families) {
    for (const u of M.V) {
      for (const v of M.V) {
        if (u === v) continue;
        for (const t of M.T) {
          if (ci(t, u) && cj(t, v)) {
            den++;
            if (has(M, t, u, v)) num++;
          }
        }
      }
    }
  }
  return div(num, den);
}

const member = (M, C) => (t, v) => present(M, t, v) && clusterHas(C, t, v);

export function familyDensities(M, F) {
  const cs = Object.values(F).map((C) => member(M, C));
  return {
    intra: familyRatio(M, cs.map((c) => [c, c])),
    inter: familyRatio(M, cs.flatMap((a, i) => cs.filter((_, j) => i !== j).map((b) => [a, b]))),
  };
}

export function externalDensity(M, C) {
  const inside = member(M, C);
  const outside = (t, v) => present(M, t, v) && !clusterHas(C, t, v);
  return familyRatio(M, [[inside, outside], [outside, inside]]);
}

// k-çekirdek: derecesi < k olan zamansal düğümleri yinelemeli sil (her t ayrı)
export function kCorePoints(M, k) {
  const out = new Set();
  for (const t of M.T) {
    let C = Vt(M, t);
    for (;;) {
      const next = C.filter((v) => C.filter((u) => u !== v && has(M, t, u, v)).length >= k);
      if (next.length === C.length) break;
      C = next;
    }
    for (const v of C) out.add(`${t}|${v}`);
  }
  return out;
}

export function coreNumbers(M) {
  const out = new Map();
  for (let k = 0; k < M.V.length; k++) {
    for (const x of kCorePoints(M, k)) out.set(x, k);
  }
  return out;
}

/* ------------------------------------------------------------ bağlantılılık */

// G_t'nin bağlı bileşenleri
export function componentsAt(M, t) {
  let comps = Vt(M, t).map((v) => [v]);
  for (const [u, v] of Et(M, t)) {
    const a = comps.find((c) => c.includes(u));
    const b = comps.find((c) => c.includes(v));
    if (a !== b) comps = [...comps.filter((c) => c !== a && c !== b), [...a, ...b]];
  }
  return comps;
}

// zayıf bileşenler: her biri "t|v" noktaları kümesi
export function weakComponents(M) {
  const points = W(M).map(([t, v]) => `${t}|${v}`);
  const parent = new Map(points.map((p) => [p, p]));
  const find = (p) => (parent.get(p) === p ? p : find(parent.get(p)));
  const join = (a, b) => parent.set(find(a), find(b));
  for (const [t, v] of W(M)) {
    if (M.T.includes(t + 1) && present(M, t + 1, v)) join(`${t}|${v}`, `${t + 1}|${v}`);
    for (const u of M.V) if (u !== v && (has(M, t, u, v) || has(M, t, v, u))) join(`${t}|${v}`, `${t}|${u}`);
  }
  const groups = new Map();
  for (const p of points) {
    const r = find(p);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(p);
  }
  return [...groups.values()];
}

export function strongComponents(M) {
  const out = [];
  const comps = new Map(M.T.map((t) => [t, componentsAt(M, t).map((c) => [...c].sort().join())]));
  for (const key of new Set([...comps.values()].flat())) {
    for (const [b, e] of intervals(M.T.filter((t) => comps.get(t).includes(key)))) {
      out.push({ nodes: key.split(','), b, e });
    }
  }
  return out;
}

export function reachabilityStream(M) {
  return build(M.T, M.V, (t, v) => present(M, t, v),
    (t, u, v) => componentsAt(M, t).some((c) => c.includes(u) && c.includes(v)));
}

/* --------------------------------------------------------------------- yollar */

// y düğümü [a,b] boyunca kesintisiz mevcut mu?
export const stays = (M, y, a, b) => a <= b && range(a, b).every((t) => M.T.includes(t) && present(M, t, y));

const linkThrough = (M, t, u, v, gamma) => range(t, t + gamma).every((s) => has(M, s, u, v));

// (α,u)'dan çıkan bütün çevrimsiz, boş olmayan yollar
const cache = new WeakMap();
export function pathsFrom(M, alpha, u, gamma = 0) {
  if (!cache.has(M)) cache.set(M, new Map());
  const key = `${alpha}|${u}|${gamma}`;
  const memo = cache.get(M);
  if (memo.has(key)) return memo.get(key);
  const out = [];
  const hops = [];
  const arrivals = new Map([[u, [alpha]]]);
  const extend = (x, since, ready) => {
    // x'e `since` anında varıldı; sonraki atlama en erken `ready`
    for (const t of M.T) {
      if (t < ready || !stays(M, x, since, t)) continue;
      for (const y of M.V) {
        if (y === x || !linkThrough(M, t, x, y, gamma)) continue;
        const seen = arrivals.get(y) ?? [];
        if (seen.some((a) => stays(M, y, a, t))) continue; // çevrim
        hops.push({ t, u: x, v: y });
        out.push({ hops: [...hops], end: y, start: hops[0].t, last: t, arrival: t + gamma, length: hops.length });
        arrivals.set(y, [...seen, t]);
        extend(y, t, t + gamma);
        arrivals.set(y, seen);
        hops.pop();
      }
    }
  };
  if (present(M, alpha, u)) extend(u, alpha, alpha);
  memo.set(key, out);
  return out;
}

// (α,u) → (ω,v) yolları; boş yol: length 0
export function paths(M, [alpha, u], [omega, v], gamma = 0) {
  const out = pathsFrom(M, alpha, u, gamma)
    .filter((p) => p.end === v && p.arrival <= omega && stays(M, v, p.last, omega));
  if (u === v && stays(M, u, alpha, omega)) {
    out.push({ hops: [], start: alpha, arrival: alpha, length: 0 });
  }
  return out;
}

export const duration = (p) => (p.length ? p.arrival - p.start : 0);
const minBy = (ps, f) => {
  const m = Math.min(...ps.map(f));
  return ps.filter((p) => f(p) === m);
};

// Her ölçüt için eniyi değerler; yol yoksa null
export function optimal(M, from, to, gamma = 0) {
  const ps = paths(M, from, to, gamma);
  if (!ps.length) return null;
  const short = minBy(ps, (p) => p.length);
  const fast = minBy(ps, duration);
  return {
    foremostPath: { arrival: Math.min(...ps.map((p) => p.arrival)) },
    shortestPath: { length: short[0].length },
    fastestPath: { duration: duration(fast[0]) },
    shortestFastestPath: { duration: duration(fast[0]), length: minBy(fast, (p) => p.length)[0].length },
    fastestShortestPath: { length: short[0].length, duration: duration(minBy(short, duration)[0]) },
  };
}

// Verilen atlama dizisi geçerli bir yol mu?
export function isPath(M, [alpha, u], [omega, v], hops, gamma = 0) {
  if (!hops.length) return u === v && stays(M, u, alpha, omega);
  let at = u;
  let since = alpha;
  let ready = alpha;
  for (const h of hops) {
    if (h.u !== at || h.t < ready || !stays(M, at, since, h.t) || !linkThrough(M, h.t, h.u, h.v, gamma)) return false;
    at = h.v;
    since = h.t;
    ready = h.t + gamma;
  }
  return at === v && ready <= omega && stays(M, v, since, omega);
}

export function reachable(M, [alpha, u]) {
  return new Set(W(M)
    .filter(([t, v]) => t >= alpha && paths(M, [alpha, u], [t, v]).length)
    .map(([t, v]) => `${t}|${v}`));
}

export function isStronglyConnected(M) {
  return W(M).every(([a, u]) => {
    const R = reachable(M, [a, u]);
    return W(M).filter(([t]) => t >= a).every(([t, v]) => R.has(`${t}|${v}`));
  });
}

// distance/latency: düğüm çifti başına en küçük değer. diameter/lapse/floodTime:
// bütün (α,u)→(ω,v) zamansal düğüm çiftleri üzerinde en büyük sonlu değer ([1] §14).
export function pathSummary(M) {
  const distance = new Map(M.V.map((u) => [u, new Map(M.V.map((v) => [v, Infinity]))]));
  const latency = new Map(M.V.map((u) => [u, new Map(M.V.map((v) => [v, Infinity]))]));
  let diameter = 0;
  let lapse = 0;
  let floodTime = 0;
  for (const [a, u] of W(M)) {
    for (const [w, v] of W(M)) {
      const o = w >= a ? optimal(M, [a, u], [w, v]) : null;
      if (!o) continue;
      const d = o.shortestPath.length;
      const l = o.fastestPath.duration;
      distance.get(u).set(v, Math.min(distance.get(u).get(v), d));
      latency.get(u).set(v, Math.min(latency.get(u).get(v), l));
      diameter = Math.max(diameter, d);
      lapse = Math.max(lapse, l);
      const empty = u === v && stays(M, u, a, w);
      floodTime = Math.max(floodTime, empty ? 0 : o.foremostPath.arrival - a);
    }
  }
  return { distance, latency, diameter, lapse, floodTime };
}

export function closeness(M, v, t, { cost = 'distance', gamma = 0 } = {}) {
  let total = 0;
  for (const [s, u] of W(M)) {
    if (s < t || (u === v && stays(M, v, t, s))) continue;
    const ps = paths(M, [t, v], [s, u]);
    if (!ps.length) continue;
    const first = minBy(ps, (p) => p.arrival);
    const length = minBy(first, (p) => p.length)[0].length;
    const c = cost === 'distance' ? length : first[0].arrival - t + gamma * length;
    if (c !== 0) total += 1 / c;
  }
  return total;
}

// yolun içerdiği zamansal düğümler
export function involved(p) {
  const out = new Set();
  if (!p.hops.length) return out;
  out.add(`${p.hops[0].t}|${p.hops[0].u}`);
  const last = p.hops[p.hops.length - 1];
  out.add(`${last.t}|${last.v}`);
  for (let i = 0; i + 1 < p.hops.length; i++) {
    for (const t of range(p.hops[i].t, p.hops[i + 1].t)) out.add(`${t}|${p.hops[i].v}`);
  }
  return out;
}

// [1] §17: bütün sıralı zamansal düğüm çiftleri. Kümeler "t|v" kümesi olarak verilir.
export function betweennessMany(M, clusters) {
  const totals = clusters.map(() => 0);
  for (const from of W(M)) {
    for (const to of W(M)) {
      if (to[0] < from[0]) continue;
      const ps = paths(M, from, to);
      if (!ps.length) continue;
      const best = minBy(minBy(ps, duration), (p) => p.length).map(involved);
      clusters.forEach((X, i) => {
        totals[i] += best.filter((s) => [...s].some((x) => X.has(x))).length / best.length;
      });
    }
  }
  return totals;
}

/* ------------------------------------------------------------ ağırlıklı [2] §2 */

const valueOf = {
  product: (a, b) => a * b,
  mean: (a, b) => (a + b) / 2,
  geometric: (a, b) => Math.sqrt(a * b),
  max: Math.max,
  min: Math.min,
};

// 'product': makaledeki formül (payda iki, pay üç ağırlık); ötekiler Opsahl: iki ağırlık
function weightedCc(M, centres, kind) {
  let num = 0;
  let den = 0;
  for (const t of M.T) {
    for (const v of centres) {
      for (const [i, k] of triplets(M, t, v)) {
        const value = valueOf[kind](weight(M, t, i, v), weight(M, t, v, k));
        den += value;
        if (has(M, t, i, k)) num += kind === 'product' ? value * weight(M, t, i, k) : value;
      }
    }
  }
  return div(num, den);
}

const byKind = (f) => Object.fromEntries(Object.keys(valueOf).map((k) => [k, f(k)]));

export function weightedMetrics(M) {
  const ws = [...M.E.values()].flatMap((m) => [...m.values()]);
  const total = sum(ws);
  const wMax = ws.length ? Math.max(...ws) : 0;
  const possible = M.T.length * pairs(M.V).length;
  return {
    wMin: ws.length ? Math.min(...ws) : 0,
    wMax,
    wMean: div(total, ws.length),
    densityMaxPresent: div(total, wMax * ws.length),
    densityMaxPossible: div(total, wMax * possible),
    densityCertainty: div(total, possible),
    tr: byKind((k) => weightedCc(M, M.V, k)),
  };
}

export function weightedNode(M) {
  return new Map(M.V.map((v) => {
    const others = M.V.filter((u) => u !== v);
    const strength = div(sum(M.T, (t) => sum(others, (u) => weight(M, t, u, v))), M.T.length);
    let barrat = 0;
    for (const t of M.T) {
      for (const [i, j] of triplets(M, t, v)) {
        if (has(M, t, i, j)) barrat += weight(M, t, v, i) + weight(M, t, v, j);
      }
    }
    const den = 2 * strength * (degreeOf(M, v) - 1);
    return [v, {
      strength,
      ccBarrat: den <= 1e-12 ? 0 : barrat / den / M.T.length,
      cc: byKind((k) => weightedCc(M, [v], k)),
    }];
  }));
}

/* ------------------------------------------------------------ iki parçalı [2] §3 */

const ofSide = (M, s) => M.V.filter((v) => M.side.get(v) === s);

export function bipartiteMetrics(M) {
  const top = ofSide(M, 'top');
  const bottom = ofSide(M, 'bottom');
  const time = (vs) => sum(vs, (v) => M.Tv.get(v).size);
  const avgDegree = (vs) => sum(vs, (v) => div(M.Tv.get(v).size, time(vs)) * degreeOf(M, v));
  let all = 0;
  let closed = 0;
  for (const t of M.T) {
    for (const [a, , , d] of walks(M, t, 4)) {
      all++;
      if (has(M, t, a, d)) closed++;
    }
  }
  return {
    nTop: div(time(top), M.T.length),
    nBottom: div(time(bottom), M.T.length),
    dTop: avgDegree(top),
    dBottom: avgDegree(bottom),
    density: div(sizeE(M), sum(top, (u) => sum(bottom, (v) => inter(M.Tv.get(u), M.Tv.get(v)).length))),
    tr: div(closed, all),
  };
}

export function bipartiteTr5(M) {
  let all = 0;
  let closed = 0;
  for (const t of M.T) {
    for (const p of walks(M, t, 5)) {
      all++;
      if (M.V.some((f) => !p.includes(f) && has(M, t, p[0], f) && has(M, t, p[4], f))) closed++;
    }
  }
  return div(closed, all);
}

export function projection(M, s, { weighted = false } = {}) {
  const common = (t, u, v) => M.V.filter((x) => has(M, t, u, x) && has(M, t, v, x)).length;
  return build(M.T, ofSide(M, s), (t, v) => present(M, t, v),
    (t, u, v) => (weighted ? common(t, u, v) : common(t, u, v) > 0));
}

const N = (M, v) => new Set(M.T.flatMap((t) => neighbours(M, t, v).map((u) => `${t}|${u}`)));

export const jaccard = (M, u, v) => div(inter(N(M, u), N(M, v)).length, union(N(M, u), N(M, v)).size);

export function jaccardAt(M, t, u, v) {
  const a = new Set(neighbours(M, t, u));
  const b = new Set(neighbours(M, t, v));
  return div(inter(a, b).length, union(a, b).size);
}

export function bipartiteNode(M) {
  return new Map(M.V.map((v) => {
    const second = new Set();
    for (const t of M.T) {
      for (const y of neighbours(M, t, v)) {
        for (const x of neighbours(M, t, y)) if (x !== v) second.add(`${t}|${x}`);
      }
    }
    const num = sum(M.V.filter((u) => u !== v), (u) => inter(M.Tv.get(u), M.Tv.get(v)).length * jaccard(M, u, v));
    let all = 0;
    let closed = 0;
    for (const t of M.T) {
      for (const [u, w] of triplets(M, t, v)) {
        all++;
        if (M.V.some((x) => x !== v && has(M, t, u, x) && has(M, t, w, x))) closed++;
      }
    }
    return [v, { ccJaccard: div(num, second.size), redundancy: div(closed, all) }];
  }));
}

export function ccStar(M) {
  return new Map(M.V.map((v) => {
    let all = 0;
    let closed = 0;
    for (const t of M.T) {
      // a-b-v-c-d, beşi de farklı
      for (const p of walks(M, t, 5).filter((q) => q[2] === v)) {
        all++;
        if (M.V.some((f) => !p.includes(f) && has(M, t, p[0], f) && has(M, t, p[4], f))) closed++;
      }
    }
    return [v, div(closed, all)];
  }));
}

/* ----------------------------------------------------------------- yönlü [2] §4 */

// yönlü küme yoğunluğu (döngüler dahil): inC(t,v)
function directedDensity(M, inC) {
  let num = 0;
  let den = 0;
  for (const t of M.T) {
    const C = M.V.filter((v) => inC(t, v));
    for (const u of C) {
      for (const v of C) {
        den++;
        if (has(M, t, u, v)) num++;
      }
    }
  }
  return div(num, den);
}

// (t,u,v,w) farklı, u→v→w; cyclic: w→u, transitive: u→w
function directedTr(M, centres) {
  let all = 0;
  let cyclic = 0;
  let transitive = 0;
  for (const t of M.T) {
    for (const [u, v, w] of walks(M, t, 3)) {
      if (!centres.includes(v)) continue;
      all++;
      if (has(M, t, w, u)) cyclic++;
      if (has(M, t, u, w)) transitive++;
    }
  }
  return { cyclic: div(cyclic, all), transitive: div(transitive, all) };
}

export function directedMetrics(M) {
  const arcs = M.T.flatMap((t) => Et(M, t).map(([u, v]) => [t, u, v]));
  const tr = directedTr(M, M.V);
  return {
    density: directedDensity(M, (t, v) => present(M, t, v)),
    loops: div(arcs.filter(([, u, v]) => u === v).length, sizeW(M)),
    symmetric: div(arcs.filter(([t, u, v]) => has(M, t, v, u)).length, arcs.length),
    trCyclic: tr.cyclic,
    trTransitive: tr.transitive,
  };
}

export function directedNode(M) {
  return new Map(M.V.map((v) => {
    const over = (f) => div(sum(M.T, (t) => sum(M.V, (u) => f(t, u))), M.T.length);
    const tr = directedTr(M, [v]);
    return [v, {
      dOut: over((t, u) => (has(M, t, v, u) ? 1 : 0)),
      dIn: over((t, u) => (has(M, t, u, v) ? 1 : 0)),
      sOut: over((t, u) => weight(M, t, v, u)),
      sIn: over((t, u) => weight(M, t, u, v)),
      ccOut: directedDensity(M, (t, x) => has(M, t, v, x)),
      ccIn: directedDensity(M, (t, x) => has(M, t, x, v)),
      ccCyclic: tr.cyclic,
      ccTransitive: tr.transitive,
    }];
  }));
}
