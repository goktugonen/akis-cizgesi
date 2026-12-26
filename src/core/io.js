// Tablo (CSV/TSV/boşluk ayraçlı, Excel) okuma-yazma. Tablo türlerinin sözlüğü: docs/tablo-sozlugu.md
import { makeIv, unite, meet, minus, toRaw, sumPieces, clipPieces } from './time.js';

const ALIAS = {
  u: ['u', 'source', 'kaynak', 'from', 'src', 'node1', 'dugum1', 'top', 'ust', 'kisi', 'person', 'sender', 'gonderen', 'i'],
  v: ['v', 'target', 'hedef', 'to', 'dst', 'node2', 'dugum2', 'bottom', 'alt', 'receiver', 'alan', 'j'],
  id: ['id', 'node', 'dugum', 'name', 'ad'],
  b: ['b', 'start', 'begin', 'baslangic', 'bas', 'ilk', 'ilk_tarih', 'first', 'first_date', 'start_date', 'baslangic_tarihi', 'giris', 'since'],
  e: ['e', 'end', 'stop', 'bitis', 'son', 'son_tarih', 'last', 'last_date', 'end_date', 'bitis_tarihi', 'cikis', 'until'],
  t: ['t', 'time', 'zaman', 'timestamp', 'tarih', 'date', 'an'],
  w: ['w', 'weight', 'agirlik', 'deger', 'value', 'strength'],
  side: ['side', 'taraf', 'type', 'tur', 'kind'],
  group: ['group', 'grup', 'kume', 'cluster', 'community'],
  label: ['label', 'etiket'],
};
export const norm = (s) => String(s).trim().toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[\s.-]+/g, '_');

export function splitTable(text) {
  text = text.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !/^\s*[#%]/.test(l));
  if (!lines.length) throw new Error('Dosya boş');
  // Her satırda bulunan ayraç; tırnaklı hücresi satıra bölünen dosyada en çok satırda bulunan.
  const seen = Object.fromEntries(['\t', ';', ','].map((d) => [d, lines.slice(0, 20).filter((l) => l.includes(d)).length])), all = Math.min(20, lines.length), most = Math.max(...Object.values(seen));
  const delim = ['\t', ';', ','].find((d) => seen[d] === all) || (most * 2 >= all || seen[','] ? ['\t', ';', ','].find((d) => seen[d] === most) : ' ');
  const rows = [];
  if (delim === ' ') for (const l of lines) rows.push(l.trim().split(/\s+/));
  else {
    let row = [], cell = '', q = false;
    const src = lines.join('\n');
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === delim) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    row.push(cell.trim()); rows.push(row);
  }
  return toTable(rows, delim);
}
/** Satır dizisi → tablo; ilk satırın başlık olup olmadığını anlar. */
export function toTable(rows, delim = null) {
  const known = new Set(Object.values(ALIAS).flat());
  const hits = rows[0].filter((c) => known.has(norm(c))).length, body = new Set(rows.slice(1, 200).flat());
  const named = rows.length > 1 && rows[0].some((c) => c.length > 1 && known.has(norm(c)) && !body.has(c));
  // İlk satırda hiç zaman yokken sonrakilerde varsa o satır başlıktır.
  const timey = (r) => r.some((c) => parseTime(c, true) !== null);
  const header = hits >= 2 || (!timey(rows[0]) && (named || (rows.length > 1 && timey(rows[1])))) ? rows.shift() : null;
  return { header, rows, delim, cols: Math.max(...rows.map((r) => r.length), header?.length || 0) };
}

const DAY = 86400000;
/** Sayı ya da tarih → {v, date}. Tarihler 1970-01-01'den beri geçen gündür. */
export function parseTime(s, quiet) {
  s = String(s).trim();
  if (/^[-+]?\d+([.,]\d+)?(e[-+]?\d+)?$/i.test(s)) return { v: Number(s.replace(',', '.')), date: false };
  let m, r;
  if ((m = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?Z?)?$/.exec(s))) r = [+m[1], +m[2], +(m[3] || 1), +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
  else if ((m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s))) r = [+m[3], +m[2], +m[1], 0, 0, 0];
  if (r) {
    const x = new Date(0);
    x.setUTCFullYear(r[0], r[1] - 1, r[2]);
    if (x.getUTCMonth() === r[1] - 1 && x.getUTCDate() === r[2] && r[3] < 25 && r[4] < 60) return { v: (x.getTime() + r[3] * 3600000 + r[4] * 60000 + r[5] * 1000) / DAY, date: true };
  }
  if (quiet) return null;
  throw new Error(`Zaman okunamadı: "${s}"`);
}
export const formatDate = (d) => {
  const x = new Date(Math.round(d * DAY)), iso = x.toISOString();
  return Number.isInteger(d) ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
};

/** Sütun rollerini tahmin eder. kind: 'links' {u,v,b,e,t,w}, 'nodes' {id,b,e,t,w,side,group,label}, 'time' {id,b,e,t}. */
export function guessRoles(tab, kind = 'links') {
  const want = { links: ['u', 'v', 'b', 'e', 't', 'w'], nodes: ['id', 'b', 'e', 't', 'w', 'side', 'group', 'label'], time: ['id', 'b', 'e', 't'] }[kind];
  const roles = {};
  if (tab.header) {
    const names = tab.header.map(norm), used = new Set();
    for (const r of want) {
      let i = -1;
      for (const a of ALIAS[r]) { i = names.findIndex((n, k) => n === a && !used.has(k)); if (i >= 0) break; }
      if (i >= 0) { roles[r] = i; used.add(i); }
    }
    if (roles.b !== undefined) delete roles.t;
    if (kind === 'links') for (const r of ['u', 'v']) if (roles[r] === undefined) { const i = names.findIndex((_, k) => !Object.values(roles).includes(k)); if (i >= 0) roles[r] = i; }
    if (kind === 'nodes' && roles.id === undefined) { const i = names.findIndex((_, k) => !Object.values(roles).includes(k)); if (i >= 0) roles.id = i; }
    return roles;
  }
  // Başlıksız: "t u v" ve "b e u v [w]" (Complex Networks ekibinin alışılmış biçimi), "u v b e [w]"
  const isT = Array.from({ length: tab.cols }, (_, i) => tab.rows.slice(0, 50).every((r) => r[i] === undefined || r[i] === '' || parseTime(r[i], true)));
  if (kind === 'nodes') return { id: 0, ...(tab.cols > 2 && isT[1] && isT[2] ? { b: 1, e: 2, ...(tab.cols > 3 && isT[3] ? { w: 3 } : {}) } : {}) };
  if (kind === 'time') return isT[0] ? (tab.cols > 1 ? { b: 0, e: 1 } : { t: 0 }) : { id: 0, b: 1, ...(tab.cols > 2 ? { e: 2 } : {}) };
  if (tab.cols === 2) return { u: 0, v: 1 };
  if (tab.cols === 3) return isT[0] ? { t: 0, u: 1, v: 2 } : { u: 0, v: 1, t: 2 };
  const back = isT[0] && isT[1] && !(isT[2] && isT[3] && tab.rows.slice(0, 50).some((r) => Number(r[0]) > Number(r[1])));
  return { ...(back ? { b: 0, e: 1, u: 2, v: 3 } : { u: 0, v: 1, b: 2, e: 3 }), ...(tab.cols > 4 ? { w: 4 } : {}) };
}

// ── Tablo türleri ─────────────────────────────────────────────────────────

const CODE = /(?:^|_)(b?)([du]?)(w?)(t?)(et|nt)$/;
/**
 * Tablo adı (sayfa ya da dosya adı) → { kind, bipartite, directed } ya da null.
 * Kodlar: NT, ET, TT, WT; önekler B (iki parçalı), D/U (yönlü/yönsüz), W (ağırlıklı), T (zamanlı).
 */
export function kindFromName(name) {
  const n = norm(name).replace(/[()]/g, '').replace(/_+$/, ''), m = CODE.exec(n);
  if (m) return { kind: m[5] === 'et' ? 'links' : 'nodes', ...(m[1] ? { bipartite: true } : {}), ...(m[2] ? { directed: m[2] === 'd' } : {}) };
  if (/(^|_)tt$/.test(n)) return { kind: 'time' };
  if (/(^|_)wt$/.test(n) || /(^|_)(weights?(_?table)?|agirlik(lar)?(_tablosu)?)$/.test(n)) return { kind: 'weights' };
  const link = /(^|_)(baglanti|link|edge)|edge_?table/.test(n), node = /(^|_)(dugum|node)|node_?table/.test(n);
  if (link !== node) return { kind: link ? 'links' : 'nodes', ...(/^bipartite/.test(n) ? { bipartite: true } : {}), ...(/(^|_)?undirected/.test(n) ? { directed: false } : /(^|_)?directed/.test(n) ? { directed: true } : {}) };
  if (!link && /(^|_)(time_?table|zaman(lar)?|zaman_(tablosu|cizelgesi)|donem(ler)?|periods?)$/.test(n)) return { kind: 'time' };
  return null;
}

/**
 * Tabloların türünü ve sütun rollerini bulur: önce ada, sonra sütunlara bakar.
 * tables: [{ name, tab, file? }] → [{ name, tab, kind, roles, … }]. kind: links | nodes | time | weights | skip.
 * weights: ağırlığı ayrı verilen tablo; bağlantı (u,v) ya da düğüm (id) ağırlığı taşır.
 */
export function classify(tables) {
  const known = (tab, r) => tab.header?.some((c) => ALIAS[r].includes(norm(c)));
  const byColumns = (tab) => {
    if (!tab.header) return tab.cols > 1 ? 'links' : 'nodes';
    if (known(tab, 'u') || known(tab, 'v')) return 'links';
    if (known(tab, 'id')) return 'nodes';
    const g = guessRoles(tab, 'links'); // adı tanınmayan sütunlar sırayla iki düğüm sayılır
    return g.v !== undefined ? 'links' : g.u !== undefined ? 'nodes' : 'time';
  };
  const hints = tables.map((t) => kindFromName(t.name));
  const out = tables.map((t, i) => {
    const hint = hints[i], guess = byColumns(t.tab);
    // Adı tanınan sayfaları olan bir Excel dosyasında öteki sayfalar (notlar gibi) alınmaz.
    if (!hint && t.file && tables.some((x, j) => x.file === t.file && hints[j])) return { ...t, kind: 'skip' };
    if (hint?.kind === 'weights') return { ...t, kind: 'weights', of: guess === 'nodes' ? 'nodes' : 'links' };
    return { ...t, ...hint, kind: !hint || (hint.kind === 'links' && t.tab.cols < 2) ? guess : hint.kind };
  });
  if (!out.some((t) => t.kind === 'links')) {
    // Bağlantı tablosu görünmüyorsa: önce bağlantı ağırlıkları, sonra boşta bir sütunu daha olan düğüm tablosu.
    const t = out.find((x) => x.kind === 'weights' && x.of === 'links') || out.find((x, i) => x.kind === 'nodes' && !hints[i] && Object.keys(guessRoles(x.tab, 'nodes')).length < x.tab.cols);
    if (t) { t.kind = 'links'; delete t.of; }
  }
  for (const t of out) t.roles = t.kind === 'skip' ? {} : guessRoles(t.tab, t.kind === 'weights' ? t.of : t.kind);
  return out;
}

/** Tablonun sözlükteki kodu: { kind, roles } → 'WTET', 'NT', 'TT', 'WT' … */
export function tableCode({ kind, roles }, { directed = false, bipartite = false } = {}) {
  if (kind === 'time') return 'TT';
  if (kind === 'weights') return 'WT';
  const timed = roles.b !== undefined || roles.e !== undefined || roles.t !== undefined;
  return `${kind === 'links' ? `${bipartite ? 'B' : ''}${directed ? 'D' : ''}` : ''}${roles.w !== undefined ? 'W' : ''}${timed ? 'T' : ''}${kind === 'links' ? 'ET' : 'NT'}`;
}
/** Kodun uzun adı: 'DWTET' → 'DirectedWeightedTemporalEdgeTable' */
export function codeName(code) {
  if (code === 'TT') return 'TimeTable';
  if (code === 'WT') return 'WeightTable';
  const [, b, d, w, t, x] = CODE.exec(code.toLowerCase());
  return `${b ? 'Bipartite' : ''}${d === 'd' ? 'Directed' : ''}${w ? 'Weighted' : ''}${t ? 'Temporal' : ''}${x === 'et' ? 'EdgeTable' : 'NodeTable'}`;
}

const blank = (s) => s === undefined || s === '' || /^(na|nan|null|-|…|\.\.\.)$/i.test(s);
const pair = (u, v) => JSON.stringify([u, v]);

/**
 * Sınıflanmış tablolar → createStream girdisi. Herhangi sayıda bağlantı, düğüm ve ağırlık
 * tablosu ile en çok bir zaman tablosu alır.
 * - Zaman sütunu olmayan satır gözlemin tamamında geçerlidir. Boş başlangıç T'nin başı, boş bitiş T'nin sonudur.
 * - Zaman tablosu T'yi verir; adlı dönemler (id) öteki tabloların zaman sütununda kullanılabilir.
 */
export function tablesToSpec(tables, o = {}) {
  const { bipartite = false, directed = false, discrete = false, T, duration = 0 } = o;
  const of = (k) => tables.filter((t) => t.kind === k), many = tables.length > 1, warnings = [], bad = [], periods = new Map();
  let lo = Infinity, hi = -Infinity, dates = 0, numbers = 0;
  const see = (x) => { lo = Math.min(lo, x); hi = Math.max(hi, x); };
  const time = (s, seen = true) => {
    if (blank(s)) return null;
    const r = parseTime(s);
    if (r.date) dates++; else numbers++;
    if (seen) see(r.v);
    return r.v;
  };
  const weight = (r, R) => {
    if (R.w === undefined || blank(r[R.w])) return 1;
    const w = Number(String(r[R.w]).replace(',', '.'));
    if (Number.isNaN(w)) throw new Error('ağırlık sayı değil');
    return w;
  };
  const span = (r, R) => {
    let b = null, e = null;
    if (R.b !== undefined || R.e !== undefined) {
      const at = (i, k) => { if (i === undefined) return null; const p = periods.get(r[i]); if (p) { p.forEach(see); return p[k]; } return time(r[i]); };
      b = at(R.b, 0); e = R.e === undefined ? (periods.has(r[R.b]) ? at(R.b, 1) : b) : at(R.e, 1);
    } else if (R.t !== undefined) {
      const p = periods.get(r[R.t]);
      if (p) { p.forEach(see); return p; }
      b = time(r[R.t]);
      if (b === null) throw new Error('zaman boş');
      e = b + duration; see(e);
    }
    if (b !== null && e !== null && e < b) throw new Error('bitiş başlangıçtan önce');
    return [b, e];
  };
  const each = (t, f) => t.tab.rows.forEach((r, i) => {
    try { f(r, t.roles); } catch (x) { bad.push({ line: i + (t.tab.header ? 2 : 1), table: t.name, message: `${many && t.kind === 'nodes' ? 'düğüm tablosu: ' : many && t.kind === 'time' ? 'zaman tablosu: ' : many && t.kind === 'weights' ? 'ağırlık tablosu: ' : ''}${x.message}` }); }
  });

  // Zaman tablosu
  let windows = null;
  if (of('time').length > 1) throw new Error('Birden çok zaman tablosu var; yalnız biri kullanılabilir');
  for (const t of of('time')) {
    const xs = [];
    each(t, (r, R) => {
      const b = time(r[R.b ?? R.t]), e = R.e === undefined ? b : time(r[R.e]);
      if (b === null || e === null) throw new Error('zaman boş');
      if (e < b) throw new Error('bitiş başlangıçtan önce');
      xs.push([b, e]);
      if (R.id !== undefined && r[R.id]) periods.set(r[R.id], [b, e]);
    });
    if (!xs.length) throw new Error('Zaman tablosunda okunabilen satır yok');
    // Adsız aralıklar gözlem pencereleridir; adlı dönemler ve tek anlar baştan sona tek bir T verir.
    windows = periods.size || t.roles.b === undefined ? [[Math.min(...xs.map((x) => x[0])), Math.max(...xs.map((x) => x[1]))]] : xs;
  }

  // Bağlantılar ve düğümler
  const rows = [], nodes = new Map();
  if (!of('links').length) throw new Error('Bağlantı tablosu yok');
  for (const t of of('links')) {
    if (t.roles.u === undefined) throw new Error('"Birinci düğüm" sütunu seçilmedi');
    if (t.roles.v === undefined) throw new Error('"İkinci düğüm" sütunu seçilmedi');
    each(t, (r, R) => {
      const u = r[R.u], v = r[R.v];
      if (!u || !v) throw new Error('düğüm adı boş');
      const [b, e] = span(r, R);
      rows.push({ u, v, b, e, w: weight(r, R) });
    });
  }
  for (const t of of('nodes')) {
    if (t.roles.id === undefined) throw new Error('Düğüm adı sütunu seçilmedi');
    each(t, (r, R) => {
      const id = r[R.id];
      if (!id) return;
      const n = nodes.get(id) || { id };
      nodes.set(id, n);
      const s = R.side !== undefined && norm(r[R.side] || '');
      if (s) n.side = /^(top|ust|t|1|u|⊤)$/.test(s) ? 'top' : 'bottom';
      if (R.group !== undefined && r[R.group]) n.group = r[R.group];
      if (R.label !== undefined && r[R.label]) n.label = r[R.label];
      if ([R.b, R.e, R.t, R.w].some((x) => x !== undefined)) { const x = [...span(r, R), weight(r, R)]; (n.raw ||= []).push(x); }
    });
  }
  if (!rows.length) throw new Error(bad[0] ? `Okunabilen satır yok. Satır ${bad[0].line}: ${bad[0].message}` : 'Okunabilen satır yok');

  // Ayrı ağırlık tabloları
  const extra = { links: new Map(), nodes: new Map() };
  for (const t of of('weights')) {
    if (t.roles.w === undefined) throw new Error('Ağırlık tablosunda ağırlık sütunu seçilmedi');
    each(t, (r, R) => {
      const link = R.u !== undefined && R.v !== undefined, key = link ? pair(r[R.u], r[R.v]) : r[R.id];
      if (link ? !r[R.u] || !r[R.v] : !key) throw new Error('düğüm adı boş');
      const m = extra[link ? 'links' : 'nodes'];
      if (!m.has(key)) m.set(key, []);
      m.get(key).push([...span(r, R), weight(r, R)]);
    });
  }
  const weighted = o.weighted ?? (extra.links.size > 0 || of('links').some((t) => t.roles.w !== undefined));
  const nodeWeighted = extra.nodes.size > 0 || of('nodes').some((t) => t.roles.w !== undefined);
  if (dates && numbers) warnings.push('Zaman sütununda tarih ile düz sayı karışık; düz sayılar gün sayısı olarak okundu.');

  // Gözlem aralığı. Hiçbir tabloda zaman yoksa T = [0, 1] alınır ve ölçüler bilinen çizge ölçülerine eşit olur.
  const isStatic = !(lo <= hi) && !T;
  let Ts = T ? [T.map((x) => (typeof x === 'number' ? x : parseTime(x).v))] : windows || [isStatic ? (discrete ? [0, 0] : [0, 1]) : [lo, hi]];
  if (discrete) Ts = Ts.map(([b, e]) => [Math.floor(b), Math.ceil(e)]);
  const from = Math.min(...Ts.map((x) => x[0])), to = Math.max(...Ts.map((x) => x[1]));
  const fix = ([b, e]) => {
    b = b ?? from; e = e ?? to;
    return discrete ? [Math.round(b), Math.round(e)] : [b, e];
  };
  const inT = ([b, e]) => b <= e && Ts.some((x) => e >= x[0] && b <= x[1]);
  /** Satırlar [b,e,w] ile ayrı verilen ağırlıkları birleştirir: ağırlığı yazılmamış zamanlarda satırın kendi ağırlığı kalır. */
  const reweigh = (times, ws) => {
    if (!ws) return times;
    const iv = (r) => ({ ...makeIv(r, discrete), w0: r[2] ?? 1, w1: r[2] ?? 1 }), base = times.map(iv), W = sumPieces(ws.map((w) => iv([...fix(w), w[2]])).filter((p) => p.e >= p.b), discrete), there = unite(W);
    const mine = base.flatMap((p) => clipPieces([p], minus([p], there), discrete)), given = clipPieces(W, meet(unite(base), there), discrete);
    return [...mine, ...given].map((p) => { const [b, e, ...open] = toRaw(p, discrete); return open.length ? [b, e, p.w0, p.w1, ...open] : [b, e, p.w0]; });
  };

  const by = new Map(), sided = new Set([...nodes.values()].filter((n) => n.side).map((n) => n.id)), clash = new Set();
  let outside = 0, self = 0;
  for (const r of rows) {
    const t = fix([r.b, r.e]);
    if (!inT(t)) { outside++; continue; }
    if (r.u === r.v && !directed) { self++; continue; }
    const k = pair(r.u, r.v);
    if (!by.has(k)) by.set(k, { u: r.u, v: r.v, times: [] });
    by.get(k).times.push(weighted ? [...t, r.w] : t);
    for (const [id, side] of [[r.u, 'top'], [r.v, 'bottom']]) {
      if (!nodes.has(id)) nodes.set(id, { id });
      const n = nodes.get(id);
      if (!bipartite) continue;
      if (!n.side) n.side = side; else if (n.side !== side && !sided.has(id)) clash.add(id);
    }
  }
  if (clash.size) {
    // Yönlü iki parçalı veride oklar iki yöne de gidebilir; taraflar bağlantılardan iki renge boyanarak bulunur.
    if (!directed || !twoSides(nodes, by, sided)) throw new Error(`"${[...clash][0]}" iki sütunda da geçiyor; bu veri iki parçalı değil`);
  }
  // Hiç bağlantısı olmayan düğümün tarafı bağlantılardan bilinemez; aynı gruptaki düğümler tek taraftaysa oradan alınır.
  if (bipartite) {
    const sides = new Map(), unknown = [];
    for (const n of nodes.values()) if (n.side && n.group) sides.set(n.group, (sides.get(n.group) || new Set()).add(n.side));
    for (const n of [...nodes.values()].filter((x) => !x.side)) {
      const g = sides.get(n.group);
      if (g?.size === 1) n.side = [...g][0]; else { n.side = 'bottom'; unknown.push(n.id); }
    }
    if (unknown.length) warnings.push(`${unknown.length} düğümün bağlantısı da tarafı da yok; alt düğüm sayıldı. İlki: ${unknown[0]}. Düğüm tablosuna "taraf" sütunu ekleyin.`);
  }
  let orphan = 0;
  for (const [k, ws] of extra.links) {
    const [u, v] = JSON.parse(k), l = by.get(k) || (directed ? undefined : by.get(pair(v, u)));
    if (l) l.times = reweigh(l.times, ws); else orphan++;
  }
  for (const [id, ws] of extra.nodes) {
    const n = nodes.get(id);
    if (!n) { orphan++; continue; }
    n.raw = reweigh((n.raw || Ts.map((x) => [...x, 1])).map((x) => [...fix(x), x[2]]), ws);
  }
  if (outside) warnings.push(`${outside} satır seçilen zaman aralığının dışında kaldı.`);
  if (self) warnings.push(`${self} satırda düğüm kendisine bağlı; yönsüz akışta atlandı.`);
  if (orphan) warnings.push(`Ağırlık tablosundaki ${orphan} kayıt hiçbir bağlantı ya da düğümle eşleşmedi.`);
  if (bad.length) warnings.push(`${bad.length} satır atlandı. İlki: satır ${bad[0].line}, ${bad[0].message}.`);
  return {
    spec: {
      T: Ts.length > 1 ? Ts : Ts[0], discrete, directed, bipartite, weighted, nodeWeighted,
      timeFormat: dates ? 'date' : 'number',
      nodes: [...nodes.values()].map(({ raw, ...n }) => (raw ? { ...n, times: raw.map((x) => { const t = [...fix(x), ...x.slice(2)]; return nodeWeighted ? t : t.slice(0, 2); }).filter(inT) } : n)),
      links: [...by.values()],
    }, warnings, skipped: bad, isStatic,
  };
}

/** Tarafı tabloda verilmemiş düğümlere, her bağlantı karşı tarafa gidecek biçimde taraf verir. */
function twoSides(nodes, by, sided) {
  const near = new Map([...nodes.keys()].map((id) => [id, []])), at = new Map();
  for (const { u, v } of by.values()) { if (u === v) return false; near.get(u).push(v); near.get(v).push(u); }
  for (const start of [...sided, ...nodes.keys()]) {
    if (at.has(start)) continue;
    at.set(start, nodes.get(start).side || 'top');
    for (const q = [start]; q.length;) {
      const x = q.pop(), o = at.get(x) === 'top' ? 'bottom' : 'top';
      for (const y of near.get(x)) {
        if (at.get(y) === at.get(x) || (sided.has(y) && nodes.get(y).side !== o)) return false;
        if (!at.has(y)) { at.set(y, o); q.push(y); }
      }
    }
  }
  for (const [id, s] of at) nodes.get(id).side = s;
  return true;
}

/** Tek bağlantı tablosu ve isteğe bağlı düğüm tablosu için kısayol. */
export function tableToSpec(tab, roles, { nodeTab, nodeRoles, ...o } = {}) {
  return tablesToSpec([{ name: '', kind: 'links', tab, roles }, ...(nodeTab ? [{ name: '', kind: 'nodes', tab: nodeTab, roles: nodeRoles }] : [])], o);
}

const esc = (x) => { const s = x === null || x === undefined ? '' : String(x); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCSV = (header, rows) => [header, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n';
/** Akışı sözlükteki üç tabloya döker: bağlantılar, düğümler ve gözlem aralığı. Doğrusal ağırlık ortalamasıyla yazılır. */
export function specToCSV(spec, fmt = (x) => x) {
  const w = spec.weighted, nw = spec.nodeWeighted, Ts = Array.isArray(spec.T[0]) ? spec.T : [spec.T];
  const mean = (t, d) => (typeof t[2] !== 'number' ? d : typeof t[3] === 'number' ? (t[2] + t[3]) / 2 : t[2]);
  // Hepsi gözlemin tamamında ve değişmeyen ağırlıkla varsa tablo zamansızdır; zaman sütunu yazılmaz.
  const still = (rows) => rows.every((x) => !x.times || (x.times.length === Ts.length && x.times.every((t, i) => t[0] === Ts[i][0] && t[1] === Ts[i][1] && (typeof t[3] !== 'number' || t[3] === t[2]) && mean(t, 0) === mean(x.times[0], 0))));
  const sheetOf = (rows, on, keys, vals, more = []) => {
    const fixed = still(rows), timed = !fixed;
    return { timed, csv: toCSV([...keys, ...(timed ? ['start', 'end'] : []), ...(on ? ['weight'] : []), ...more], rows.flatMap((x) => (fixed ? [(x.times || Ts)[0]] : x.times || Ts).map((t) => [...vals(x), ...(timed ? [fmt(t[0]), fmt(t[1])] : []), ...(on ? [mean(t, x.weight ?? 1)] : []), ...more.map((k) => x[k])]))) };
  };
  const L = sheetOf(spec.links, w, ['source', 'target'], (l) => [l.u, l.v]), N = sheetOf(spec.nodes, nw, ['id'], (n) => [n.id], ['side', 'group', 'label']);
  const roles = (x, on) => ({ ...(x.timed ? { b: 0 } : {}), ...(on ? { w: 0 } : {}) });
  return {
    links: L.csv, nodes: N.csv, time: toCSV(['start', 'end'], Ts.map((t) => [fmt(t[0]), fmt(t[1])])),
    codes: [tableCode({ kind: 'links', roles: roles(L, w) }, spec), tableCode({ kind: 'nodes', roles: roles(N, nw) }), 'TT'],
  };
}
