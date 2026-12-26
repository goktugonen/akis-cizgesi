// Bağımlılıksız .xlsx okuyucu: yalnız hücre değerleri. Tarih biçimli sayılar ISO tarihe çevrilir.

const td = new TextDecoder();

async function unzip(buffer) {
  const u = new Uint8Array(buffer), d = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let p = u.length - 22;
  while (p >= 0 && d.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error('Excel dosyası okunamadı');
  const files = new Map();
  for (let i = 0, n = d.getUint16(p + 10, true), q = d.getUint32(p + 16, true); i < n; i++) {
    const nl = d.getUint16(q + 28, true);
    files.set(td.decode(u.subarray(q + 46, q + 46 + nl)), { method: d.getUint16(q + 10, true), size: d.getUint32(q + 20, true), at: d.getUint32(q + 42, true) });
    q += 46 + nl + d.getUint16(q + 30, true) + d.getUint16(q + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return '';
    const a = f.at + 30 + d.getUint16(f.at + 26, true) + d.getUint16(f.at + 28, true), raw = u.subarray(a, a + f.size);
    if (f.method === 0) return td.decode(raw);
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

const plain = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, n, k) => (h ? String.fromCodePoint(parseInt(h, 16)) : n ? String.fromCodePoint(+n) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[k] ?? m));
/** <tag …>içerik</tag> ve <tag …/> öğeleri; ad alanı öneki olabilir. */
const tags = (xml, tag) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}(?=[\\s/>])((?:[^>"]|"[^"]*")*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, 'g'))].map((m) => ({ a: m[1], x: m[2] || '' }));
const attr = (a, n) => { const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${n}="([^"]*)"`).exec(a); return m ? plain(m[1]) : undefined; };
const text = (x) => tags(x.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't').map((t) => plain(t.x)).join('');
const column = (ref) => [.../^[A-Z]+/.exec(ref)[0]].reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - 1;
const dateFormat = (id, custom) => (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || (id >= 164 && /[dy]/i.test((custom.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')));

function serialDate(x, from1904) {
  const day = from1904 ? x + 1462 : x < 60 ? x + 1 : x; // Excel 1900 yılını artık yıl sayar
  const iso = new Date(Math.round((day - 25569) * 86400) * 1000).toISOString();
  return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso.slice(0, 19);
}

/** .xlsx → [{ name, rows: string[][] }]; boş satırlar atlanır, görünmeyen sayfalar alınmaz. */
export async function readXLSX(buffer) {
  const get = await unzip(buffer), book = await get('xl/workbook.xml');
  if (!book) throw new Error('Excel dosyası okunamadı');
  const [rels, shared, styles] = await Promise.all(['xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml', 'xl/styles.xml'].map(get));
  const target = new Map(tags(rels, 'Relationship').map((r) => [attr(r.a, 'Id'), attr(r.a, 'Target')]));
  const strings = tags(shared, 'si').map((s) => text(s.x));
  const custom = new Map(tags(styles, 'numFmt').map((f) => [+attr(f.a, 'numFmtId'), attr(f.a, 'formatCode')]));
  const isDate = tags(tags(styles, 'cellXfs')[0]?.x || '', 'xf').map((f) => dateFormat(+attr(f.a, 'numFmtId'), custom));
  const from1904 = /date1904="(1|true)"/.test(book), out = [];
  for (const s of tags(book, 'sheet')) {
    if (/hidden/i.test(attr(s.a, 'state') || '')) continue;
    const t = target.get(attr(s.a, 'id')) || '', xml = await get(t.startsWith('/') ? t.slice(1) : `xl/${t}`), rows = [];
    for (const r of tags(tags(xml, 'sheetData')[0]?.x || '', 'row')) {
      const row = [];
      let next = 0;
      for (const c of tags(r.x, 'c')) {
        const ref = attr(c.a, 'r'), i = ref ? column(ref) : next, type = attr(c.a, 't'), v = tags(c.x, 'v')[0]?.x ?? '';
        next = i + 1;
        row[i] = type === 's' ? strings[+v] ?? '' : type === 'inlineStr' ? text(c.x) : type === 'e' ? '' : type === 'str' || type === 'd' ? plain(v) : type === 'b' || v === '' ? v : isDate[+(attr(c.a, 's') || 0)] ? serialDate(+v, from1904) : String(+v);
      }
      const full = Array.from(row, (x) => (x ?? '').trim());
      if (full.some(Boolean)) rows.push(full);
    }
    if (rows.length) out.push({ name: attr(s.a, 'name'), rows });
  }
  if (!out.length) throw new Error('Dosya boş');
  return out;
}
