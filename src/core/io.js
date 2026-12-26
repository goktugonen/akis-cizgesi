// Tablo (CSV/TSV/boşluk ayraçlı, Excel) ve JSON okuma-yazma.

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
  const count = (d) => lines.slice(0, 20).map((l) => l.split(d).length - 1);
  const delim = ['\t', ';', ','].find((d) => { const c = count(d); return Math.min(...c) > 0; }) || (count(',').some(Boolean) ? ',' : ' ');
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
  const hits = rows[0].filter((c) => known.has(norm(c))).length;
  // İlk satırda hiç zaman yokken sonrakilerde varsa o satır başlıktır.
  const timey = (r) => r.some((c) => parseTime(c, true) !== null);
  const header = hits >= 2 || (rows.length > 1 && !timey(rows[0]) && timey(rows[1])) ? rows.shift() : null;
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

/** Sütun rollerini tahmin eder: {u,v,b,e,t,w} ya da düğüm tablosunda {id,b,e,side,group,label}. */
export function guessRoles(tab, kind = 'links') {
  const want = kind === 'links' ? ['u', 'v', 'b', 'e', 't', 'w'] : ['id', 'b', 'e', 'side', 'group', 'label'];
  const roles = {};
  if (tab.header) {
    const names = tab.header.map(norm), used = new Set();
    for (const r of want) {
      let i = -1;
      for (const a of ALIAS[r]) { i = names.findIndex((n, k) => n === a && !used.has(k)); if (i >= 0) break; }
      if (i >= 0) { roles[r] = i; used.add(i); }
    }
    if (kind === 'links' && roles.b !== undefined) delete roles.t;
    if (kind === 'links') for (const r of ['u', 'v']) if (roles[r] === undefined) { const i = names.findIndex((_, k) => !Object.values(roles).includes(k)); if (i >= 0) roles[r] = i; }
    return roles;
  }
  // Başlıksız: "t u v" ve "b e u v [w]" (Complex Networks ekibinin alışılmış biçimi), "u v b e [w]"
  const isT = Array.from({ length: tab.cols }, (_, i) => tab.rows.slice(0, 50).every((r) => r[i] === undefined || r[i] === '' || parseTime(r[i], true)));
  if (kind === 'nodes') return { id: 0, ...(tab.cols > 2 && isT[1] && isT[2] ? { b: 1, e: 2 } : {}) };
  if (tab.cols === 3) return isT[0] ? { t: 0, u: 1, v: 2 } : { u: 0, v: 1, t: 2 };
  const back = isT[0] && isT[1] && !(isT[2] && isT[3] && tab.rows.slice(0, 50).some((r) => Number(r[0]) > Number(r[1])));
  return { ...(back ? { b: 0, e: 1, u: 2, v: 3 } : { u: 0, v: 1, b: 2, e: 3 }), ...(tab.cols > 4 ? { w: 4 } : {}) };
}

/**
 * Bağlantı tablosu + isteğe bağlı düğüm tablosu → createStream girdisi.
 * Boş bitiş "hâlâ sürüyor" (T'nin sonu), boş başlangıç T'nin başı demektir.
 */
export function tableToSpec(tab, roles, o = {}) {
  const { bipartite = false, directed = false, discrete = false, weighted = roles.w !== undefined, T, nodeTab, nodeRoles, duration = 0 } = o;
  const warnings = [];
  let lo = Infinity, hi = -Infinity, dates = 0, numbers = 0;
  const time = (s) => {
    if (s === undefined || s === '' || /^(na|nan|null|-|…|\.\.\.)$/i.test(s)) return null;
    const r = parseTime(s);
    if (r.date) dates++; else numbers++;
    lo = Math.min(lo, r.v); hi = Math.max(hi, r.v);
    return r.v;
  };
  const rows = [], bad = [];
  const need = (r, name) => { if (roles[r] === undefined) throw new Error(`"${name}" sütunu seçilmedi`); };
  need('u', 'Birinci düğüm'); need('v', 'İkinci düğüm');
  if (roles.b === undefined && roles.t === undefined) throw new Error('Başlangıç ya da an sütunu seçilmedi');
  tab.rows.forEach((r, i) => {
    const line = i + (tab.header ? 2 : 1);
    try {
      const u = r[roles.u], v = r[roles.v];
      if (!u || !v) throw new Error('düğüm adı boş');
      let b, e;
      if (roles.b !== undefined) { b = time(r[roles.b]); e = roles.e === undefined ? b : time(r[roles.e]); }
      else { b = time(r[roles.t]); if (b === null) throw new Error('zaman boş'); e = b + duration; hi = Math.max(hi, e); }
      if (b !== null && e !== null && e < b) throw new Error('bitiş başlangıçtan önce');
      const w = weighted && roles.w !== undefined && r[roles.w] !== '' ? Number(String(r[roles.w]).replace(',', '.')) : 1;
      if (Number.isNaN(w)) throw new Error('ağırlık sayı değil');
      rows.push({ u, v, b, e, w });
    } catch (x) { bad.push({ line, message: x.message }); }
  });
  const nodes = new Map();
  if (nodeTab) {
    const R = nodeRoles;
    nodeTab.rows.forEach((r, i) => {
      const id = r[R.id];
      if (!id) return;
      const n = nodes.get(id) || { id };
      try {
        if (R.b !== undefined || R.e !== undefined) (n.raw ||= []).push([R.b === undefined ? null : time(r[R.b]), R.e === undefined ? null : time(r[R.e])]);
      } catch (x) { bad.push({ line: i + (nodeTab.header ? 2 : 1), message: `düğüm tablosu: ${x.message}` }); }
      const s = R.side !== undefined && norm(r[R.side] || '');
      if (s) n.side = /^(top|ust|t|1|u)$/.test(s) ? 'top' : 'bottom';
      if (R.group !== undefined && r[R.group]) n.group = r[R.group];
      if (R.label !== undefined && r[R.label]) n.label = r[R.label];
      nodes.set(id, n);
    });
  }
  if (!rows.length) throw new Error(bad[0] ? `Okunabilen satır yok. Satır ${bad[0].line}: ${bad[0].message}` : 'Okunabilen satır yok');
  if (dates && numbers) warnings.push('Zaman sütununda tarih ile düz sayı karışık; düz sayılar gün sayısı olarak okundu.');
  const span = T ? T.map((x) => (typeof x === 'number' ? x : parseTime(x).v)) : [lo, hi];
  if (discrete) { span[0] = Math.floor(span[0]); span[1] = Math.ceil(span[1]); }
  const fix = ([b, e]) => {
    b = b ?? span[0]; e = e ?? span[1];
    return discrete ? [Math.round(b), Math.round(e)] : [b, e];
  };
  const inT = ([b, e]) => e >= span[0] && b <= span[1] && b <= e;
  const by = new Map();
  let outside = 0, self = 0;
  for (const r of rows) {
    const t = fix([r.b, r.e]);
    if (!inT(t)) { outside++; continue; }
    if (r.u === r.v && !directed) { self++; continue; }
    const k = JSON.stringify([r.u, r.v]);
    if (!by.has(k)) by.set(k, { u: r.u, v: r.v, times: [] });
    by.get(k).times.push(weighted ? [...t, r.w] : t);
    for (const [id, side] of [[r.u, 'top'], [r.v, 'bottom']]) {
      if (!nodes.has(id)) nodes.set(id, { id });
      const n = nodes.get(id);
      if (bipartite && !n.side) n.side = side;
      else if (bipartite && !nodeTab && n.side !== side) throw new Error(`"${id}" iki sütunda da geçiyor; bu veri iki parçalı değil`);
    }
  }
  if (outside) warnings.push(`${outside} satır seçilen zaman aralığının dışında kaldı.`);
  if (self) warnings.push(`${self} satırda düğüm kendisine bağlı; yönsüz akışta atlandı.`);
  if (bad.length) warnings.push(`${bad.length} satır atlandı. İlki: satır ${bad[0].line}, ${bad[0].message}.`);
  return {
    spec: {
      T: span, discrete, directed, bipartite, weighted,
      timeFormat: dates ? 'date' : 'number',
      nodes: [...nodes.values()].map(({ raw, ...n }) => (raw ? { ...n, times: raw.map(fix).filter(inT) } : n)),
      links: [...by.values()],
    }, warnings, skipped: bad,
  };
}

const esc = (x) => { const s = x === null || x === undefined ? '' : String(x); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCSV = (header, rows) => [header, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n';
export function specToCSV(spec, fmt = (x) => x) {
  const w = spec.weighted;
  return {
    links: toCSV(['source', 'target', 'start', 'end', ...(w ? ['weight'] : [])], spec.links.flatMap((l) => l.times.map((t) => [l.u, l.v, fmt(t[0]), fmt(t[1]), ...(w ? [typeof t[3] === 'number' ? (t[2] + t[3]) / 2 : t[2]] : [])]))),
    nodes: toCSV(['id', 'start', 'end', 'side', 'group', 'label'], spec.nodes.flatMap((n) => (n.times || spec.T).map((t) => [n.id, fmt(t[0]), fmt(t[1]), n.side, n.group, n.label]))),
  };
}
