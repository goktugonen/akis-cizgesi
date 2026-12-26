import { h, L, getLang, setLang, icon, button, segmented, toggle, field, input, select, group, card, sheet, toast, save, num, table } from './dom.js';
import { StreamView, CATS } from './streamview.js';
import { stepChart, GraphView } from './charts.js';
import { createStream, toSpec, instant, inducedGraph, PROJECTION_USES_WEIGHTS } from '../core/index.js';
import { last } from '../core/time.js';
import { readXLSX } from '../core/xlsx.js';
import { splitTable, toTable, guessRoles, tableToSpec, tablesToSpec, classify, tableCode, codeName, parseTime, formatDate, specToCSV } from '../core/io.js';
import { message } from './messages.js';
import { EXAMPLES, sablonTr, sablonEn } from './examples.js';
import { TABLES } from './dictionary.js';
import * as core from './client.js';

// ── Durum ve hesap işçisi ─────────────────────────────────────────────────

const app = { layers: [], cur: -1, tab: 'data', t: null, sub: {}, cache: new Map(), clusters: [], form: {} };
const layer = () => app.layers[app.cur];
const root = document.getElementById('app');
const date = () => layer()?.spec.timeFormat === 'date';
/** Zaman değerini yazar; tarihlerde günden kısa ayrıntı yalnız yakınlaşınca gösterilir. */
function fmt(t, step = 1) {
  if (date()) return formatDate(step < 0.5 ? t : Math.round(t));
  return num(Number(t.toPrecision(9)), 3);
}
const fmtx = () => Object.assign((t, s) => fmt(t, s), { date: date() });
const parse = (s) => { const r = parseTime(s); return r.v; };
const show = (t) => (date() ? formatDate(t) : String(Number(t.toPrecision(12))));
const dur = (x) => (x === Infinity ? '∞' : date() ? L(`${num(x, 1)} gün`, `${num(x, 1)} days`) : num(x));

let seq = 0;
/** Bu sınırın üstünde veri çekirdekte kalır; arayüz yalnız özetleri ve çizilen alt akışı tutar. */
const BIG = { rows: 60000, bytes: 4e6, table: 2000 };
const big = () => !!layer()?.recipe;
const run = (op, args, progress, o) => core.run(layer(), op, { ...LIMITS[op]?.(), ...args }, progress, o);
/** Tek ekrana sığmayacak listelerde üst sınır; toplamlar her zaman tamdır. */
const LIMITS = {
  overview: () => (big() ? { cap: BIG.table } : {}), strong: () => ({ cap: 20000 }), weak: () => ({ cap: 2000 }), cores: () => ({ cap: 20000 }),
  bipartiteNode: () => (big() ? { cap: BIG.table } : {}), bipartiteFive: () => (big() ? { cap: BIG.table } : {}), jaccardPairs: () => (big() ? { cap: 5000 } : {}), cliques: () => ({ limit: 20000 }),
};
const cancel = () => core.cancel();
const left = (s) => (s === undefined ? '' : s < 90 ? L(`yaklaşık ${Math.max(1, Math.round(s))} sn kaldı`, `about ${Math.max(1, Math.round(s))} s left`) : s < 5400 ? L(`yaklaşık ${Math.round(s / 60)} dk kaldı`, `about ${Math.round(s / 60)} min left`) : L(`yaklaşık ${num(s / 3600, 1)} saat kaldı`, `about ${num(s / 3600, 1)} h left`));

/** Sonucu katman başına saklar. */
function compute(op, args, progress) {
  const k = `${layer().key}|${op}|${JSON.stringify(args || null)}`;
  if (!app.cache.has(k)) app.cache.set(k, run(op, args, progress).catch((e) => { app.cache.delete(k); throw e; }));
  return app.cache.get(k);
}
const known = (op, args) => app.cache.has(`${layer().key}|${op}|${JSON.stringify(args || null)}`);

/** Yer tutucu → sonuç; süren işte ilerleme ve durdurma düğmesi gösterir. */
function later(op, args, paint, o = {}) {
  const box = h('div', { class: 'later' });
  const go = () => {
    const bar = h('i'), eta = h('small', { class: 'eta' }), wait = h('div', { class: 'wait' }, h('span', { class: 'spinner' }), h('span', null, o.busy || L('Hesaplanıyor', 'Computing')), eta, h('div', { class: 'progress' }, bar), button(L('Durdur', 'Stop'), cancel, { kind: 'plain' }));
    const tm = setTimeout(() => box.replaceChildren(wait), 140);
    compute(op, args, (p, s) => { bar.style.width = `${p * 100}%`; eta.textContent = left(s); }).then((r) => { clearTimeout(tm); box.replaceChildren(...[paint(r)].flat()); box.classList.add('in'); })
      .catch((e) => { clearTimeout(tm); box.replaceChildren(e.stopped ? ask(L('Hesap durduruldu.', 'Stopped.')) : h('p', { class: 'error' }, message(e.message))); });
  };
  const ask = (note) => h('div', { class: 'ask' }, h('p', null, note), button(L('Hesapla', 'Compute'), go, { kind: 'filled' }));
  if (o.ask && !known(op, args)) box.append(ask(o.ask)); else go();
  return box;
}

function clear() { app.layers.forEach((l) => core.drop(l.key)); app.layers = []; app.cur = -1; app.cache.clear(); app.clusters = []; app.form = {}; cancel(); }
function push(spec, name, { reset = false, key, recipe, info } = {}) {
  let S;
  try { S = createStream(spec); } catch (e) { toast(message(e.message), 'error'); return false; }
  if (!S.V.length) { toast(L('Sonuç boş: düğüm kalmadı.', 'Empty result: no nodes left.'), 'error'); return false; }
  if (reset && !key) clear();
  app.layers.splice(app.cur + 1).forEach((l) => core.drop(l.key));
  const full = { ...toSpec(S), timeFormat: spec.timeFormat || (reset ? 'number' : layer()?.spec.timeFormat) || 'number' };
  app.layers.push({ key: key || `k${++seq}`, name, spec: full, S, recipe, info });
  app.cur = app.layers.length - 1;
  const T = S.T; app.t = T[0].b + (last(T[T.length - 1], S.discrete) - T[0].b) / 2;
  if (S.discrete) app.t = Math.round(app.t);
  if (S.clipped) toast(L(`${S.clipped} bağlantı, uçlarının mevcut olduğu zamana kırpıldı.`, `${S.clipped} links were clipped to their endpoints' presence.`));
  if (reset && !recipe) {
    // Düğüm tablosundaki grup sütunu hazır bir küme ailesidir.
    const g = new Map();
    for (const [v, k] of S.group) { if (!g.has(k)) g.set(k, {}); g.get(k)[v] = full.nodes.find((n) => n.id === v).times || full.T; }
    app.clusters = [...g].slice(0, 40).map(([name, set]) => ({ name, set }));
  }
  return true;
}
/** Çekirdekteki büyük akışı katman yapar: arayüze yalnız en bağlı düğümlerin alt akışı gelir. */
async function adopt(key, name, info, recipe, o = {}) {
  const src = { key, recipe, info }, fits = info.intervals <= BIG.rows && info.nodes <= 5000;
  const spec = await core.run(src, fits ? 'spec' : 'view', {});
  if (fits) core.drop(key);
  return push({ ...spec, timeFormat: o.timeFormat || layer()?.spec.timeFormat }, name, { ...o, ...(fits ? {} : src) });
}
const go = (tab) => { app.tab = tab; render(); document.querySelector('main')?.scrollTo(0, 0); };

// ── Kabuk ─────────────────────────────────────────────────────────────────

const TABS = () => [['data', L('Veri', 'Data')], ['stream', L('Akış', 'Stream')], ['measures', L('Ölçüler', 'Measures')], ['structure', L('Yapı', 'Structure')], ['paths', L('Yollar', 'Paths')], ['clusters', L('Kümeler', 'Clusters')], ['transform', L('Dönüştür', 'Transform')]];
const VIEWS = { data: viewData, stream: viewStream, measures: viewMeasures, structure: viewStructure, paths: viewPaths, clusters: viewClusters, transform: viewTransform };

function render() {
  const l = layer(), tabs = TABS(), side = h('nav', { class: 'sidebar', 'aria-label': L('Bölümler', 'Sections') },
    h('div', { class: 'brand' }, h('svg:svg', { viewBox: '0 0 32 32', width: 30, height: 30, 'aria-hidden': 'true' }, h('svg:rect', { width: 32, height: 32, rx: 8, fill: 'var(--accent)' }), h('svg:path', { d: 'M6 9h20M6 16h20M6 23h20', stroke: '#fff', 'stroke-width': 1.6, 'stroke-dasharray': '1 3', 'stroke-linecap': 'round' }), h('svg:path', { d: 'M10 9v7M10 12.5h7M19 16v7M19 19.5h6', stroke: '#fff', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' })), h('span', null, L('Akış Çizgesi', 'Stream Graph'))),
    tabs.map(([k, t]) => h('button', { type: 'button', class: 'tab', 'aria-current': app.tab === k ? 'page' : null, disabled: !l && k !== 'data', onClick: () => go(k) }, icon(k), h('span', null, t))),
    h('div', { class: 'side-foot' }, button(getLang() === 'tr' ? 'English' : 'Türkçe', () => { setLang(getLang() === 'tr' ? 'en' : 'tr'); render(); }, { kind: 'plain' }), button('', theme, { kind: 'round', icon: 'moon', title: L('Açık ya da koyu görünüm', 'Light or dark appearance') })));
  const head = h('header', { class: 'top' }, h('h1', null, tabs.find(([k]) => k === app.tab)[1]), l && layerMenu());
  const body = h('div', { class: 'view' }, VIEWS[app.tab]());
  root.replaceChildren(side, h('main', null, head, body));
  document.title = `${tabs.find(([k]) => k === app.tab)[1]} · ${L('Akış Çizgesi Analizi', 'Stream Graph Analysis')}`;
}
function theme() {
  const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  r.dataset.theme = dark ? 'light' : 'dark'; localStorage.setItem('aca-tema', r.dataset.theme); render();
}
function layerMenu() {
  return h('div', { class: 'layers' },
    app.cur > 0 && button('', () => { app.cur--; app.t = null; fixTime(); render(); }, { kind: 'round', icon: 'undo', title: L('Bir önceki akışa dön', 'Back to previous stream') }),
    app.layers.length > 1 ? Object.assign(select(app.layers.map((x, i) => [String(i), `${i ? '↳ ' : ''}${x.name}`]), String(app.cur), (v) => { app.cur = +v; fixTime(); render(); }), { ariaLabel: L('Etkin akış', 'Active stream') }) : h('span', { class: 'name' }, layer().name));
}
function fixTime() { const S = layer().S, a = S.T[0].b, b = last(S.T[S.T.length - 1], S.discrete); if (app.t === null || app.t < a || app.t > b) app.t = S.discrete ? Math.round((a + b) / 2) : (a + b) / 2; }
const sub = (key, items, label) => { app.sub[key] ||= items[0][0]; return segmented(items, app.sub[key], (v) => { app.sub[key] = v; render(); }, label); };
const newStream = (height, o = {}) => new StreamView({ height, fmt: fmtx(), ...o });
const color = (i) => `var(${CATS[i % CATS.length]})`;
const solid = (i) => getComputedStyle(document.documentElement).getPropertyValue(CATS[i % CATS.length]).trim();
const swatch = (i) => h('i', { class: 'swatch', style: { background: color(i) } });

// ── Veri ──────────────────────────────────────────────────────────────────

function viewData() {
  const l = layer();
  const file = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv,.txt,.json', multiple: true, class: 'hidden', onChange: (e) => readFiles([...e.target.files]) });
  const drop = h('div', { class: 'drop' }, icon('upload', 34), h('h2', null, L('Verinizi buraya bırakın', 'Drop your data here')),
    h('p', null, L('Excel, CSV ya da JSON. Her satır bir bağlantı: iki düğüm, başlangıç ve bitiş. Dosya bilgisayarınızdan çıkmaz.', 'Excel, CSV or JSON. One link per row: two nodes, a start and an end. The file never leaves your computer.')),
    h('div', { class: 'actions' }, button(L('Dosya seç', 'Choose file'), () => file.click(), { kind: 'filled' }), button(L('Tablo yapıştır', 'Paste table'), pasteSheet, { kind: 'tinted' })), file);
  const S = l?.S, I = l?.info;
  return [drop,
    S && group(L('Etkin akış', 'Active stream'), [
      kv(L('Ad', 'Name'), l.name), I && h('div', { class: 'row block' }, h('p', null, bigNote())), kv(L('Zaman aralığı', 'Time span'), `${fmt(S.T[0].b)} – ${fmt(last(S.T[S.T.length - 1], S.discrete))}`), kv(L('Zaman türü', 'Time type'), S.discrete ? L('Ayrık', 'Discrete') : L('Sürekli', 'Continuous')),
      kv(L('Düğüm', 'Nodes'), num(I ? I.nodes : S.V.length)), kv(L('Bağlı çift', 'Linked pairs'), num(I ? I.links : S.links.length)), kv(L('Bağlantı aralığı', 'Link intervals'), num(I ? I.intervals : S.links.reduce((s, x) => s + x.times.length, 0))),
      kv(L('Tür', 'Kind'), [S.bipartite && L('iki parçalı', 'bipartite'), S.directed && L('yönlü', 'directed'), S.weighted && L('bağlantı ağırlıklı', 'link-weighted'), S.nodeWeighted && L('düğüm ağırlıklı', 'node-weighted')].filter(Boolean).join(', ') || L('yalın', 'plain')),
      kv(L('Tablo türleri', 'Table types'), codes().join(' + ')),
      I ? h('div', { class: 'row actions-row' }, fullCSV('intervals', L('Bağlantı aralıkları', 'Link intervals')), fullCSV('nodes', L('Düğüm ölçüleri', 'Node measures')), fullCSV('links', L('Bağlantı ölçüleri', 'Link measures'))) : h('div', { class: 'row actions-row' }, button('JSON', () => save(`${slug(l.name)}.json`, JSON.stringify({ name: l.name, ...l.spec }, null, 1), 'application/json'), { kind: 'plain', icon: 'down' }),
        ['links', 'nodes', 'time'].map((k, i) => button(`${codes()[i]}.csv`, () => save(`${slug(l.name)}-${codes()[i]}.csv`, specToCSV(l.spec, show)[k]), { kind: 'plain', icon: 'down', title: L(`${codeName(codes()[i])} tablosunu indir`, `Download the ${codeName(codes()[i])}`) })))]),
    group(L('Örnekler', 'Examples'), EXAMPLES.map((x) => rowButton(L(...x.name), L(...x.note), () => openExample(x)))),
    group(L('Veri biçimi', 'Data format'), [
      rowButton(L('Tablo sözlüğü', 'Table glossary'), L('NT, ET, TT, WT ve birleşimleri: sütunlar, anlamlar, örnek dosyalar', 'NT, ET, TT, WT and their combinations: columns, meanings, sample files'), glossary),
      rowButton(L('Excel şablonunu indir', 'Download the Excel template'), L('Örnek satırlı bağlantı ve düğüm sayfaları, sütun açıklamaları', 'Link and node sheets with sample rows, and column notes'), () => save(L('sablon.xlsx', 'template.xlsx'), new Blob([L(sablonTr, sablonEn)]))),
      h('div', { class: 'row block' }, h('p', null, L('Bağlantı tablosu (zorunlu). Sütun adları Türkçe ya da İngilizce olabilir; yükleme sırasında elle de eşleştirilir.', 'Link table (required). Column names may be Turkish or English; you can also map them by hand on import.')), h('pre', null, 'kaynak,hedef,baslangic,bitis,agirlik\nA,B,2001-05-01,2009-12-31,1\nA,C,2003-01-15,,2'),
        h('p', null, L('Boş bitiş “hâlâ sürüyor” demektir. Zamanlar sayı ya da tarih (2001-05-01, 01.05.2001, 2001-05) olabilir. Tek zaman sütunu varsa bağlantı anlıktır; hiç zaman sütunu yoksa ağ durağandır. Başlıksız “t u v” ve “b e u v” dosyaları da tanınır.', 'An empty end means “still ongoing”. Times may be numbers or dates (2001-05-01, 01.05.2001, 2001-05). With a single time column links are instantaneous; with none the network is static. Header-less “t u v” and “b e u v” files are recognised too.'))),
      h('div', { class: 'row block' }, h('p', null, L('Düğüm, zaman ve ağırlık tabloları isteğe bağlıdır. Hepsini birlikte bırakın ya da tek bir Excel dosyasında ayrı sayfalara koyun.', 'Node, time and weight tables are optional. Drop them together or put them on separate sheets of one Excel file.')), h('pre', null, 'id,baslangic,bitis,agirlik,taraf,grup\nA,1995-01-01,,3,ust,Kuzey'))])];
}
const bigNote = () => L(`Büyük veri kipi. Bütün ölçüler verinin tamamından kesin olarak hesaplanır. Çizim en çok bağlı ${num(Math.min(300, layer().S.V.length))} düğümü, tablolar ilk ${num(BIG.table)} satırı gösterir; tam tablolar CSV olarak iner.`, `Big data mode. Every measure is computed exactly from all of the data. The drawing shows the ${num(Math.min(300, layer().S.V.length))} most linked nodes and tables show the first ${num(BIG.table)} rows; full tables download as CSV.`);
/** Satır sınırı olmayan tablo; metne çevrilmeden doğrudan dosyaya yazılır. */
const fullCSV = (what, title) => button(`${title} (CSV)`, async (e) => {
  const b = e?.currentTarget; if (b) b.disabled = true;
  try { save(`${slug(layer().name)}-${what}.csv`, new Blob([await run('csv', { table: what }, null, { bytes: true })], { type: 'text/csv' })); } catch (x) { if (!x.stopped) toast(message(x.message), 'error'); }
  if (b) b.disabled = false;
}, { kind: 'plain', icon: 'down' });
const partial = (what, title, total) => big() && h('div', { class: 'part' }, h('p', { class: 'foot' }, L(`En büyük ${num(Math.min(total, BIG.table))} satır gösteriliyor, toplam ${num(total)}.`, `Showing the top ${num(Math.min(total, BIG.table))} of ${num(total)} rows.`)), fullCSV(what, L('Tamamını indir', 'Download all')));
/** Akışın sözlükteki tablo kodları: [bağlantı, düğüm, zaman]. */
const codes = () => specToCSV(layer().spec, show).codes;
function glossary() {
  const col = (c) => { const opt = c[0] === '+', [tr, en] = c.replace(/^\+/, '').split('/'); return L(tr, en || tr) + (opt ? L(' (isteğe bağlı)', ' (optional)') : ''); };
  sheet(L('Tablo sözlüğü', 'Table glossary'), [
    h('p', { class: 'foot' }, L('Kodlar harf harf okunur: W ağırlıklı, T zamanlı, N düğüm, E bağlantı, sondaki T tablo. Bağlantı tablosunun başına B iki parçalı, D yönlü için eklenir: BDWTET. Her bağlantı tablosu her düğüm tablosuyla, zaman ve ağırlık tablosuyla birlikte kullanılabilir.', 'Read codes letter by letter: W weighted, T temporal, N node, E edge, final T table. For edge tables add B for bipartite and D for directed: BDWTET. Any edge table works with any node table, time table and weight table.')),
    TABLES.map((x) => group(`${x.code} · ${codeName(x.code)}`, [h('div', { class: 'row block' }, h('p', null, L(...x.note)), h('p', { class: 'cols-line' }, x.cols.map(col).join(' · ')), h('pre', null, x.csv.trim().split('\n').slice(0, 4).join('\n'))),
      h('div', { class: 'row actions-row' }, button(`${x.code}.csv`, () => save(`${x.code}.csv`, x.csv), { kind: 'plain', icon: 'down', title: L(`${x.code} örneğini indir`, `Download the ${x.code} sample`) }))])),
    h('p', { class: 'foot' }, L('Dosya ya da sayfa adını kodla bitirirseniz (satislar-WTET.csv) tür kendiliğinden seçilir.', 'If a file or sheet name ends with the code (sales-WTET.csv), the type is chosen automatically.'))]);
}
const kv = (k, v) => h('div', { class: 'row' }, h('span', { class: 'row-text' }, k), h('span', { class: 'value' }, v));
const rowButton = (title, note, onClick) => h('button', { type: 'button', class: 'row tap', onClick }, h('span', { class: 'row-text' }, title, note && h('small', null, note)), icon('chevron', 16));
const slug = (s) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'akis';

function openExample(x) {
  try {
    let spec;
    if (x.json) spec = x.json;
    else if (x.tables) spec = tablesToSpec(classify(Object.entries(x.tables).map(([name, text]) => ({ name, tab: splitTable(text) }))), x.opts).spec;
    else { const t = splitTable(x.csv), n = x.nodes && splitTable(x.nodes); spec = tableToSpec(t, guessRoles(t), { ...x.opts, nodeTab: n, nodeRoles: n && guessRoles(n, 'nodes') }).spec; }
    if (push(spec, L(...x.name), { reset: true })) go('stream');
  } catch (e) { toast(message(e.message), 'error'); }
}
function pasteSheet() {
  const ta = h('textarea', { class: 'input area', rows: 12, placeholder: 'kaynak,hedef,baslangic,bitis' });
  sheet(L('Tablo yapıştır', 'Paste table'), ta, [{ label: L('Devam', 'Continue'), run: (close) => { if (!ta.value.trim()) return; close(); importText([{ name: L('yapıştırılan', 'pasted'), text: ta.value }]); } }]);
}
/** Dosya → [{ name, text }] ya da Excel sayfa sayfa [{ name, sheet, tab }]. */
async function readFile(f) {
  if (f.size > BIG.bytes && !/\.(xlsx|json)$/i.test(f.name)) return [await headOf(f)];
  const buf = await f.arrayBuffer(), head = new Uint8Array(buf.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4b) return (await readXLSX(buf)).map((s) => ({ name: f.name, sheet: s.name, tab: toTable(s.rows) }));
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error(L('Eski .xls ya da parolalı dosya açılamıyor. Excel’de “Farklı Kaydet” ile parolasız .xlsx olarak kaydedin.', 'Old .xls or password-protected files cannot be opened. Save as .xlsx without a password in Excel.'));
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1254').decode(buf);
  return [{ name: f.name, text }];
}
/** Büyük metin dosyasının ilk 256 KB'ı: sütunları tanımak için yeter; gerisini çekirdek doğrudan dosyadan okur. */
async function headOf(f) {
  const u8 = new Uint8Array(await f.slice(0, 262144).arrayBuffer()), cut = u8.lastIndexOf(10) + 1 || u8.length, part = u8.subarray(0, cut);
  let text = new TextDecoder('utf-8').decode(part), encoding;
  if (text.includes('\uFFFD')) text = new TextDecoder(encoding = 'windows-1254').decode(part);
  const tab = splitTable(text);
  return { name: f.name, tab, blob: f, encoding, rows: Math.round((tab.rows.length / cut) * f.size) };
}
async function readFiles(files) {
  if (!files.length) return;
  try { importText((await Promise.all(files.map(readFile))).flat()); } catch (e) { toast(message(e.message), 'error'); }
}
/** Okunan sayfa ve dosyaları tablo türleriyle eşler. */
const tablesOf = (files) => classify(files.map((f) => ({ name: f.sheet || f.name.replace(/\.\w+$/, ''), file: f.sheet && f.name, title: f.name.replace(/\.\w+$/, ''), tab: f.tab || splitTable(f.text), blob: f.blob, encoding: f.encoding, count: f.rows })));
function importText(files) {
  try {
    const j = files.find((f) => /^\s*\{/.test(f.text || ''));
    if (j) { const s = JSON.parse(j.text); if (!Array.isArray(s.links)) throw new Error(L('JSON içinde "links" dizisi yok', 'JSON has no "links" array')); if (push(readJSON(s), s.name || j.name.replace(/\.json$/i, ''), { reset: true })) go('stream'); return; }
    importSheet(tablesOf(files));
  } catch (e) { toast(message(e.message), 'error'); }
}
/** JSON'daki tarih dizgilerini sayıya çevirir. */
function readJSON(s) {
  let dates = s.timeFormat === 'date';
  const p = (x) => { if (typeof x === 'number') return x; const r = parseTime(x); if (r.date) dates = true; return r.v; };
  const iv = (r) => [p(r[0]), p(r[1]), ...r.slice(2)], T = s.T && (Array.isArray(s.T[0]) ? s.T.map(iv) : iv(s.T));
  const ls = s.links.map((l) => ({ ...l, times: l.times?.map(iv) })), ns = (s.nodes || []).map((n) => (n?.times ? { ...n, times: n.times.map(iv) } : n));
  return { ...s, T, nodes: ns, links: ls, timeFormat: dates ? 'date' : 'number' };
}
const KINDS = () => [['links', L('Bağlantılar', 'Links')], ['nodes', L('Düğümler', 'Nodes')], ['time', L('Gözlem zamanı', 'Observation time')], ['weights', L('Ağırlıklar', 'Weights')], ['skip', L('Alma', 'Do not import')]];
const ROLES = () => {
  const time = [['b', L('Başlangıç', 'Start')], ['e', L('Bitiş', 'End')], ['t', L('Tek an (başlangıç yoksa)', 'Instant (if no start)')]], w = ['w', L('Ağırlık', 'Weight')], ends = [['u', L('Birinci düğüm', 'First node')], ['v', L('İkinci düğüm', 'Second node')]], id = ['id', L('Düğüm adı', 'Node name')];
  return { links: [...ends, ...time, w], nodes: [id, ...time, w, ['side', L('Taraf (üst ya da alt)', 'Side (top or bottom)')], ['group', L('Grup', 'Group')], ['label', L('Etiket', 'Label')]], time: [['id', L('Dönem adı', 'Period name')], ...time], weights: [...ends, id, ...time, w], skip: [] };
};
/** İçe aktarma ekranı: her tablonun türü, sütunları ve akışın türü. */
function importSheet(tables) {
  const ends = tables.filter((t) => t.kind === 'links').flatMap((t) => t.tab.rows.map((r) => [r[t.roles.u], r[t.roles.v]])), A = new Set(ends.map((x) => x[0])), overlap = ends.some((x) => A.has(x[1])), hint = (k) => tables.map((t) => t[k]).find((x) => x !== undefined);
  const o = { bipartite: hint('bipartite') ?? (!overlap && ends.length > 2), directed: hint('directed') ?? false, discrete: false, from: '', to: '' }, name = tables.find((t) => t.kind === 'links')?.title || tables[0].title;
  const err = h('p', { class: 'error', hidden: true }), box = h('div'), what = h('p', { class: 'foot kind-line' });
  const used = () => tables.filter((t) => t.kind !== 'skip');
  const say = () => {
    const at = (k) => used().filter((t) => t.kind === k), timed = at('links').some((t) => ['b', 'e', 't'].some((r) => t.roles[r] !== undefined));
    what.textContent = `${used().map((t) => tableCode(t, o)).join(' + ')}. ${timed ? '' : L('Bağlantı tablosunda zaman sütunu yok: bağlantılar gözlemin tamamında var sayılır.', 'The link table has no time column: links hold for the whole observation.')}`;
    box.querySelectorAll('[data-code]').forEach((el) => { const t = tables[+el.dataset.code]; el.textContent = t.kind === 'skip' ? '' : `${tableCode(t, o)} · ${codeName(tableCode(t, o))}`; });
  };
  const one = (t, i) => {
    const { tab } = t, cols = [['', L('Yok', 'None')], ...Array.from({ length: tab.cols }, (_, k) => [String(k), tab.header?.[k] || `${L('Sütun', 'Column')} ${k + 1}`])];
    const pick = ([r, label]) => field(label, select(cols, t.roles[r] === undefined ? '' : String(t.roles[r]), (v) => { if (v === '') delete t.roles[r]; else t.roles[r] = +v; say(); }));
    return group(tables.length > 1 ? t.name : L('Tablo', 'Table'), [
      h('div', { class: 'table-scroll' }, h('table', null, tab.header && h('thead', null, h('tr', null, tab.header.map((c) => h('th', null, c)))), h('tbody', null, tab.rows.slice(0, tables.length > 1 ? 3 : 5).map((r) => h('tr', null, r.map((c) => h('td', null, c))))))),
      field(L('Tablo türü', 'Table type'), select(KINDS(), t.kind, (v) => { t.kind = v; t.roles = v === 'skip' ? {} : guessRoles(tab, v === 'weights' ? (guessRoles(tab, 'links').v !== undefined ? 'links' : 'nodes') : v); draw(); }), h('span', { 'data-code': i })),
      t.kind !== 'skip' && h('details', { class: 'map', open: tables.length === 1 }, h('summary', { class: 'row' }, L('Sütunları eşleştir', 'Map columns')), ROLES()[t.kind].map(pick))], t.count ? L(`Yaklaşık ${num(t.count)} satır`, `About ${num(t.count)} rows`) : L(`${num(tab.rows.length)} satır`, `${num(tab.rows.length)} rows`));
  };
  const draw = () => { box.replaceChildren(...tables.map(one)); say(); };
  draw();
  sheet(L('Veriyi içe aktar', 'Import data'), [
    box,
    group(L('Akış türü', 'Stream kind'), [
      toggle(L('İki parçalı', 'Bipartite'), o.bipartite, (v) => { o.bipartite = v; say(); }, L('Birinci sütun üst, ikinci sütun alt düğümler', 'First column top, second column bottom nodes')),
      toggle(L('Yönlü', 'Directed'), o.directed, (v) => { o.directed = v; say(); }, L('Birinciden ikinciye', 'From first to second')),
      toggle(L('Ayrık zaman', 'Discrete time'), o.discrete, (v) => { o.discrete = v; }, L('Zaman tam sayılardan oluşur, [2,4] üç andır', 'Time is made of integers, [2,4] is three instants'))]),
    what,
    group(L('Gözlem aralığı T', 'Observation span T'), [field(L('Başlangıç', 'Start'), input('', (v) => { o.from = v; }, { placeholder: tables.some((t) => t.kind === 'time') ? L('zaman tablosundan', 'from the time table') : L('verideki ilk an', 'first time in data') })), field(L('Bitiş', 'End'), input('', (v) => { o.to = v; }, { placeholder: tables.some((t) => t.kind === 'time') ? L('zaman tablosundan', 'from the time table') : L('verideki son an', 'last time in data') }))], L('T bütün ölçülerin paydasındadır. Gözlem veriden önce başladıysa ya da sonra bittiyse elle yazın.', 'T is the denominator of every measure. Enter it if observation started before or ended after the data.')), err],
  [{ label: L('Aktar', 'Import'), run: async (close) => {
    try {
      if (used().some((t) => t.blob) || used().reduce((s, t) => s + t.tab.rows.length, 0) > BIG.rows) return await importBig(used(), o, name, close, box);
      const kinds = { bipartite: o.bipartite, directed: o.directed, discrete: o.discrete }, auto = tablesToSpec(used(), kinds), Ts = [auto.spec.T].flat();
      const T = o.from || o.to ? [o.from ? parse(o.from) : Ts[0], o.to ? parse(o.to) : Ts[Ts.length - 1]] : undefined;
      if (T && T[1] < T[0]) throw new Error(L('T bitişi başlangıcından önce', 'T ends before it starts'));
      const r = T ? tablesToSpec(used(), { ...kinds, T }) : auto;
      if (push(r.spec, name, { reset: true })) { close(); go('stream'); if (r.warnings.length) toast(message(r.warnings.join(' ')), 'error'); }
    } catch (e) { err.textContent = message(e.message); err.hidden = false; err.scrollIntoView({ block: 'end' }); }
  } }]);
}

/** Büyük tabloları çekirdeğe akıtır. */
async function importBig(tables, o, name, close, box) {
  if (tables.some((t) => t.kind === 'weights')) throw new Error(L('Ayrı ağırlık tablosu büyük veride okunamıyor; ağırlığı bağlantı tablosuna sütun olarak ekleyin.', 'A separate weight table cannot be read with big data; add the weight as a column of the link table.'));
  const esc = (x) => (/["\t\n]/.test(x ?? '') ? `"${x.replace(/"/g, '""')}"` : x ?? '');
  const options = { bipartite: o.bipartite, directed: o.directed, discrete: o.discrete };
  if (o.from && o.to) options.T = [parse(o.from), parse(o.to)];
  else if (o.from || o.to) throw new Error(L('Büyük veride gözlem aralığının iki ucunu da yazın ya da ikisini de boş bırakın.', 'With big data, enter both ends of the observation span or leave both empty.'));
  if (options.T && options.T[1] < options.T[0]) throw new Error(L('T bitişi başlangıcından önce', 'T ends before it starts'));
  const rank = { time: 0, nodes: 1, links: 2 };
  const source = { options, tables: [...tables].sort((a, b) => rank[a.kind] - rank[b.kind]).map((t) => (t.blob ? { kind: t.kind, roles: { ...t.roles }, delim: t.tab.delim, header: !!t.tab.header, blob: t.blob, encoding: t.encoding }
    : { kind: t.kind, roles: { ...t.roles }, delim: '\t', header: false, blob: new Blob(chunks(t.tab.rows, (r) => `${r.map(esc).join('\t')}\n`)) })) };
  const bar = h('i'), wait = h('div', { class: 'wait' }, h('span', { class: 'spinner' }), h('span', null, L('Veri okunuyor', 'Reading data')), h('div', { class: 'progress' }, bar));
  const old = [...box.childNodes], key = `k${++seq}`;
  box.replaceChildren(wait);
  clear();
  try {
    const { info, report } = await core.open(key, source, (p) => { bar.style.width = `${p * 100}%`; });
    if (await adopt(key, name, info, { source }, { reset: true, timeFormat: report.timeFormat })) { close(); go('stream'); if (report.warnings.length) toast(message(report.warnings.join(' ')), 'error'); }
  } catch (e) { box.replaceChildren(...old); render(); throw e; }
}
function chunks(rows, f) { const out = []; for (let i = 0; i < rows.length; i += 5000) out.push(rows.slice(i, i + 5000).map(f).join('')); return out; }

// ── Akış ──────────────────────────────────────────────────────────────────

let player = null;
function viewStream() {
  const S = layer().S, a = S.T[0].b, b = last(S.T[S.T.length - 1], S.discrete), gv = new GraphView();
  const facts = h('div', { class: 'tiles small' }), when = h('output', { class: 'when' });
  const slider = h('input', { type: 'range', min: a, max: b, step: S.discrete ? 1 : (b - a) / 1000 || 1, value: app.t, 'aria-label': L('Zaman', 'Time'), onInput: (e) => { stop(); at(+e.target.value, true); } });
  const view = newStream(460, { onTime: (t) => { stop(); at(t); } }).set(S);
  gv.set(S, inducedGraph(S));
  const at = (t, move) => {
    app.t = t; if (move) view.setTime(t);
    slider.value = t; slider.style.setProperty('--p', `${((t - a) / (b - a || 1)) * 100}%`); when.textContent = fmt(t, (b - a) / 400);
    const I = instant(S, t); gv.show(I);
    if (big()) { exact(t); return; }
    say(I);
  };
  const say = (I) => facts.replaceChildren(tile(L('Düğüm', 'Nodes'), I.nodes.length ?? I.nodes), tile(L('Bağlantı', 'Links'), I.links.length ?? I.links), tile(L('Yoğunluk δ(t)', 'Density δ(t)'), I.density), tile(L('Ort. derece', 'Avg. degree'), I.dExp), tile(L('Geçişlilik', 'Transitivity'), I.cc));
  // Büyük veride anlık ölçüler bütün akıştan, sırayla ve yalnız son istenen an için gelir.
  let want = null, busy = false;
  const exact = async (t) => {
    want = t;
    if (busy) return;
    busy = true;
    while (want !== null && facts.isConnected) { const x = want; want = null; try { const I = await run('instant', { t: x, cap: 0 }); if (facts.isConnected) say(I); } catch { break; } }
    busy = false;
  };
  const play = button('', () => (player ? stop() : start()), { kind: 'round filled', icon: 'play', title: L('Oynat', 'Play') });
  const face = (n, t) => { play.replaceChildren(icon(n, 18)); play.title = t; play.setAttribute('aria-label', t); };
  const stop = () => { cancelAnimationFrame(player); player = null; face('play', L('Oynat', 'Play')); };
  const start = () => {
    face('pause', L('Duraklat', 'Pause'));
    let t = app.t >= b ? a : app.t, prev = performance.now();
    const tick = (n) => { if (!slider.isConnected) return stop(); t += ((n - prev) / 14000) * (b - a); prev = n; if (t >= b) { at(b, true); return stop(); } at(S.discrete ? Math.floor(t) : t, true); player = requestAnimationFrame(tick); };
    player = requestAnimationFrame(tick);
  };
  requestAnimationFrame(() => at(app.t, true));
  return [big() && h('p', { class: 'foot' }, bigNote()), card(null, view.el, h('div', { class: 'scrub' }, play, slider, when), h('p', { class: 'foot' }, L('Noktalı çizgi düğümün mevcut olduğu, mavi çizgi iki düğümün bağlı olduğu zamandır. Zamanı seçmek için dokunun, kaydırmak için sürükleyin.', 'Dotted lines show node presence, blue lines show when two nodes are linked. Tap to choose a time, drag to pan.'), S.nodeWeighted && L(' Gri şeridin kalınlığı düğüm ağırlığıdır.', ' The grey band shows node weight.')),
      S.bipartite && h('div', { class: 'actions' }, SIDES().map(([k, t]) => button(t, projectionSheet(k, t), { kind: 'tinted' })))),
    card(L('Seçilen andaki çizge Gₜ', 'Graph at the selected time Gₜ'), S.bipartite && legend([[L('üst düğüm', 'top node'), 0], [L('alt düğüm', 'bottom node'), 1]]), gv.el, facts)];
}
const legend = (xs) => h('div', { class: 'legend' }, xs.map(([t, i]) => h('span', null, swatch(i), t)));
const tile = (label, v, sym, info) => h(info ? 'button' : 'div', { class: `tile ${info ? 'tap' : ''}`, type: info ? 'button' : undefined, onClick: info && (() => sheet(label, h('div', { class: 'explain' }, sym && h('p', { class: 'formula' }, sym), h('p', null, info)))) }, h('span', { class: 'tile-label' }, label), h('span', { class: 'tile-value' }, typeof v === 'string' ? v : num(v)), sym && h('span', { class: 'tile-sym' }, sym));

// ── Ölçüler ───────────────────────────────────────────────────────────────

function viewMeasures() {
  const S = layer().S, items = [['global', L('Akış', 'Stream')], ['time', L('Zaman', 'Time')], ['nodes', L('Düğümler', 'Nodes')], ['links', L('Bağlantılar', 'Links')]];
  if (S.weighted || S.nodeWeighted || S.bipartite || S.directed) items.push(['ext', L('Uzantı', 'Extension')]);
  if (!items.some(([k]) => k === app.sub.measures)) app.sub.measures = 'global';
  return [sub('measures', items, L('Ölçü düzeyi', 'Measure level')), later('overview', null, (r) => ({ global: () => globalTiles(r.metrics, r.bipartite?.m), time: () => timeCharts(r.series, r.weightSeries, r), nodes: () => nodeTable(r), links: () => linkTable(r), ext: () => extension(r) })[app.sub.measures]())];
}
function globalTiles(m, bip) {
  const sec = (t, xs) => [h('h3', { class: 'sec' }, t), h('div', { class: 'tiles' }, xs.filter(Boolean))];
  return [
    ...sec(L('Boyut', 'Size'), [
      tile(L('Düğüm sayısı', 'Number of nodes'), m.n, 'n = |W| / |T|', L('Her düğüm, mevcut olduğu süre oranında sayılır. Hep mevcut olan düğüm 1, zamanın yarısında mevcut olan 0,5 katkı verir. [1] bölüm 4', 'Each node counts in proportion to its presence. [1] section 4')),
      tile(L('Bağlantı sayısı', 'Number of links'), m.m, 'm = |E| / |T|', L('Her bağlantı, sürdüğü zaman oranında sayılır; rastgele bir andaki beklenen bağlantı sayısıdır. [1] bölüm 4', 'Each link counts in proportion to its duration; the expected number of links at a random time. [1] section 4')),
      tile(L('Düğüm süresi', 'Node duration'), dur(m.k), 'k = |W| / |V|', L('Rastgele bir düğümün beklenen mevcudiyet süresi. [1] bölüm 4', 'Expected presence of a random node. [1] section 4')),
      tile(L('Bağlantı süresi', 'Link duration'), dur(m.l), 'l = |E| / |V⊗V|', L('Rastgele bir düğüm çiftinin beklenen bağlı kalma süresi. [1] bölüm 4', 'Expected linked time of a random pair. [1] section 4')),
      tile(L('Kapsama', 'Coverage'), m.cov, 'cov = |W| / |T×V|', L('Düğümlerin zamanı ne kadar doldurduğu. 1 ise bütün düğümler hep mevcuttur (bağlantı akışı). [1] bölüm 3', 'How much of T×V is filled. 1 means a link stream. [1] section 3')),
      tile(L('Tekdüzelik', 'Uniformity'), m.uniformity, '⋓ = Σ|Tᵤ∩Tᵥ| / Σ|Tᵤ∪Tᵥ|', L('Düğümlerin mevcudiyet zamanlarının örtüşmesi. [1] bölüm 4', 'Overlap of node presence times. [1] section 4')),
      tile(L('Sıkılık', 'Compactness'), m.compactness, 'c = |W| / |T′×V′|', L('1 ise bütün düğümler aynı tek aralıkta mevcuttur. [1] bölüm 4', '1 means all nodes share one presence interval. [1] section 4'))]),
    ...sec(L('Yoğunluk ve derece', 'Density and degree'), [
      bip && tile(L('İki parçalı yoğunluk', 'Bipartite density'), bip.density, 'δ, ⊤×⊥', L('İki parçalı akışta kullanılması gereken yoğunluk: yalnız üst-alt çiftleri olası sayılır. [2] bölüm 3', 'The density to use for bipartite streams: only top-bottom pairs are possible. [2] section 3')),
      tile(L('Yoğunluk', 'Density'), m.density, 'δ = Σ|Tᵤᵥ| / Σ|Tᵤ∩Tᵥ|', L('Var olabilecek bağlantıların ne kadarının var olduğu: rastgele bir an ve o anda mevcut iki düğüm alındığında bağlı olma olasılığı. [1] bölüm 5', 'Probability that two nodes present at a random time are linked. [1] section 5')),
      tile(L('Ortalama düğüm derecesi', 'Average node degree'), m.dV, 'd(V) = Σ (|Tᵥ|/|W|)·d(v)', L('Derecelerin mevcudiyetle ağırlıklı ortalaması. [1] bölüm 8', 'Presence-weighted mean degree. [1] section 8')),
      tile(L('Ortalama zaman derecesi', 'Average time degree'), m.dT, 'd(T)', L('Anlık derecelerin düğüm sayısıyla ağırlıklı zaman ortalaması. [1] bölüm 8', 'Time average of degree weighted by nodes present. [1] section 8')),
      tile(L('Akışın derecesi', 'Degree of the stream'), m.dS, 'd(S) = 2|E| / |T×V|', L('T×V içinden rastgele bir (t,v) için beklenen derece. [1] bölüm 8', 'Expected degree over T×V. [1] section 8')),
      tile(L('Beklenen derece', 'Expected degree'), m.dSExp, 'd̂(S) = 2|E| / |W|', L('Yalnız mevcut düğümler üzerinden beklenen derece. [1] bölüm 8', 'Expected degree over W only. [1] section 8'))]),
    ...sec(L('Kümelenme', 'Clustering'), [
      tile(L('Düğüm kümelenmesi', 'Node clustering'), m.ccV, 'cc(V)', L('Düğümlerin kümelenme katsayılarının mevcudiyetle ağırlıklı ortalaması. [1] bölüm 9', 'Presence-weighted mean clustering coefficient. [1] section 9')),
      tile(L('Zaman kümelenmesi', 'Time clustering'), m.ccT, 'cc(T)', L('Anlık geçişliliğin düğüm sayısıyla ağırlıklı ortalaması. [1] bölüm 9', 'Time average of instantaneous transitivity. [1] section 9')),
      tile(L('Akış kümelenmesi', 'Stream clustering'), m.ccS, 'cc(S)', L('Anlık kümelenmenin T×V üzerindeki ortalaması. [1] bölüm 9', 'Mean instantaneous clustering over T×V. [1] section 9')),
      tile(L('Geçişlilik oranı', 'Transitivity ratio'), m.tr, 'tr = |▿| / |∨|', L('Bağlı üçlülerin üçgen olma olasılığı. [1] bölüm 9', 'Probability that a connected triplet is a triangle. [1] section 9'))]),
    group(null, [kv(L('Bağlantı akışı mı (düğümler hep mevcut)', 'Link stream (nodes always present)'), num(m.isLinkStream)), kv(L('Çizge eşdeğeri mi (hiç değişmiyor)', 'Graph-equivalent (no dynamics)'), num(m.isGraphEquivalent))], L('Bir ölçünün tanımı için üstüne dokunun. [1] Latapy, Viard, Magnien 2018. [2] Latapy, Magnien, Viard 2021.', 'Tap a measure for its definition. [1] Latapy, Viard, Magnien 2018. [2] Latapy, Magnien, Viard 2021.'))];
}
const toTime = (t) => { app.t = layer().S.discrete ? Math.round(t) : t; go('stream'); };
function timeCharts(series, ws, r) {
  const f = (t) => fmt(t), one = (key, title, max) => card(title, stepChart(series, key, { fmt: f, max, label: title, onTime: toTime }));
  return [r.binned && h('div', { class: 'part' }, h('p', { class: 'foot' }, L(`Akış ${num(r.cells)} kez değişiyor. Eğriler ${num(series.length)} eşit süreli dilimin tam ortalamalarıdır.`, `The stream changes ${num(r.cells)} times. The curves are exact means over ${num(series.length)} equal time slices.`)), fullCSV('series', L('Bütün anlar', 'All instants'))), h('div', { class: 'charts' }, one('nodes', L('Mevcut düğüm |Vₜ|', 'Nodes present |Vₜ|')), one('links', L('Etkin bağlantı |Eₜ|', 'Active links |Eₜ|')), one('dExp', L('Beklenen derece d̂(t)', 'Expected degree d̂(t)')), one('density', L('Yoğunluk δ(t)', 'Density δ(t)'), 1), one('cc', L('Geçişlilik cc(t)', 'Transitivity cc(t)'), 1), one('ccMean', L('Ortalama kümelenme cc(Gₜ)', 'Mean clustering cc(Gₜ)'), 1),
      ws && [layer().S.weighted && [['weight', L('Ortalama bağlantı ağırlığı ω(t)', 'Mean link weight ω(t)')], ['strength', L('Ortalama güç s(t)', 'Mean strength s(t)')], ['tr', L('Ağırlıklı geçişlilik (çarpım)', 'Weighted transitivity (product)')]], layer().S.nodeWeighted && [['nodeWeight', L('Ortalama düğüm ağırlığı', 'Mean node weight')]]].filter(Boolean).flat().map(([k, t]) => card(t, stepChart(ws, k, { fmt: f, label: t, onTime: toTime })))),
    card(r.binned ? L('Zaman dilimleri', 'Time slices') : L('Bütün anlar', 'All instants'), table([{ key: 'b', label: L('Başlangıç', 'Start'), num: 1, fmt: (x) => fmt(x) }, { key: 'e', label: L('Bitiş', 'End'), num: 1, fmt: (x) => fmt(x) }, ...[['nodes', '|Vₜ|'], ['links', '|Eₜ|'], ['k', 'kₜ'], ['l', 'lₜ'], ['d', 'd(t)'], ['dExp', 'd̂(t)'], ['density', 'δ(t)'], ['cc', 'cc(t)'], ['ccMean', 'cc(Gₜ)']].map(([key, label]) => ({ key, label, num: 1 }))], series, { name: 'zaman', search: false, onRow: (r) => toTime((r.b + r.e) / 2) })),
    h('p', { class: 'foot' }, L('Eğride bir ana dokunursanız Akış ekranı o anda açılır.', 'Tap a chart to open the Stream view at that time.'))];
}
const nodeCol = () => ({ key: 'id', label: L('Düğüm', 'Node'), fmt: (x, r) => r?.label || layer().S.label.get(x) || x });
const sideOf = (id, x) => ((x?.side || layer().S.side.get(id)) === 'top' ? L('üst', 'top') : L('alt', 'bottom'));
function nodeTable(r) {
  const S = layer().S, rows = [...r.nodes].map(([id, m]) => ({ id, ...m, side: sideOf(id, m), ...(r.weighted ? { strength: r.weighted.n.get(id).strength } : {}), ...(r.nodeWeight ? { nodeWeight: r.nodeWeight.node.get(id).mean } : {}), ...(r.directed ? r.directed.n.get(id) : {}) }));
  const cols = [nodeCol(), S.bipartite && { key: 'side', label: L('Taraf', 'Side') }, { key: 'n', label: 'nᵥ', num: 1, title: L('Mevcudiyet oranı |Tᵥ|/|T|', 'Presence ratio |Tᵥ|/|T|') }, { key: 'degree', label: L('Derece', 'Degree'), num: 1, title: 'd(v) = |N(v)| / |T|' }, { key: 'expDegree', label: L('Bekl. derece', 'Exp. degree'), num: 1, title: 'd̂(v)' }, { key: 'density', label: L('Yoğunluk', 'Density'), num: 1, title: 'δ(v)' }, { key: 'cc', label: L('Kümelenme', 'Clustering'), num: 1, title: 'cc(v)' }, { key: 'ccMeanPresent', label: L('Ort. anlık küm.', 'Mean inst. cc'), num: 1, title: '∫ ccₜ(v)/|Tᵥ| dt' }, r.weighted && { key: 'strength', label: L('Güç', 'Strength'), num: 1, title: 's(v)' }, r.nodeWeight && { key: 'nodeWeight', label: L('Ağırlık', 'Weight'), num: 1, title: 'ω(v) = ∫ω(t,v)dt / |T|' }, ...(r.directed ? [['dOut', 'd⁺'], ['dIn', 'd⁻']].map(([key, label]) => ({ key, label, num: 1 })) : [])].filter(Boolean);
  return card(L('Düğüm ölçüleri', 'Node measures'), partial('nodes', '', layer().info?.nodes), table(cols, rows, { name: 'dugumler', sort: { key: 'degree', dir: -1 } }));
}
function linkTable(r) {
  return card(L('Bağlantı ölçüleri', 'Link measures'), partial('links', '', layer().info?.links), table([{ key: 'u', label: L('Birinci', 'First') }, { key: 'v', label: L('İkinci', 'Second') }, { key: 'presence', label: L('Süre', 'Duration'), num: 1, title: '|Tᵤᵥ|' }, { key: 'm', label: 'mᵤᵥ', num: 1, title: '|Tᵤᵥ|/|T|' }, { key: 'density', label: L('Yoğunluk', 'Density'), num: 1, title: 'δ(uv)' }, { key: 'uniformity', label: L('Tekdüzelik', 'Uniformity'), num: 1, title: '⋓(u,v)' }, ...(layer().S.weighted ? [{ key: 'weight', label: L('Ort. ağırlık', 'Mean weight'), num: 1, title: 'ω(uv) = ∫ω(t,uv)dt / |T|' }, { key: 'wMin', label: 'ω min', num: 1 }, { key: 'wMax', label: 'ω max', num: 1 }] : [])].filter(Boolean), r.links, { name: 'baglantilar', sort: { key: 'presence', dir: -1 } }));
}
function extension(r) {
  const out = [], tiles = (xs) => h('div', { class: 'tiles' }, xs);
  if (r.bipartite) {
    const m = r.bipartite.m;
    out.push(h('h3', { class: 'sec' }, L('İki parçalı', 'Bipartite')), tiles([tile(L('Üst düğüm', 'Top nodes'), m.nTop, 'n⊤'), tile(L('Alt düğüm', 'Bottom nodes'), m.nBottom, 'n⊥'), tile(L('Üst ort. derece', 'Top avg. degree'), m.dTop, 'd⊤'), tile(L('Alt ort. derece', 'Bottom avg. degree'), m.dBottom, 'd⊥'), tile(L('İki parçalı yoğunluk', 'Bipartite density'), m.density, 'δ = m·|T| / Σ|Tᵤ∩Tᵥ|', L('Bir üst ve bir alt düğüm birlikte mevcutken bağlı olma olasılığı. [2] bölüm 3', 'Probability that a top and a bottom node present together are linked. [2] section 3')), tile(L('Geçişlilik', 'Transitivity'), m.tr, '|⋈| / |N|', L('a-b-c-d yollarından a ile d’si de bağlı olanların payı. [2] bölüm 3', 'Share of a-b-c-d paths whose ends are also linked. [2] section 3'))]),
      card(L('Jaccard kümelenmesi ve artıklık', 'Jaccard clustering and redundancy'), later('bipartiteNode', null, (N) => table([nodeCol(), { key: 'side', label: L('Taraf', 'Side') }, { key: 'ccJaccard', label: 'cc(v)', num: 1, title: L('Jaccard tabanlı', 'Jaccard based') }, { key: 'redundancy', label: 'rc(v)', num: 1, title: L('Komşu çiftlerinden, v dışında ortak komşusu olanların payı', 'Share of neighbour pairs with another common neighbour') }], [...N].map(([id, x]) => ({ id, ...x, side: sideOf(id, x) })), { name: 'iki-parcali', sort: { key: 'redundancy', dir: -1 } }), { ask: L('Komşuların komşuları üzerinden hesaplanır.', 'Computed over neighbours of neighbours.') })),
      card([h('h3', null, L('Çiftlerin ortaklığı', 'Pair overlap')), select([['top', L('Üst düğümler', 'Top nodes')], ['bottom', L('Alt düğümler', 'Bottom nodes')]], app.form.jac ||= 'top', (x) => { app.form.jac = x; render(); })], h('p', { class: 'foot' }, L('Jaccard, ortak komşulukların birleşik komşuluğa oranıdır; çok bağlantılı düğümün büyüklük etkisini giderir.', 'Jaccard is the shared neighbourhood over the joint one; it removes the size effect of highly linked nodes.')), later('jaccardPairs', { side: app.form.jac }, (x) => table([{ key: 'u', label: L('Birinci', 'First') }, { key: 'v', label: L('İkinci', 'Second') }, { key: 'jaccard', label: 'Jaccard cc(uv)', num: 1 }, { key: 'common', label: L('Ort. ortak komşu', 'Mean common'), num: 1, title: '∫|Nₜ(u)∩Nₜ(v)|dt / |T|' }], x, { name: 'jaccard', sort: { key: 'jaccard', dir: -1 } }))),
      card(L('Beşli kümelenme cc*', 'Quintuplet clustering cc*'), later('bipartiteFive', null, (x) => [tiles([tile(L('Beşli geçişlilik', 'Quintuplet transitivity'), x.tr, 'a-b-c-d-e, f')]), table([nodeCol(), { key: 'cc', label: 'cc*(v)', num: 1 }], [...x.node].map(([id, cc]) => ({ id, cc })), { name: 'cc-yildiz', sort: { key: 'cc', dir: -1 } })], { ask: L('Bütün beş düğümlü yolları sayar; yoğun veride uzun sürebilir.', 'Counts all five-node paths; can take long on dense data.') })));
  }
  if (r.weighted) {
    const m = r.weighted.m; app.form.kind ||= 'product'; app.form.alpha ??= 0.5;
    const kinds = [['product', L('Çarpım', 'Product')], ['mean', L('Aritmetik', 'Arithmetic')], ['geometric', L('Geometrik', 'Geometric')], ['max', L('En büyük', 'Max')], ['min', L('En küçük', 'Min')]], k = app.form.kind;
    const d = (id) => r.nodes.get(id).degree;
    out.push(h('h3', { class: 'sec' }, L('Ağırlıklı', 'Weighted')), tiles([tile('ω min', m.wMin), tile('ω max', m.wMax), tile(L('Ortalama ağırlık', 'Mean weight'), m.wMean, '⟨ω⟩'), tile(L('Yoğunluk, var olanlara göre', 'Density, present links'), m.densityMaxPresent, 'Σ∫ω / ωmax·|E|', L('Var olan her bağlantı en büyük ağırlıkta olsaydı. [2] bölüm 2', 'Against all present links at maximal weight. [2] section 2')), tile(L('Yoğunluk, tüm olasılara göre', 'Density, possible links'), m.densityMaxPossible, 'Σ∫ω / ωmax·|T×V⊗V|', L('Bütün çiftler en büyük ağırlıkla hep bağlı olsaydı. [2] bölüm 2', 'Against all pairs always linked at maximal weight. [2] section 2')), m.wMax <= 1 && m.wMin >= 0 && tile(L('Yoğunluk, kesinlik', 'Density, certainty'), m.densityCertainty, 'Σ∫ω / |T×V⊗V|', L('Ağırlık 0 ile 1 arasında bağlantının var olma kesinliği ise. [2] bölüm 2', 'When weights are certainties in [0,1]. [2] section 2'))].filter(Boolean)),
      card(L('Güç ve ağırlıklı kümelenme', 'Strength and weighted clustering'), h('div', { class: 'list flat' }, field(L('Üçlünün değeri', 'Triplet value'), select(kinds, k, (v) => { app.form.kind = v; render(); })), field(L('α (derece ile gücün dengesi)', 'α (degree vs strength)'), input(app.form.alpha, (v) => { const x = Number(v.replace(',', '.')); if (Number.isFinite(x)) { app.form.alpha = x; render(); } }, { inputMode: 'decimal' }))),
        tiles([tile(L('Ağırlıklı geçişlilik', 'Weighted transitivity'), m.tr[k], `tr (${kinds.find((x) => x[0] === k)[1]})`), tile(L('Derece ve güç ilintisi', 'Degree-strength correlation'), m.degreeStrength, 'r(d, s)', L('Düğümlerin derecesi ile gücü arasındaki Pearson ilintisi. 1’e yakınsa ağırlık, komşu sayısıyla birlikte artar. [2] bölüm 2', 'Pearson correlation between node degree and strength. Near 1, weight grows with the number of neighbours. [2] section 2'))]),
        table([nodeCol(), { key: 'strength', label: 's(v)', num: 1, title: L('Güç', 'Strength') }, { key: 'deg', label: 'd(v)', num: 1 }, { key: 'mix', label: 'd·(s/d)^α', num: 1 }, { key: 'cc', label: 'cc(v)', num: 1 }, { key: 'barrat', label: 'cc Barrat', num: 1 }, { key: 'near', label: 'δω(N(v))', num: 1, title: L('Komşuluğun ağırlıklı yoğunluğu: olası bütün bağlar ωmax ağırlığında olsaydı', 'Weighted density of the neighbourhood, against all possible links at ωmax') }], [...r.weighted.n].map(([id, x]) => ({ id, strength: x.strength, deg: d(id), mix: d(id) ? d(id) * (x.strength / d(id)) ** app.form.alpha : 0, cc: x.cc[k], barrat: x.ccBarrat, near: x.ccDensity })), { name: 'agirlikli', sort: { key: 'strength', dir: -1 } })));
  }
  if (r.weighted) out.push(card(L('Eşik değiştikçe', 'As the threshold changes'), h('p', { class: 'foot' }, L('Sτ, ağırlığı τ ve üstü olan bağlantıları tutar. Eğriler hangi eşikte yapının dağıldığını gösterir.', 'Sτ keeps links with weight at least τ. The curves show at which threshold the structure falls apart.')), later('thresholdCurve', null, (x) => {
    if (x.length < 2) return h('p', { class: 'empty' }, L('Bütün ağırlıklar aynı; eşik bir şey değiştirmez.', 'All weights are equal; a threshold changes nothing.'));
    const xs = x.map((q, i) => ({ ...q, b: i ? x[i - 1].tau : Math.min(0, q.tau), e: q.tau })).filter((q) => q.e > q.b), f = (v) => num(v, 2);
    return [h('div', { class: 'charts' }, [['m', L('Bağlantı sayısı m', 'Number of links m')], ['density', L('Yoğunluk δ', 'Density δ'), 1], ['tr', L('Geçişlilik tr', 'Transitivity tr'), 1]].map(([k, t, max]) => card(t, stepChart(xs, k, { fmt: f, max, label: t })))), table([{ key: 'tau', label: 'τ', num: 1 }, { key: 'm', label: 'm', num: 1 }, { key: 'density', label: 'δ', num: 1 }, { key: 'degree', label: 'd(S)', num: 1 }, { key: 'tr', label: 'tr', num: 1 }, { key: 'pairs', label: L('Bağlı çift', 'Linked pairs'), num: 1 }], x, { name: 'esik', search: false })];
  })));
  if (r.nodeWeight) {
    const m = r.nodeWeight;
    out.push(h('h3', { class: 'sec' }, L('Düğüm ağırlıkları', 'Node weights')), tiles([tile('ω min', m.wMin), tile('ω max', m.wMax), tile(L('Ortalama düğüm ağırlığı', 'Mean node weight'), m.wMean, '⟨ω⟩', L('W üzerindeki ortalama: rastgele bir anda mevcut rastgele bir düğümün beklenen ağırlığı.', 'Mean over W: expected weight of a random node present at a random time.'))]),
      card(L('Düğüm ağırlığı', 'Node weight'), table([nodeCol(), { key: 'mean', label: 'ω(v)', num: 1, title: '∫ω(t,v)dt / |T|' }, { key: 'meanPresent', label: L('Mevcutken', 'While present'), num: 1, title: '∫ω(t,v)dt / |Tᵥ|' }, { key: 'wMin', label: 'min', num: 1 }, { key: 'wMax', label: 'max', num: 1 }], [...m.node].map(([id, x]) => ({ id, ...x })), { name: 'dugum-agirliklari', sort: { key: 'mean', dir: -1 } })));
  }
  if (r.directed) {
    const m = r.directed.m;
    out.push(h('h3', { class: 'sec' }, L('Yönlü', 'Directed')), tiles([tile(L('Yönlü yoğunluk', 'Directed density'), m.density, 'Σ|Tᵤ,ᵥ| / Σ|Tᵤ∩Tᵥ|', L('Olası çiftler sıralıdır ve döngüleri de içerir. [2] bölüm 4', 'Pairs are ordered and include loops. [2] section 4')), tile(L('Karşılıklı bağlantı', 'Symmetric links'), m.symmetric), tile(L('Döngü', 'Loops'), m.loops), tile(L('Çevrimsel geçişlilik', 'Cyclic transitivity'), m.trCyclic, 'u→v→w→u'), tile(L('Geçişli geçişlilik', 'Transitive transitivity'), m.trTransitive, 'u→v→w, u→w'), tile(L('Giriş ve çıkış ilintisi', 'In-out correlation'), m.inOut, 'r(d⁻, d⁺)', L('Çok bağlantı alan düğümler çok bağlantı da veriyor mu? [2] bölüm 4', 'Do nodes that receive many links also send many? [2] section 4'))]),
      card(L('Yönlü düğüm ölçüleri', 'Directed node measures'), table([nodeCol(), ...[['dOut', 'd⁺'], ['dIn', 'd⁻'], ['sOut', 's⁺'], ['sIn', 's⁻'], ['ccOut', 'cc⁺'], ['ccIn', 'cc⁻'], ['ccCyclic', L('cc çevrimsel', 'cc cyclic')], ['ccTransitive', L('cc geçişli', 'cc transitive')]].map(([key, label]) => ({ key, label, num: 1 }))], [...r.directed.n].map(([id, x]) => ({ id, ...x })), { name: 'yonlu', sort: { key: 'dOut', dir: -1 } })));
  }
  return out;
}

// ── Yapı ──────────────────────────────────────────────────────────────────

const ivText = (r) => `${r.openLeft ? ']' : '['}${fmt(r.b)}, ${fmt(r.e)}${r.openRight ? '[' : ']'}`;
const brief = (xs) => (xs.length > 40 ? `${xs.slice(0, 40).join(', ')} … (+${num(xs.length - 40)})` : xs.join(', '));
const box = (r) => Object.fromEntries(r.nodes.map((v) => [v, [[r.b, r.e]]]));
function withStream(build, height = 340) {
  const v = newStream(height, { onTime: (t) => { app.t = t; } }).set(layer().S);
  return [card(null, v.el), build(v)];
}
/** Kümeleri listeler; seçilen satır çizimde boyanır. */
function clusterList(v, rows, name) {
  const cols = [{ key: 'names', label: L('Düğümler', 'Nodes') }, { key: 'size', label: L('Boyut', 'Size'), num: 1 }, { key: 'iv', label: L('Zaman', 'Time') }, { key: 'dur', label: L('Süre', 'Duration'), num: 1 }];
  const data = rows.map((r) => ({ ...r, names: brief(r.nodes), size: r.nodes.length, iv: ivText(r), dur: r.e - r.b + (layer().S.discrete ? 1 : 0) }));
  const top = [...data].sort((a, b) => b.size - a.size || b.dur - a.dur);
  requestAnimationFrame(() => v.mark(top.slice(0, 5).map((r, i) => ({ cluster: box(r), color: solid(i) }))));
  return table(cols, top, { name, onRow: (r) => { v.mark([{ cluster: box(r), color: solid(0) }]); v.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
}
function viewStructure() {
  const S = layer().S, k = sub('structure', [['cliques', L('Klikler', 'Cliques')], ['comp', L('Bileşenler', 'Components')], ['cores', L('Çekirdekler', 'Cores')]], L('Yapı türü', 'Structure type'));
  const body = {
    cliques: () => withStream((v) => card(S.bipartite ? L('En büyük kompakt iki parçalı klikler', 'Maximal compact bipartite cliques') : L('En büyük kompakt klikler', 'Maximal compact cliques'), later('cliques', null, (r) => { const min = app.form.minClique || 2, f = r.filter((c) => c.nodes.length >= min); return [h('p', { class: 'foot' }, r.length >= 20000 ? L('İlk 20.000 klik gösteriliyor.', 'Showing the first 20,000 cliques.') : L(`${num(r.length)} klik bulundu. En büyük 5’i çizimde boyalı; birini seçmek için satıra dokunun.`, `${num(r.length)} cliques. The largest 5 are highlighted; tap a row to pick one.`)), h('div', { class: 'list flat' }, field(L('En az düğüm', 'Minimum nodes'), input(min, (x) => { app.form.minClique = Math.max(2, parseInt(x, 10) || 2); render(); }, { inputMode: 'numeric' }))), clusterList(v, f, 'klikler')]; }))),
    comp: () => {
      app.form.comp ||= 'strong';
      return [withStream((v) => card([h('h3', null, L('Bağlı bileşenler', 'Connected components')), select([['strong', L('Güçlü', 'Strong')], ['weak', L('Zayıf', 'Weak')], ['max', L('En büyük güçlü kompakt', 'Maximal strong compact')]], app.form.comp, (x) => { app.form.comp = x; render(); })],
        app.form.comp === 'weak' ? later('weak', null, (r) => {
          requestAnimationFrame(() => v.mark(r.slice(0, 8).map((c, i) => ({ cluster: c, color: solid(i) }))));
          return [h('p', { class: 'foot' }, L(`${num(r.total)} zayıf bağlı bileşen. Zaman yönü gözetilmez.`, `${num(r.total)} weakly connected components. Time order is ignored.`)), r.total > r.length && h('p', { class: 'foot' }, L(`İlk ${num(r.length)} bileşen listeleniyor.`, `Listing the first ${num(r.length)} components.`)), table([{ key: 'i', label: '#', num: 1 }, { key: 'names', label: L('Düğümler', 'Nodes') }, { key: 'size', label: L('Boyut', 'Size'), num: 1 }], r.map((c, i) => ({ i: i + 1, c, names: brief(Object.keys(c)), size: Object.keys(c).length })), { name: 'zayif-bilesenler', onRow: (x) => v.mark([{ cluster: x.c, color: solid((x.i - 1) % 8) }]) })];
        }) : app.form.comp === 'strong' ? later('strong', null, (r) => [h('p', { class: 'foot' }, L(`${num(r.total)} bileşen W’yi parçalara ayırır: her anda o anki çizgenin bir bileşeni.`, `${num(r.total)} components partition W: at each time, a component of the graph at that time.`), r.total > r.length && L(` En büyüğü ${num(r.largest)} düğümlü. İlk ${num(r.length)} bileşen listeleniyor.`, ` The largest has ${num(r.largest)} nodes. Listing the first ${num(r.length)}.`)), clusterList(v, r, 'bilesenler')])
          : later('strongClusters', null, (r) => [h('p', { class: 'foot' }, L(`${num(r.length)} küme; birbirinin üstüne binebilir. Erişilebilirlik akışının en büyük kompakt klikleridir.`, `${num(r.length)} clusters, possibly overlapping: maximal compact cliques of the reachability stream.`)), clusterList(v, r, 'guclu-kumeler')], { ask: L('Aynı anda birbirine erişen her çift için bağlantı kurar; büyük bileşenlerde uzun sürebilir.', 'Links every pair that can reach each other at the same time; long for large components.') }))),
      card(L('Bağlılık', 'Connectedness'), later('connected', null, (r) => h('div', { class: 'tiles' }, tile(L('Zayıf bağlı', 'Weakly connected'), r.weak), tile(L('Güçlü bağlı', 'Strongly connected'), r.strong))))];
    },
    cores: () => withStream((v) => card(L('k-çekirdekler ve k-kabuklar', 'k-cores and k-shells'), later('cores', null, (r) => {
      const { max } = r, k = Math.min(app.form.core ?? max, max), one = (f) => { const c = {}; for (const x of r) if (f(x)) (c[x.id] ||= []).push([x.b, x.e]); return c; };
      const paint = (k) => v.mark([{ cluster: one((x) => x.core >= k), color: solid(0) }]);
      requestAnimationFrame(() => paint(k));
      const W = r.shells.reduce((s, x) => s + x.time, 0) || 1;
      return [h('p', { class: 'foot' }, L(`En yüksek çekirdek ${max}. Boyalı alan seçilen k için k-çekirdektir.`, `Highest core is ${max}. The highlighted area is the k-core for the chosen k.`)),
        max < 8 ? segmented(Array.from({ length: max + 1 }, (_, i) => [i, `k = ${i}`]), k, (x) => { app.form.core = x; paint(x); }, 'k') : field('k', input(k, (x) => { app.form.core = Math.max(0, Math.min(max, parseInt(x, 10) || 0)); paint(app.form.core); }, { inputMode: 'numeric' })),
        table([{ key: 'k', label: 'k', num: 1 }, { key: 'share', label: L('k-kabuk payı', 'k-shell share'), num: 1 }, { key: 'n', label: L('Düğüm', 'Nodes'), num: 1 }], r.shells.map((x) => ({ k: x.k, share: x.time / W, n: x.n })), { name: 'kabuklar', search: false }),
        h('h3', { class: 'sec' }, L('Çekirdek sayıları', 'Core numbers')), r.total > r.length && h('p', { class: 'foot' }, L(`En yüksek ${num(r.length)} kayıt, toplam ${num(r.total)}.`, `Top ${num(r.length)} of ${num(r.total)} records.`)), table([nodeCol(), { key: 'core', label: L('Çekirdek', 'Core'), num: 1 }, { key: 'iv', label: L('Zaman', 'Time') }], r.map((x) => ({ ...x, iv: ivText(x) })), { name: 'cekirdekler', sort: { key: 'core', dir: -1 } })];
    })))
  };
  void S;
  return [k, body[app.sub.structure]()];
}

// ── Yollar ────────────────────────────────────────────────────────────────

const nodeSelect = (v, set) => (big() ? input(v, (x) => set(x.trim()), { 'aria-label': L('Düğüm', 'Node') }) : pickNode(v, set));
const pickNode = (v, set) => select(layer().S.V.map((x) => [x, layer().S.label.get(x) || x]), v, set);
const timeInput = (v, set) => input(show(v), (x) => { try { set(parse(x)); } catch (e) { toast(message(e.message), 'error'); } });
function pathForm() {
  const S = layer().S, f = (app.form.path ||= {});
  if (f.key !== layer().key) Object.assign(f, { key: layer().key, u: S.V[0], v: S.V[S.V.length - 1], a: S.times.get(S.V[0])[0]?.b ?? S.T[0].b, w: last(S.times.get(S.V[S.V.length - 1]).at(-1) ?? S.T.at(-1), S.discrete), gamma: 0, delay: 0, result: null });
  return f;
}
const spread = (r) => [tile(L('Çap', 'Diameter'), r.diameter, 'max ∂', L('W’nin iki öğesi arasındaki en büyük sonlu uzaklık. [1] bölüm 14', 'Largest finite distance between elements of W. [1] section 14')), tile(L('En uzun gecikme', 'Lapse'), dur(r.lapse), 'max ℓ', L('En büyük sonlu gecikme (lapse). [1] bölüm 14', 'Largest finite latency. [1] section 14')), tile(L('Taşma zamanı', 'Flood time'), dur(r.floodTime), 'max T', L('Bir öğeden diğerine erişmek için gereken en büyük sonlu süre; sürekli zamanda üst sınırdır. [1] bölüm 14', 'Largest finite time to reach; a supremum in continuous time. [1] section 14'))];
/** Çok düğümlü akışta çift çift tablo yerine dağılım. */
function pairStats(r) {
  const n = layer().info?.nodes ?? layer().S.V.length, all = n * (n - 1);
  return [h('div', { class: 'tiles' }, spread(r), tile(L('Erişilen çift', 'Reachable pairs'), all ? r.reached / all : 0), tile(L('Ortalama uzaklık', 'Mean distance'), r.reached ? r.hops / r.reached : 0, '⟨∂⟩', L('Erişilen çiftler üzerinden.', 'Over reachable pairs.')), tile(L('Ortalama gecikme', 'Mean latency'), dur(r.reached ? r.lat / r.reached : 0), '⟨ℓ⟩', L('Erişilen çiftler üzerinden.', 'Over reachable pairs.'))),
    table([{ key: 'd', label: L('Uzaklık', 'Distance'), num: 1 }, { key: 'k', label: L('Çift sayısı', 'Pairs'), num: 1 }, { key: 's', label: L('Pay', 'Share'), num: 1 }], r.histogram.map((k, d) => ({ d, k, s: r.reached ? k / r.reached : 0 })).filter((x) => x.k), { name: 'uzaklik-dagilimi', search: false })];
}
const numIn = (v, set) => input(v, (x) => { const n = Number(String(x).replace(',', '.')); if (n >= 0) set(n); else toast(L('Sıfır ya da büyük bir sayı girin', 'Enter a number ≥ 0'), 'error'); }, { inputMode: 'decimal' });
function viewPaths() {
  const S = layer().S, f = pathForm();
  const head = sub('paths', [['find', L('Yol bul', 'Find')], ['reach', L('Erişim', 'Reach')], ['pairs', L('Çiftler', 'Pairs')], ['central', L('Merkezilik', 'Centrality')]], L('Yol işlemi', 'Path operation'));
  const body = {
    find: () => {
      const v = newStream(340, { onTime: (t) => { app.t = t; } }).set(S), res = h('div');
      const runIt = () => { res.replaceChildren(later('paths', { from: [f.a, f.u], to: [f.w, f.v], gamma: f.gamma, nodeDelay: f.delay }, (r) => {
        const K = [['foremostPath', L('Öncü yol', 'Foremost'), L('En erken varan', 'Arrives earliest')], ['shortestPath', L('En kısa yol', 'Shortest'), L('En az atlama', 'Fewest hops')], ['fastestPath', L('En hızlı yol', 'Fastest'), L('En az süre', 'Least duration')], ['shortestFastestPath', L('En kısa en hızlı yol', 'Shortest fastest'), L('En hızlıların en kısası', 'Shortest among fastest')], ['fastestShortestPath', L('En hızlı en kısa yol', 'Fastest shortest'), L('En kısaların en hızlısı', 'Fastest among shortest')]];
        if (!r.foremostPath) { v.mark([], null); return h('p', { class: 'empty' }, L(`${fmt(f.a)} anındaki ${f.u} ile ${fmt(f.w)} anındaki ${f.v} arasında yol yok. Uzunluk, gecikme ve erişme süresi sonsuzdur.`, `No path from ${f.u} at ${fmt(f.a)} to ${f.v} at ${fmt(f.w)}. Distance, latency and time to reach are infinite.`)); }
        const pick = (k) => { v.mark([], r[k].hops); list.querySelectorAll('.pathrow').forEach((x) => x.classList.toggle('on', x.dataset.k === k)); };
        const list = h('div', { class: 'list flat' }, K.map(([k, t, n]) => h('button', { type: 'button', class: 'row tap pathrow', 'data-k': k, onClick: () => pick(k) }, h('span', { class: 'row-text' }, t, h('small', null, n), h('small', { class: 'hops' }, r[k].hops.length ? r[k].hops.map((x) => `${x.u} → ${x.v} (${fmt(x.t)})`).join(',  ') : L('Beklemek yeter', 'Waiting is enough'))), h('span', { class: 'value two' }, h('span', null, L(`${r[k].length} atlama`, `${r[k].length} hops`)), h('span', null, L('süre ', 'duration ') + dur(r[k].duration)), h('span', null, L('erişme ', 'reach ') + dur(r[k].timeToReach))))));
        requestAnimationFrame(() => pick('foremostPath'));
        return list;
      })); };
      requestAnimationFrame(runIt);
      const set = (k) => (x) => { f[k] = x; runIt(); };
      return [h('div', { class: 'cols' }, group(L('Nereden', 'From'), [field(L('Düğüm u', 'Node u'), nodeSelect(f.u, set('u'))), field(L('Zaman α', 'Time α'), timeInput(f.a, set('a')))]), group(L('Nereye', 'To'), [field(L('Düğüm v', 'Node v'), nodeSelect(f.v, set('v'))), field(L('Zaman ω', 'Time ω'), timeInput(f.w, set('w')))]), group(L('Gecikme', 'Delay'), [field(L('Bağlantı γ', 'Link γ'), numIn(f.gamma, set('gamma'))), field(L('Düğüm γ′', 'Node γ′'), numIn(f.delay, set('delay')))])), card(null, v.el), card(L('Yollar', 'Paths'), res)];
    },
    reach: () => {
      const v = newStream(340, {}).set(S), res = h('div');
      const runIt = () => res.replaceChildren(later('reachable', { from: [f.a, f.u], kind: (app.form.tree ||= 'foremost') }, (r) => {
        const c = {}; for (const x of r.cluster) (c[x.id] ||= []).push([x.b, x.e]);
        const hops = r.tree.links.flatMap((l) => l.times.map((t) => ({ t: t[0], u: l.u, v: l.v }))).sort((a, b) => a.t - b.t);
        requestAnimationFrame(() => v.mark([{ cluster: c, color: solid(0) }]));
        const kind = app.form.tree, K = { foremost: [L('Çağlayan', 'Cascade'), L('Her düğüme en erken varış', 'Earliest arrival at every node')], shortest: [L('En kısa yol ağacı', 'Shortest path tree'), L('Her düğüme en az atlama', 'Fewest hops to every node')], fastest: [L('En hızlı yol ağacı', 'Fastest path tree'), L('Her düğüme en kısa süren yol', 'Least duration to every node')] }[kind];
        return [h('p', { class: 'foot' }, L(`${num(Object.keys(c).length)} / ${num(layer().info?.nodes ?? S.V.length)} düğüme erişiliyor. Boyalı alan erişilebilir küme R(r).`, `${num(Object.keys(c).length)} of ${num(layer().info?.nodes ?? S.V.length)} nodes reached. The highlighted area is R(r).`)),
          segmented([['foremost', L('Öncü', 'Foremost')], ['shortest', L('En kısa', 'Shortest')], ['fastest', L('En hızlı', 'Fastest')]], kind, (x) => { app.form.tree = x; runIt(); }, L('Ağaç türü', 'Tree type')),
          h('p', { class: 'foot' }, `${K[1]}. ${r.covered < r.reached ? L(`Erişilen ${num(r.reached)} düğümün ${num(r.covered)} tanesi ağaçta; ötekilerin en iyi yolu ağaçtaki yollarla çelişiyor.`, `${num(r.covered)} of ${num(r.reached)} reached nodes are in the tree; the best paths of the others conflict with paths already in it.`) : ''} ${r.isTree ? L('Akışın kendisi de bu kökten bir ağaçtır.', 'The stream itself is a tree from this root.') : ''}`),
          h('div', { class: 'actions' }, button(L(`${K[0]}: akış olarak aç`, `Open ${K[0].toLowerCase()} as a stream`), () => { if (push(r.tree, `${K[0]} (${fmt(f.a)}, ${f.u})`)) go('stream'); }, { kind: 'tinted' })),
          table([{ key: 't', label: L('Varış', 'Arrival'), num: 1, fmt: (x) => fmt(x) }, { key: 'u', label: L('Önceki', 'From') }, { key: 'v', label: L('Düğüm', 'Node') }, { key: 'w', label: L('Erişme süresi', 'Time to reach'), num: 1 }], hops.map((x) => ({ ...x, w: x.t - f.a })), { name: 'agac' })];
      }));
      requestAnimationFrame(runIt);
      const set = (k) => (x) => { f[k] = x; runIt(); };
      return [group(L('Kök r = (α, u)', 'Root r = (α, u)'), [field(L('Düğüm u', 'Node u'), nodeSelect(f.u, set('u'))), field(L('Zaman α', 'Time α'), timeInput(f.a, set('a')))]), card(null, v.el), card(L('Erişilebilir küme ve yol ağaçları', 'Reachable cluster and path trees'), res)];
    },
    pairs: () => card(L('Uzaklık ve gecikme', 'Distance and latency'), later('summary', null, (r) => {
      if (!r.distance) return pairStats(r);
      const rows = [...r.distance].flatMap(([u, m]) => [...m].filter(([v]) => v !== u).map(([v, d]) => ({ u, v, d, l: r.latency.get(u).get(v) }))), ok = rows.filter((x) => x.d < Infinity).length;
      return [h('div', { class: 'tiles' }, spread(r), tile(L('Erişilen çift', 'Reachable pairs'), rows.length ? ok / rows.length : 0)),
        table([{ key: 'u', label: L('Nereden', 'From') }, { key: 'v', label: L('Nereye', 'To') }, { key: 'd', label: L('Uzaklık', 'Distance'), num: 1, title: '∂(u,v)' }, { key: 'l', label: L('Gecikme', 'Latency'), num: 1, title: 'ℓ(u,v)' }], rows, { name: 'ciftler', sort: { key: 'd', dir: 1 } })];
    }, { ask: L('Her düğümden her düğüme, bütün başlangıç anları için hesaplanır.', 'Computed from every node to every node for all starting times.') })),
    central: () => {
      const c = (app.form.close ||= { cost: 'distance', gamma: 1 }), t = app.t;
      return [card([h('h3', null, L(`Yakınlık, t = ${fmt(t)}`, `Closeness, t = ${fmt(t)}`))], h('div', { class: 'list flat' }, field('t', timeInput(t, (x) => { app.t = x; fixTime(); render(); })), field(L('Maliyet', 'Cost'), select([['distance', L('Uzunluk ∂', 'Length ∂')], ['time', L('Süre + γ·∂', 'Time + γ·∂')]], c.cost, (x) => { c.cost = x; render(); })), c.cost === 'time' && field('γ', numIn(c.gamma, (x) => { c.gamma = x; render(); }))),
        later('closeness', { t, ...c }, (r) => table([nodeCol(), { key: 'c', label: 'Cₜ(v)', num: 1 }], [...r].map(([id, x]) => ({ id, c: x })), { name: 'yakinlik', sort: { key: 'c', dir: -1 } }))),
      card(L(`Bir anın aradalığı, t = ${fmt(t)}`, `Betweenness at one time, t = ${fmt(t)}`), h('p', { class: 'foot' }, L('B(t,v): düğümden tam o anda geçen yolların payı. Yalnız herkesin aynı anda kullanmak zorunda olduğu geçişlerde sıfırdan büyüktür.', 'B(t,v): share of paths through the node at exactly that time. Positive only where paths must cross at that instant.')),
        later('betweennessAt', { t }, (r) => [h('div', { class: 'tiles' }, tile(L('Anın aradalığı', 'Betweenness of the time'), r.time, 'B(t)')), table([nodeCol(), { key: 'b', label: 'B(t,v)', num: 1 }], r.node.map(([id, b]) => ({ id, b })), { name: 'an-aradaligi', sort: { key: 'b', dir: -1 } })], { ask: L('Aşağıdaki kesin hesap kadar ağırdır.', 'As heavy as the exact computation below.') })),
      card(L('Aradalık', 'Betweenness'), h('p', { class: 'foot' }, L('En kısa en hızlı yolların ne kadarının düğümden geçtiği, bütün başlangıç ve bitiş anları üzerinden kesin integralle.', 'Share of shortest fastest paths through the node, integrated exactly over all start and end times.')),
        later('betweenness', null, (r) => { const all = layer().S.T.reduce((s, x) => s + x.e - x.b, 0) ** 2; return table([nodeCol(), { key: 'b', label: 'B(v)', num: 1 }, { key: 'n', label: 'B(v)/|T|²', num: 1 }], [...r].map(([id, b]) => ({ id, b, n: all ? b / all : 0 })), { name: 'aradalik', sort: { key: 'b', dir: -1 } }); }, { ask: L('Her kaynaktan her hedefe bütün yollar kesin olarak sayılır; hesap veri büyüdükçe hızla ağırlaşır. Başladıktan sonra kalan süre gösterilir, istediğiniz an durdurabilirsiniz.', 'All paths from every source to every target are counted exactly; the work grows quickly with the data. The remaining time is shown once it starts, and you can stop at any time.') }))];
    },
  };
  return [head, body[app.sub.paths]()];
}

// ── Kümeler ───────────────────────────────────────────────────────────────

/** "a: 1-4, 5-8; b: 5..9" → küme. Aralık yazılmazsa düğümün bütün zamanı alınır. */
function parseCluster(text) {
  const S = layer().S, out = {}, names = [...S.V].sort((a, b) => b.length - a.length);
  for (const part of text.split(/[;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const id = names.find((v) => part === v || (part.startsWith(v) && /^\s*:/.test(part.slice(v.length)))) || (big() ? part.replace(/\s*:[^:]*$/, '') : undefined);
    if (!id) throw new Error(L(`Bilinmeyen düğüm: "${part.split(':')[0]}"`, `Unknown node: "${part.split(':')[0]}"`));
    const rest = part.slice(id.length).replace(/^\s*:/, '').trim();
    const all = [[S.T[0].b, last(S.T.at(-1), S.discrete)]];
    const ivs = rest ? rest.split(',').map((r) => { const m = r.trim().split(/\s*\.\.\s*/); const p = m.length === 2 ? m : r.trim().split(/(?<=[\d\s])\s*-\s*(?=\d)/); if (p.length !== 2) throw new Error(L(`Aralık okunamadı: "${r.trim()}". Örnek: 1..4`, `Cannot read interval "${r.trim()}". Example: 1..4`)); return [parse(p[0]), parse(p[1])]; }) : all;
    for (const [b, e] of ivs) if (e < b) throw new Error(L('Aralığın sonu başından önce', 'Interval ends before it starts'));
    (out[id] ||= []).push(...ivs);
  }
  if (!Object.keys(out).length) throw new Error(L('Küme boş', 'Empty cluster'));
  return out;
}
function clusterSheet(i = null) {
  const S = layer().S, old = i === null ? null : app.clusters[i], pick = new Set(), st = { name: old?.name || String.fromCharCode(65 + (app.clusters.length % 26)), a: S.T[0].b, b: last(S.T.at(-1), S.discrete) };
  const ta = h('textarea', { class: 'input area', rows: 5, value: old ? Object.entries(old.set).map(([v, ivs]) => `${v}: ${ivs.map((x) => `${show(x[0])}..${show(x[1])}`).join(', ')}`).join('\n') : '' }), err = h('p', { class: 'error', hidden: true });
  const chips = h('div', { class: 'chips' }, S.V.slice(0, 200).map((v) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onClick: (e) => { const on = !pick.has(v); on ? pick.add(v) : pick.delete(v); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, S.label.get(v) || v)));
  sheet(old ? L('Kümeyi düzenle', 'Edit cluster') : L('Yeni küme', 'New cluster'), [
    group(null, field(L('Ad', 'Name'), input(st.name, (x) => { st.name = x.trim() || st.name; }))),
    group(L('Düğüm ve zaman seç', 'Pick nodes and time'), [h('div', { class: 'row block' }, chips), field(L('Başlangıç', 'Start'), timeInput(st.a, (x) => { st.a = x; })), field(L('Bitiş', 'End'), timeInput(st.b, (x) => { st.b = x; })), h('div', { class: 'row actions-row' }, button(L('Kümeye ekle', 'Add to cluster'), () => { if (!pick.size) return toast(L('Önce düğüm seçin', 'Pick nodes first')); ta.value = [ta.value.trim(), ...[...pick].map((v) => `${v}: ${show(st.a)}..${show(st.b)}`)].filter(Boolean).join('\n'); pick.clear(); chips.querySelectorAll('[aria-pressed=true]').forEach((x) => x.setAttribute('aria-pressed', 'false')); }, { kind: 'tinted' }))], L('Farklı düğümlere farklı zamanlar vermek için birkaç kez ekleyin.', 'Add several times to give different nodes different times.')),
    group(L('Küme', 'Cluster'), h('div', { class: 'row block' }, ta), L('Her satır bir düğüm: a: 1..4, 5..8', 'One node per line: a: 1..4, 5..8')), err],
  [{ label: L('Kaydet', 'Save'), run: (close) => { try { const c = { name: st.name, set: parseCluster(ta.value) }; if (app.clusters.some((x, j) => x.name === c.name && j !== i)) throw new Error(L('Bu adda bir küme var', 'A cluster with this name exists')); if (old) app.clusters[i] = c; else app.clusters.push(c); close(); render(); } catch (e) { err.textContent = message(e.message); err.hidden = false; } } }]);
}
/** Etkin akışta karşılığı olan kümeler. */
const family = () => Object.fromEntries(app.clusters.map((c) => [c.name, Object.fromEntries(Object.entries(c.set).filter(([v]) => big() || layer().S.times.has(v)))]).filter(([, s]) => Object.keys(s).length));
function viewClusters() {
  const F = family(), names = Object.keys(F), S = layer().S;
  const v = newStream(340, {}).set(S);
  requestAnimationFrame(() => v.mark(names.slice(0, 8).map((k, i) => ({ cluster: F[k], color: solid(i) }))));
  const list = group(L('Küme ailesi', 'Family of clusters'), [app.clusters.map((c, i) => h('div', { class: 'row' }, swatch(i), h('button', { type: 'button', class: 'row-text linkish', onClick: () => clusterSheet(i) }, c.name, h('small', null, Object.keys(c.set).slice(0, 8).join(', ') + (Object.keys(c.set).length > 8 ? '…' : ''))), button('', () => { app.clusters.splice(i, 1); render(); }, { kind: 'round', icon: 'trash', title: L('Kümeyi sil', 'Delete cluster') }))), h('div', { class: 'row actions-row' }, button(L('Küme ekle', 'Add cluster'), () => clusterSheet(), { kind: 'plain', icon: 'plus' }))],
    L('Küme, W’nin bir alt kümesidir: her düğümün kümeye ait olduğu zamanlar ayrı seçilir. Düğüm tablosundaki grup sütunu buraya kendiliğinden gelir.', 'A cluster is a subset of W: each node belongs to it at chosen times. The group column of a node table is loaded here automatically.'));
  if (!names.length) return [card(null, v.el), list];
  return [card(null, legend(names.slice(0, 8).map((k, i) => [k, i])), v.el), list, later('clusters', { family: F }, (r) => [
    names.length > 1 && h('div', { class: 'tiles' }, tile(L('Küme içi yoğunluk', 'Intra-cluster density'), r.family.intra, 'δ(F)', L('Aynı kümedeki iki düğümün bağlı olma olasılığı. [1] bölüm 11', 'Probability that two nodes in the same cluster are linked. [1] section 11')), tile(L('Kümeler arası yoğunluk', 'Inter-cluster density'), r.family.inter, 'δ̄(F)', L('Farklı kümelerdeki iki düğümün bağlı olma olasılığı. [1] bölüm 11', 'Probability that two nodes in different clusters are linked. [1] section 11'))),
    card([h('h3', null, L('Küme ölçüleri', 'Cluster measures')), names.length > 1 && button(L('Bölüm akışını aç', 'Open quotient stream'), () => transform('quotient', { family: F }, L('Bölüm akışı', 'Quotient stream')), { kind: 'tinted' })], table([{ key: 'k', label: L('Küme', 'Cluster') }, { key: 'n', label: 'n', num: 1 }, { key: 'density', label: 'δ(C)', num: 1, title: S.bipartite ? L('İki parçalı yoğunluk', 'Bipartite density') : L('Yoğunluk', 'Density') }, !S.bipartite && { key: 'external', label: 'δ̄(C)', num: 1, title: L('Dış yoğunluk', 'External density') }, { key: 'di', label: L('İç derece', 'Internal degree'), num: 1, title: 'd(C)' }, { key: 'de', label: L('Dış derece', 'External degree'), num: 1, title: 'd̄(C)' }, { key: 'avg', label: L('Ort. iç derece', 'Avg. internal'), num: 1, title: 'd_C' }, { key: 'clique', label: L('Klik', 'Clique'), fmt: (x) => num(x) }].filter(Boolean), names.map((k) => ({ k, ...r.each[k], di: r.each[k].degrees.internal, de: r.each[k].degrees.external, avg: r.each[k].degrees.avg })), { name: 'kumeler' })),
    card(L('Kümedeki düğümler', 'Nodes in clusters'), table([{ key: 'k', label: L('Küme', 'Cluster') }, nodeCol(), { key: 'int', label: 'd_C(v)', num: 1, title: L('İç derece', 'Internal degree') }, { key: 'ext', label: 'd̄_C(v)', num: 1, title: L('Dış derece', 'External degree') }], names.flatMap((k) => [...r.each[k].degrees.nodes].map(([id, x]) => ({ k, id, ...x }))), { name: 'kume-dugumleri' })),
    group(L('Komşuluk N(C)', 'Neighbourhood N(C)'), names.map((k) => rowButton(`N(${k})`, L('Kümedeki düğümlerin o andaki komşularını yeni küme olarak ekle', 'Add the neighbours of the cluster at each time as a new cluster'), () => { const name = `N(${k})`, set = r.each[k].degrees.neighborhood; if (!Object.keys(set).length) return toast(L('Kümenin komşusu yok', 'The cluster has no neighbours')); const i = app.clusters.findIndex((c) => c.name === name); if (i < 0) app.clusters.push({ name, set }); else app.clusters[i] = { name, set }; render(); }))),
    names.map((k) => card(L(`${k} kümesinin aradalığı`, `Betweenness of ${k}`), later('betweennessOf', { X: F[k] }, (x) => h('div', { class: 'tiles' }, tile('B(X)', x)), { ask: L('Kümeye uğrayan en kısa en hızlı yollar.', 'Shortest fastest paths that meet the cluster.') }))).slice(0, 6)])];
}

// ── Dönüştür ──────────────────────────────────────────────────────────────

async function transform(kind, args, name, other) {
  const from = layer(), key = `k${++seq}`, job = { kind, args, other };
  try { const r = await core.derive(from, job, key, BIG.rows); if (r.info ? await adopt(key, name, r.info, { from, args: job }) : push({ ...r, timeFormat: from.spec.timeFormat }, name)) { go('stream'); toast(L(`“${name}” açıldı. Bütün ekranlar artık bu akışı çözümlüyor.`, `“${name}” opened. All views now analyse this stream.`)); return true; } }
  catch (e) { if (!e.stopped) toast(message(e.message), 'error'); }
  return false;
}
const SIDES = () => [['top', L('Üst izdüşüm', 'Top projection'), L('Ortak alt komşusu olan üst düğümler bağlanır', 'Top nodes are linked by common bottom neighbours')], ['bottom', L('Alt izdüşüm', 'Bottom projection'), L('Ortak üst komşusu olan alt düğümler bağlanır', 'Bottom nodes are linked by common top neighbours')]];
/** kod, ad, formül, ne işe yarar. x ortak komşu sayısı, a ve b derece, k ortak komşunun derecesi, p ve q bağlantı ağırlıkları. */
const PROJECTIONS = () => [
  ['count', L('Ortak komşu sayısı', 'Common neighbours'), 'x = |Nₜ(u)∩Nₜ(v)|', L('Makaledeki ağırlıklı izdüşüm. O anda paylaşılan komşu sayısı.', 'The weighted projection of the paper: neighbours shared at that time.')],
  ['none', L('Ağırlıksız', 'Unweighted'), 'x ≥ 1', L('Makaledeki yalın izdüşüm: en az bir ortak komşu.', 'The plain projection of the paper: at least one common neighbour.')],
  ['jaccard', L('Jaccard (anlık)', 'Jaccard (at each time)'), 'x / |Nₜ(u)∪Nₜ(v)|', L('Ortaklığı iki düğümün bütün komşularına böler; komşusu çok olanın herkese yakın görünmesini önler.', 'Divides overlap by all neighbours of both nodes, so well-connected nodes do not look close to everyone.')],
  ['global', L('Jaccard (bütün gözlem)', 'Jaccard (whole observation)'), '|N(u)∩N(v)| / |N(u)∪N(v)|', L('Bütün süre üzerinden tek bir benzerlik; bağlantı boyunca sabit kalır.', 'One similarity over the whole span, constant along the link.')],
  ['dice', 'Dice', '2x / (dₜ(u)+dₜ(v))', L('Jaccard’a benzer, ortaklığa iki kat değer verir.', 'Like Jaccard, giving overlap double value.')],
  ['cosine', L('Kosinüs (Salton)', 'Cosine (Salton)'), 'x / √(dₜ(u)·dₜ(v))', L('Dereceleri çok farklı düğümleri Jaccard’dan daha az cezalandırır.', 'Penalises very different degrees less than Jaccard.')],
  ['overlap', L('Örtüşme (Simpson)', 'Overlap (Simpson)'), 'x / min(dₜ(u), dₜ(v))', L('Küçük düğümün komşuları büyüğün içindeyse 1 olur.', 'Equals 1 when the neighbours of the smaller node are all shared.')],
  ['newman', 'Newman', 'Σ 1 / (dₜ(w)−1)', L('Kalabalık bir ortak komşu az, iki kişilik bir ortak komşu çok sayılır.', 'A crowded common neighbour counts little, one shared by only two counts fully.')],
  ['resource', L('Kaynak paylaşımı', 'Resource allocation'), 'Σ 1 / dₜ(w)', L('Her ortak komşu bir birimlik kaynağını komşularına eşit böler.', 'Each common neighbour splits one unit equally among its neighbours.')],
  ['adamic', 'Adamic-Adar', 'Σ 1 / ln dₜ(w)', L('Kalabalık ortak komşuları daha yumuşak biçimde azaltır.', 'Discounts crowded common neighbours more gently.')],
  ['mean', L('Ağırlık ortalaması', 'Mean of weights'), 'Σ (ω(u,w)+ω(v,w)) / 2', L('İki bağlantının ağırlık ortalamasını toplar.', 'Sums the mean weight of the two links.')],
  ['product', L('Ağırlık çarpımı', 'Product of weights'), 'Σ ω(u,w)·ω(v,w)', L('İki bağ da güçlüyse yüksektir.', 'High when both links are strong.')],
  ['min', L('En küçük ağırlık', 'Minimum weight'), 'Σ min(ω(u,w), ω(v,w))', L('Zayıf olan bağ belirler.', 'The weaker link decides.')],
  ['max', L('En büyük ağırlık', 'Maximum weight'), 'Σ max(ω(u,w), ω(v,w))', L('Güçlü olan bağ belirler.', 'The stronger link decides.')],
  ['weightedCosine', L('Ağırlıklı kosinüs', 'Weighted cosine'), 'Σ ω(u,w)·ω(v,w) / (‖ωᵤ‖·‖ωᵥ‖)', L('İki düğümün ağırlık dağılımı ne kadar benziyor.', 'How similar the weight profiles of the two nodes are.')],
];
const projectionSheet = (side, title) => () => {
  const all = PROJECTIONS().filter(([k]) => layer().S.weighted || !PROJECTION_USES_WEIGHTS.includes(k)), st = { k: 'count' };
  const list = h('div', { class: 'radios', role: 'radiogroup', 'aria-label': L('Bağlantı ağırlığı', 'Link weight') }, all.map(([k, t, f, n]) => h('label', { class: 'row radio' }, h('span', { class: 'row-text' }, t, h('small', { class: 'sym' }, f), h('small', null, n)), h('input', { type: 'radio', name: 'izdusum', value: k, checked: k === st.k, onChange: () => { st.k = k; } }))));
  sheet(title, group(L('Bağlantı ağırlığı', 'Link weight'), list, L('İlk iki seçenek makaledeki izdüşümlerdir. w, u ile v’nin ortak komşusudur. Bağlantı ağırlığını kullanan seçenekler ağırlıklı akışta görünür.', 'The first two options are the projections of the paper. w is a common neighbour of u and v. Options that use link weights appear for weighted streams.')),
    [{ label: L('Uygula', 'Apply'), run: async (close) => { if (await transform(side, { weighted: st.k }, st.k === 'count' ? title : `${title} (${all.find(([k]) => k === st.k)[1]})`)) close(); } }]);
};
function viewTransform() {
  const S = layer().S, a = S.T[0].b, b = last(S.T.at(-1), S.discrete);
  const ask = (title, body, act) => () => sheet(title, body, [{ label: L('Uygula', 'Apply'), run: async (close) => { if (await act()) close(); } }]);
  const sel = { a, b, pick: new Set(S.V) }, d = { delta: Number(((b - a) / 20).toPrecision(2)) || 1, weighted: true }, tau = { v: S.weighted ? 1 : null, n: null }, core = { k: 2, kind: 'core' };
  if (S.discrete) d.delta = Math.max(1, Math.round(d.delta));
  const chips = () => { if (big()) return [h('p', null, L('Her satıra bir düğüm adı yazın. Boş bırakırsanız bütün düğümler alınır.', 'One node name per line. Leave empty to keep all nodes.')), h('textarea', { class: 'input area', rows: 5, onInput: (e) => { sel.text = e.target.value; } })]; const el = h('div', { class: 'chips' }), draw = () => el.replaceChildren(...S.V.slice(0, 400).map((v) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(sel.pick.has(v)), onClick: (e) => { const on = !sel.pick.has(v); on ? sel.pick.add(v) : sel.pick.delete(v); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, S.label.get(v) || v))); draw(); return [h('div', { class: 'actions' }, button(L('Hepsi', 'All'), () => { sel.pick = new Set(S.V); draw(); }, { kind: 'plain' }), button(L('Hiçbiri', 'None'), () => { sel.pick = new Set(); draw(); }, { kind: 'plain' })), el]; };
  const second = (kind, name) => () => { const f = h('input', { type: 'file', accept: '.xlsx,.json,.csv,.tsv,.txt', onChange: async (e) => {
    try { const F = await readFile(e.target.files[0]); let o; if (/^\s*\{/.test(F[0].text || '')) o = readJSON(JSON.parse(F[0].text)); else o = tablesToSpec(tablesOf(F), { bipartite: S.bipartite, directed: S.directed, discrete: S.discrete }).spec; await transform(kind, {}, name, o); } catch (x) { toast(message(x.message), 'error'); } } }); f.click(); };
  const row = rowButton;
  return [
    group(L('Seçim', 'Selection'), [
      row(L('Alt akış', 'Sub-stream'), L('Düğümlere ve zamana göre kes', 'Cut by nodes and time'), ask(L('Alt akış', 'Sub-stream'), [group(L('Zaman', 'Time'), [field(L('Başlangıç', 'Start'), timeInput(a, (x) => { sel.a = x; })), field(L('Bitiş', 'End'), timeInput(b, (x) => { sel.b = x; }))]), group(L('Düğümler', 'Nodes'), h('div', { class: 'row block' }, chips()))], () => transform('sub', { ...(big() ? (sel.text?.trim() ? { nodes: sel.text.split(/[\n;]+/).map((x) => x.trim()).filter(Boolean) } : {}) : { nodes: [...sel.pick] }), time: [sel.a, sel.b] }, L('Alt akış', 'Sub-stream')))),
      app.clusters.length > 0 && row(L('Kümenin alt akışı', 'Cluster sub-stream'), L('S(C): yalnız kümenin içi', 'S(C): inside a cluster only'), () => { const F = family(); sheet(L('Küme seç', 'Pick a cluster'), group(null, Object.keys(F).map((k) => row(k, null, () => { document.querySelector('.scrim')?.remove(); transform('sub', { cluster: F[k] }, `S(${k})`); })))); }),
      row(L('k-çekirdek ya da k-kabuk', 'k-core or k-shell'), L('Yalnız çekirdekte ya da kabukta kalanlar', 'Keep only the core or the shell'), ask(L('k-çekirdek', 'k-core'), group(null, [field('k', input(2, (x) => { core.k = parseInt(x, 10) || 0; }, { inputMode: 'numeric' })), field(L('Tut', 'Keep'), select([['core', L('Çekirdek: k ve üstü', 'Core: k and above')], ['shell', L('Kabuk: tam k', 'Shell: exactly k')]], 'core', (x) => { core.kind = x; }))]), () => transform(core.kind, { k: core.k }, core.kind === 'core' ? L(`${core.k}-çekirdek`, `${core.k}-core`) : L(`${core.k}-kabuk`, `${core.k}-shell`))))]),
    group(L('Zaman ve ağırlık', 'Time and weight'), [
      row(L('Δ çözümlemesi', 'Δ-analysis'), L('Δ içinde en az bir kez görülen bağı sürekli say', 'Treat ties seen at least once within Δ as continuous'), ask(L('Δ çözümlemesi', 'Δ-analysis'), group(null, [field('Δ', input(d.delta, (x) => { d.delta = Number(x.replace(',', '.')); }, { inputMode: 'decimal' })), toggle(L('Ağırlık ver', 'Add weights'), true, (x) => { d.weighted = x; }, L('Ağırlık, Δ penceresindeki bağlantı süresidir', 'Weight is the linked time within the Δ window'))], L('Anlık bağlantılar (mesaj, arama) için gereklidir: süresi 0 olan bağların yoğunluğu 0’dır. Yeni T iki uçtan Δ/2 kısalır.', 'Needed for instantaneous links (messages, calls), whose density is 0. The new T is shorter by Δ/2 at both ends.')), () => transform('delta', { ...d }, `Δ = ${d.delta}`))),
      (S.weighted || S.nodeWeighted) && row(L('Ağırlık eşiği', 'Weight threshold'), L('Sτ: ağırlığı τ ve üstü olanlar', 'Sτ: weights at least τ'), ask(L('Ağırlık eşiği', 'Weight threshold'), group(null, [
        S.weighted && field(L('Bağlantı τ', 'Link τ'), input(1, (x) => { tau.v = x.trim() ? Number(x.replace(',', '.')) : null; }, { inputMode: 'decimal' })),
        S.nodeWeighted && field(L('Düğüm τ', 'Node τ'), input('', (x) => { tau.n = x.trim() ? Number(x.replace(',', '.')) : null; }, { inputMode: 'decimal', placeholder: L('eşik yok', 'no threshold') }))].filter(Boolean), L('Eşiği geçmeyen düğüm zamanlarındaki bağlantılar da düşer. Sonuç ağırlıksızdır.', 'Links at times when an end falls below its threshold are dropped too. The result is unweighted.')), () => { if ([tau.v, tau.n].some(Number.isNaN)) { toast(L('Eşik bir sayı olmalı', 'The threshold must be a number'), 'error'); return false; } return transform('threshold', { tau: tau.v, nodeTau: tau.n }, `τ = ${[tau.v, tau.n].filter((x) => x !== null).join(', ')}`); }))].filter(Boolean)),
    group(L('Türetilmiş akışlar', 'Derived streams'), [
      ...(S.bipartite ? SIDES().map(([k, t, n]) => row(t, n, projectionSheet(k, t))) : []),
      app.clusters.length > 1 && row(L('Bölüm akışı', 'Quotient stream'), L('Her küme bir düğüm olur', 'Each cluster becomes a node'), () => transform('quotient', { family: family() }, L('Bölüm akışı', 'Quotient stream'))),
      row(L('Çizgi akışı', 'Line stream'), L('Her bağlantı bir düğüm olur', 'Each link becomes a node'), () => transform('line', {}, L('Çizgi akışı', 'Line stream'))),
      row(L('Erişilebilirlik akışı', 'Reachability stream'), L('Aynı anda birbirine erişenler bağlı', 'Links nodes that reach each other at the same time'), () => transform('reach', {}, L('Erişilebilirlik akışı', 'Reachability stream'))),
      S.directed && row(L('Yönsüz görünüm', 'Undirected view'), L('Okları at', 'Drop directions'), () => transform('undirected', {}, L('Yönsüz görünüm', 'Undirected view')))]),
    group(L('İkinci akışla', 'With a second stream'), [row(L('Birleşim', 'Union'), L('İki akıştan birinde olanlar', 'Present in either stream'), second('union', L('Birleşim', 'Union'))), row(L('Kesişim', 'Intersection'), L('İki akışta da olanlar', 'Present in both streams'), second('intersect', L('Kesişim', 'Intersection')))]),
    group(L('Çizge', 'Graph'), big() ? h('div', { class: 'row actions-row' }, fullCSV('links', L('Bağlantılar', 'Links')), fullCSV('nodes', L('Düğümler', 'Nodes'))) : row(L('Üretilen çizge G(S)', 'Induced graph G(S)'), L('Zaman ortalamalı düğüm ve bağlantı tablolarını CSV olarak indir (Gephi’ye uygun)', 'Download time-averaged node and edge tables as CSV (Gephi-ready)'), () => { const g = inducedGraph(S); save('uretilen-cizge-baglantilar.csv', ['Source,Target,Type,Weight,Presence', ...g.links.map((l) => [l.u, l.v].map((x) => `"${x.replace(/"/g, '""')}"`).join(',') + `,${S.directed ? 'Directed' : 'Undirected'},${l.weight},${l.presence}`)].join('\n')); save('uretilen-cizge-dugumler.csv', ['Id,Label,Weight,Presence', ...g.nodes.map((n) => [n.id, S.label.get(n.id) || n.id].map((x) => `"${x.replace(/"/g, '""')}"`).join(',') + `,${n.weight},${n.presence}`)].join('\n')); }))];
}

// ── Açılış ────────────────────────────────────────────────────────────────

const saved = localStorage.getItem('aca-tema');
if (saved) document.documentElement.dataset.theme = saved;
document.documentElement.lang = getLang();
let depth = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); depth++; document.body.classList.add('dragging'); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dragging'); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); depth = 0; document.body.classList.remove('dragging'); readFiles([...e.dataTransfer.files]); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
render();
