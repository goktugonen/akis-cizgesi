// Zaman cebiri. Her aralık iki "kesim" arasındadır: (t,0) = t'nin hemen öncesi,
// (t,1) = t'nin hemen sonrası. Böylece [1,3], [1,3[ ve ]1,3] tam olarak ayrılır:
//   [b,e] = (b,0)→(e,1)   [b,e[ = (b,0)→(e,0)   ]b,e] = (b,1)→(e,1)
// Ayrık zamanda [b,e] ⊂ ℕ, (b,0)→(e+1,0) olarak tutulur; ölçü yine uç farkıdır.

export const cmp = (t, s, t2, s2) => t - t2 || s - s2;
const less = (a, b) => cmp(a.b, a.bs, b.b, b.bs) || cmp(a.e, a.es, b.e, b.es);

export function makeIv(raw, discrete) {
  const [b, e] = raw;
  if (!(Number.isFinite(b) && Number.isFinite(e))) throw new Error(`Geçersiz aralık: [${b}, ${e}]`);
  if (e < b) throw new Error(`Aralığın sonu başından önce: [${b}, ${e}]`);
  if (discrete) {
    if (!Number.isInteger(b) || !Number.isInteger(e)) throw new Error(`Ayrık zamanda tam sayı gerekir: [${b}, ${e}]`);
    return { b, bs: 0, e: e + 1, es: 0 };
  }
  // Küme gösteriminde 3. ve 4. öğe açık uç işaretidir (true/false).
  const bs = raw[2] === true ? 1 : 0, es = raw[3] === true ? 0 : 1;
  return { b, bs, e, es };
}

export const isEmpty = (iv) => cmp(iv.b, iv.bs, iv.e, iv.es) >= 0;
export const len = (iv) => iv.e - iv.b;
export const measure = (ivs) => ivs.reduce((s, iv) => s + (iv.e - iv.b), 0);
/** Aralığın son anı (ayrık zamanda e-1). */
export const last = (iv, discrete) => (discrete ? iv.e - 1 : iv.e);

export function toRaw(iv, discrete) {
  if (discrete) return [iv.b, iv.e - 1];
  return iv.bs === 0 && iv.es === 1 ? [iv.b, iv.e] : [iv.b, iv.e, iv.bs === 1, iv.es === 0];
}

/** Birleşim: sıralı, ayrık, bitişikleri birleştirilmiş liste. */
export function unite(ivs) {
  const s = ivs.filter((x) => !isEmpty(x)).sort(less);
  const out = [];
  for (const x of s) {
    const p = out[out.length - 1];
    if (p && cmp(x.b, x.bs, p.e, p.es) <= 0) {
      if (cmp(x.e, x.es, p.e, p.es) > 0) { p.e = x.e; p.es = x.es; }
    } else out.push({ b: x.b, bs: x.bs, e: x.e, es: x.es });
  }
  return out;
}

const cut2 = (x, y) => {
  const lo = cmp(x.b, x.bs, y.b, y.bs) >= 0 ? x : y;
  const hi = cmp(x.e, x.es, y.e, y.es) <= 0 ? x : y;
  return { b: lo.b, bs: lo.bs, e: hi.e, es: hi.es };
};

/** İki sıralı ayrık listenin kesişimi. */
export function meet(A, B) {
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    const c = cut2(A[i], B[j]);
    if (!isEmpty(c)) out.push(c);
    if (cmp(A[i].e, A[i].es, B[j].e, B[j].es) < 0) i++; else j++;
  }
  return out;
}

/** A \ B */
export function minus(A, B) {
  const out = [];
  for (const a of A) {
    let b = a.b, bs = a.bs;
    for (const x of B) {
      if (cmp(x.e, x.es, b, bs) <= 0) continue;
      if (cmp(x.b, x.bs, a.e, a.es) >= 0) break;
      const piece = { b, bs, e: x.b, es: x.bs };
      if (!isEmpty(piece)) out.push(piece);
      b = x.e; bs = x.es;
    }
    const tail = { b, bs, e: a.e, es: a.es };
    if (!isEmpty(tail)) out.push(tail);
  }
  return out;
}

export const has = (ivs, t) => ivs.some((x) => cmp(x.b, x.bs, t, 0) <= 0 && cmp(t, 0, x.e, x.es) < 0);
export const find = (ivs, t) => ivs.find((x) => cmp(x.b, x.bs, t, 0) <= 0 && cmp(t, 0, x.e, x.es) < 0);

// ── Ağırlıklı parçalar: aralık boyunca doğrusal w0→w1 ─────────────────────

export function weightAt(p, t, discrete) {
  if (p.w0 === p.w1) return p.w0;
  const e = last(p, discrete);
  return e === p.b ? p.w0 : p.w0 + ((p.w1 - p.w0) * (t - p.b)) / (e - p.b);
}

/** Parçayı kesim aralığına kırpar, ağırlığı korur. */
export function clipPiece(p, iv, discrete) {
  const c = cut2(p, iv);
  if (isEmpty(c)) return null;
  c.w0 = weightAt(p, c.b, discrete);
  c.w1 = weightAt(p, last(c, discrete), discrete);
  return c;
}

export function clipPieces(ps, ivs, discrete) {
  const out = [];
  for (const p of ps) for (const iv of ivs) {
    const c = clipPiece(p, iv, discrete);
    if (c) out.push(c);
  }
  return out;
}

/** Üst üste binen parçaların ağırlıklarını toplayıp ayrık parçalara indirger.
 * exact: uçta değen kapalı aralıklar o anda gerçekten iki kez sayılır (komşu sayımı). */
export function sumPieces(ps, discrete, exact = false) {
  ps = ps.filter((p) => !isEmpty(p)).sort(less).map((p) => ({ ...p }));
  if (ps.length < 2) return ps;
  // Yalnız uç noktada değen iki parça ([1,3] ile [3,5]) üst üste binmiş sayılmaz.
  if (!discrete && !exact) {
    for (let i = 0; i + 1 < ps.length; i++) {
      const a = ps[i], c = ps[i + 1];
      if (a.es === 1 && c.bs === 0 && a.e === c.b && a.e > a.b && c.e > c.b) a.es = 0;
    }
  }
  const cuts = [];
  for (const p of ps) cuts.push([p.b, p.bs], [p.e, p.es]);
  cuts.sort((x, y) => cmp(x[0], x[1], y[0], y[1]));
  const out = [];
  let active = [], k = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [b, bs] = cuts[i], [e, es] = cuts[i + 1];
    if (cmp(b, bs, e, es) >= 0) continue;
    while (k < ps.length && cmp(ps[k].b, ps[k].bs, b, bs) <= 0) active.push(ps[k++]);
    active = active.filter((p) => cmp(p.e, p.es, b, bs) > 0);
    if (!active.length) continue;
    const q = { b, bs, e, es, w0: 0, w1: 0 };
    for (const p of active) { q.w0 += weightAt(p, b, discrete); q.w1 += weightAt(p, last(q, discrete), discrete); }
    const prev = out[out.length - 1];
    if (prev && prev.e === b && prev.es === bs && prev.w0 === prev.w1 && q.w0 === q.w1 && prev.w0 === q.w0) { prev.e = e; prev.es = es; }
    else out.push(q);
  }
  return out;
}
