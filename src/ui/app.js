import { h, L, getLang, setLang, icon, button, segmented, toggle, field, input, select, group, card, sheet, toast, save, num, table } from './dom.js';
import { StreamView, CATS } from './streamview.js';
import { stepChart, GraphView } from './charts.js';
import { createStream, toSpec, instant, inducedGraph } from '../core/index.js';
import { last } from '../core/time.js';
import { readXLSX } from '../core/xlsx.js';
import { splitTable, toTable, norm, guessRoles, tableToSpec, parseTime, formatDate, specToCSV } from '../core/io.js';
import { message } from './messages.js';
import { EXAMPLES, sablonTr, sablonEn } from './examples.js';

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

let worker, seq = 0, loaded = null;
const jobs = new Map();
function boot() {
  worker = globalThis.__WORKER__ ? new Worker(URL.createObjectURL(new Blob([globalThis.__WORKER__], { type: 'text/javascript' }))) : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  loaded = null;
  worker.onmessage = ({ data }) => {
    const j = jobs.get(data.id);
    if (!j) return;
    if (data.progress !== undefined) return j.progress?.(data.progress);
    jobs.delete(data.id);
    data.error ? j.reject(new Error(data.error)) : j.resolve(data.result);
  };
  worker.onerror = (e) => { for (const j of jobs.values()) j.reject(new Error(message(e.message) || 'Worker')); jobs.clear(); };
}
function run(op, args, progress) {
  if (!worker) boot();
  const l = layer(), id = ++seq;
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, progress });
    worker.postMessage({ id, k: l.key, spec: loaded === l.key ? undefined : l.spec, op, args });
    loaded = l.key;
  });
}
function cancel() { worker?.terminate(); worker = null; for (const j of jobs.values()) j.reject(Object.assign(new Error('durduruldu'), { stopped: true })); jobs.clear(); }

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
    const bar = h('i'), wait = h('div', { class: 'wait' }, h('span', { class: 'spinner' }), h('span', null, o.busy || L('Hesaplanıyor', 'Computing')), h('div', { class: 'progress' }, bar), button(L('Durdur', 'Stop'), cancel, { kind: 'plain' }));
    const tm = setTimeout(() => box.replaceChildren(wait), 140);
    compute(op, args, (p) => { bar.style.width = `${p * 100}%`; }).then((r) => { clearTimeout(tm); box.replaceChildren(...[paint(r)].flat()); box.classList.add('in'); })
      .catch((e) => { clearTimeout(tm); box.replaceChildren(e.stopped ? ask(L('Hesap durduruldu.', 'Stopped.')) : h('p', { class: 'error' }, message(e.message))); });
  };
  const ask = (note) => h('div', { class: 'ask' }, h('p', null, note), button(L('Hesapla', 'Compute'), go, { kind: 'filled' }));
  if (o.ask && !known(op, args)) box.append(ask(o.ask)); else go();
  return box;
}

function push(spec, name, { reset = false } = {}) {
  let S;
  try { S = createStream(spec); } catch (e) { toast(message(e.message), 'error'); return false; }
  if (!S.V.length) { toast(L('Sonuç boş: düğüm kalmadı.', 'Empty result: no nodes left.'), 'error'); return false; }
  if (reset) { app.layers = []; app.cur = -1; app.cache.clear(); app.clusters = []; app.form = {}; cancel(); }
  app.layers = app.layers.slice(0, app.cur + 1);
  const full = { ...toSpec(S), timeFormat: spec.timeFormat || (reset ? 'number' : layer()?.spec.timeFormat) || 'number' };
  app.layers.push({ key: `k${++seq}`, name, spec: full, S });
  app.cur = app.layers.length - 1;
  const T = S.T; app.t = T[0].b + (last(T[T.length - 1], S.discrete) - T[0].b) / 2;
  if (S.discrete) app.t = Math.round(app.t);
  if (S.clipped) toast(L(`${S.clipped} bağlantı, uçlarının mevcut olduğu zamana kırpıldı.`, `${S.clipped} links were clipped to their endpoints' presence.`));
  if (reset) {
    // Düğüm tablosundaki grup sütunu hazır bir küme ailesidir.
    const g = new Map();
    for (const [v, k] of S.group) { if (!g.has(k)) g.set(k, {}); g.get(k)[v] = full.nodes.find((n) => n.id === v).times || full.T; }
    app.clusters = [...g].slice(0, 40).map(([name, set]) => ({ name, set }));
  }
  return true;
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
  const S = l?.S;
  return [drop,
    S && group(L('Etkin akış', 'Active stream'), [
      kv(L('Ad', 'Name'), l.name), kv(L('Zaman aralığı', 'Time span'), `${fmt(S.T[0].b)} – ${fmt(last(S.T[S.T.length - 1], S.discrete))}`), kv(L('Zaman türü', 'Time type'), S.discrete ? L('Ayrık', 'Discrete') : L('Sürekli', 'Continuous')),
      kv(L('Düğüm', 'Nodes'), num(S.V.length)), kv(L('Bağlı çift', 'Linked pairs'), num(S.links.length)), kv(L('Bağlantı aralığı', 'Link intervals'), num(S.links.reduce((s, x) => s + x.times.length, 0))),
      kv(L('Tür', 'Kind'), [S.bipartite && L('iki parçalı', 'bipartite'), S.directed && L('yönlü', 'directed'), S.weighted && L('ağırlıklı', 'weighted')].filter(Boolean).join(', ') || L('yalın', 'plain')),
      h('div', { class: 'row actions-row' }, button('JSON', () => save(`${slug(l.name)}.json`, JSON.stringify({ name: l.name, ...l.spec }, null, 1), 'application/json'), { kind: 'plain', icon: 'down' }), button(L('Bağlantı CSV', 'Links CSV'), () => save(`${slug(l.name)}-baglantilar.csv`, specToCSV(l.spec, show).links), { kind: 'plain', icon: 'down' }), button(L('Düğüm CSV', 'Nodes CSV'), () => save(`${slug(l.name)}-dugumler.csv`, specToCSV(l.spec, show).nodes), { kind: 'plain', icon: 'down' }))]),
    group(L('Örnekler', 'Examples'), EXAMPLES.map((x) => rowButton(L(...x.name), L(...x.note), () => openExample(x)))),
    group(L('Veri biçimi', 'Data format'), [
      rowButton(L('Excel şablonunu indir', 'Download the Excel template'), L('Örnek satırlı bağlantı ve düğüm sayfaları, sütun açıklamaları', 'Link and node sheets with sample rows, and column notes'), () => save(L('sablon.xlsx', 'template.xlsx'), new Blob([L(sablonTr, sablonEn)]))),
      h('div', { class: 'row block' }, h('p', null, L('Bağlantı tablosu (zorunlu). Sütun adları Türkçe ya da İngilizce olabilir; yükleme sırasında elle de eşleştirilir.', 'Link table (required). Column names may be Turkish or English; you can also map them by hand on import.')), h('pre', null, 'kaynak,hedef,baslangic,bitis,agirlik\nA,B,2001-05-01,2009-12-31,1\nA,C,2003-01-15,,2'),
        h('p', null, L('Boş bitiş “hâlâ sürüyor” demektir. Zamanlar sayı ya da tarih (2001-05-01, 01.05.2001, 2001-05) olabilir. Tek zaman sütunu varsa bağlantı anlıktır. Başlıksız “t u v” ve “b e u v” dosyaları da tanınır.', 'An empty end means “still ongoing”. Times may be numbers or dates (2001-05-01, 01.05.2001, 2001-05). With a single time column links are instantaneous. Header-less “t u v” and “b e u v” files are recognised too.'))),
      h('div', { class: 'row block' }, h('p', null, L('Düğüm tablosu (isteğe bağlı). Düğümlerin mevcut olduğu zamanlar, tarafı ve grubu. İki dosyayı birlikte bırakın.', 'Node table (optional). Node presence times, side and group. Drop both files together.')), h('pre', null, 'id,baslangic,bitis,taraf,grup\nA,1995-01-01,,ust,Kuzey'))])];
}
const kv = (k, v) => h('div', { class: 'row' }, h('span', { class: 'row-text' }, k), h('span', { class: 'value' }, v));
const rowButton = (title, note, onClick) => h('button', { type: 'button', class: 'row tap', onClick }, h('span', { class: 'row-text' }, title, note && h('small', null, note)), icon('chevron', 16));
const slug = (s) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'akis';

function openExample(x) {
  try {
    let spec;
    if (x.json) spec = x.json;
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
  const buf = await f.arrayBuffer(), head = new Uint8Array(buf.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4b) return (await readXLSX(buf)).map((s) => ({ name: f.name, sheet: s.name, tab: toTable(s.rows) }));
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error(L('Eski .xls ya da parolalı dosya açılamıyor. Excel’de “Farklı Kaydet” ile parolasız .xlsx olarak kaydedin.', 'Old .xls or password-protected files cannot be opened. Save as .xlsx without a password in Excel.'));
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-1254').decode(buf);
  return [{ name: f.name, text }];
}
async function readFiles(files) {
  if (!files.length) return;
  try { importText((await Promise.all(files.map(readFile))).flat()); } catch (e) { toast(message(e.message), 'error'); }
}
const isLinks = (t) => { const g = guessRoles(t.tab); return ['u', 'v'].every((r) => g[r] !== undefined && !/^(id|name|ad|dugum)$/i.test(t.tab.header[g[r]])) && (g.b !== undefined || g.t !== undefined); };
/** Bağlantı ve düğüm tablosunu ayırır: önce sayfa adına, sonra sütunlara bakar. */
function pickTables(tabs) {
  const named = (re) => tabs.find((t) => t.sheet && re.test(norm(t.sheet)));
  const nodes = named(/^(dugum|node)/) || (tabs.length > 1 && tabs.find((t) => t.tab.header && guessRoles(t.tab, 'nodes').id !== undefined && !isLinks(t))) || (tabs.length === 2 && !tabs[1].sheet && tabs[1]) || null;
  return { nodes, links: named(/^(baglanti|link|edge)/) || tabs.find((t) => t !== nodes) };
}
function importText(files) {
  try {
    const j = files.find((f) => /^\s*\{/.test(f.text || ''));
    if (j) { const s = JSON.parse(j.text); if (!Array.isArray(s.links)) throw new Error(L('JSON içinde "links" dizisi yok', 'JSON has no "links" array')); if (push(readJSON(s), s.name || j.name.replace(/\.json$/i, ''), { reset: true })) go('stream'); return; }
    const { links, nodes } = pickTables(files.map((f) => (f.tab ? f : { ...f, tab: splitTable(f.text) })));
    if (!links) throw new Error(L('Dosyada bağlantı tablosu yok', 'The file has no link table'));
    importSheet(links, nodes);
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
function importSheet(links, nodes) {
  const tab = links.tab, roles = guessRoles(tab), nodeRoles = nodes && guessRoles(nodes.tab, 'nodes');
  const A = new Set(tab.rows.map((r) => r[roles.u])), overlap = tab.rows.some((r) => A.has(r[roles.v]));
  const o = { bipartite: !overlap && tab.rows.length > 2, directed: false, discrete: false, from: '', to: '', name: links.name.replace(/\.\w+$/, '') };
  const cols = [['', L('Yok', 'None')], ...Array.from({ length: tab.cols }, (_, i) => [String(i), tab.header?.[i] || `${L('Sütun', 'Column')} ${i + 1}`])];
  const pick = (r, label) => field(label, select(cols, roles[r] === undefined ? '' : String(roles[r]), (v) => { if (v === '') delete roles[r]; else roles[r] = +v; }));
  const err = h('p', { class: 'error', hidden: true });
  sheet(L('Veriyi içe aktar', 'Import data'), [
    group(L('Önizleme', 'Preview'), h('div', { class: 'table-scroll' }, h('table', null, tab.header && h('thead', null, h('tr', null, tab.header.map((c) => h('th', null, c)))), h('tbody', null, tab.rows.slice(0, 5).map((r) => h('tr', null, r.map((c) => h('td', null, c))))))), L(`${num(tab.rows.length)} satır${nodes ? `, düğüm tablosu: ${nodes.sheet || nodes.name}` : ''}`, `${num(tab.rows.length)} rows${nodes ? `, node table: ${nodes.sheet || nodes.name}` : ''}`)),
    group(L('Sütunlar', 'Columns'), [pick('u', L('Birinci düğüm', 'First node')), pick('v', L('İkinci düğüm', 'Second node')), pick('b', L('Başlangıç', 'Start')), pick('e', L('Bitiş', 'End')), pick('t', L('Tek an (başlangıç yoksa)', 'Instant (if no start)')), pick('w', L('Ağırlık', 'Weight'))]),
    group(L('Akış türü', 'Stream kind'), [
      toggle(L('İki parçalı', 'Bipartite'), o.bipartite, (v) => { o.bipartite = v; }, L('Birinci sütun üst, ikinci sütun alt düğümler', 'First column top, second column bottom nodes')),
      toggle(L('Yönlü', 'Directed'), o.directed, (v) => { o.directed = v; }, L('Birinciden ikinciye', 'From first to second')),
      toggle(L('Ayrık zaman', 'Discrete time'), o.discrete, (v) => { o.discrete = v; }, L('Zaman tam sayılardan oluşur, [2,4] üç andır', 'Time is made of integers, [2,4] is three instants'))]),
    group(L('Gözlem aralığı T', 'Observation span T'), [field(L('Başlangıç', 'Start'), input('', (v) => { o.from = v; }, { placeholder: L('verideki ilk an', 'first time in data') })), field(L('Bitiş', 'End'), input('', (v) => { o.to = v; }, { placeholder: L('verideki son an', 'last time in data') }))], L('T bütün ölçülerin paydasındadır. Gözlem veriden önce başladıysa ya da sonra bittiyse elle yazın.', 'T is the denominator of every measure. Enter it if observation started before or ended after the data.')), err],
  [{ label: L('Aktar', 'Import'), run: (close) => {
    try {
      const auto = tableToSpec(tab, roles, { ...o, nodeTab: nodes?.tab, nodeRoles }), T = o.from || o.to ? [o.from ? parse(o.from) : auto.spec.T[0], o.to ? parse(o.to) : auto.spec.T[1]] : undefined;
      if (T && T[1] < T[0]) throw new Error(L('T bitişi başlangıcından önce', 'T ends before it starts'));
      const r = T ? tableToSpec(tab, roles, { ...o, T, nodeTab: nodes?.tab, nodeRoles }) : auto;
      if (push(r.spec, o.name, { reset: true })) { close(); go('stream'); if (r.warnings.length) toast(message(r.warnings.join(' ')), 'error'); }
    } catch (e) { err.textContent = message(e.message); err.hidden = false; err.scrollIntoView({ block: 'end' }); }
  } }]);
}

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
    facts.replaceChildren(tile(L('Düğüm', 'Nodes'), I.nodes.length), tile(L('Bağlantı', 'Links'), I.links.length), tile(L('Yoğunluk δ(t)', 'Density δ(t)'), I.density), tile(L('Ort. derece', 'Avg. degree'), I.dExp), tile(L('Geçişlilik', 'Transitivity'), I.cc));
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
  return [card(null, view.el, h('div', { class: 'scrub' }, play, slider, when), h('p', { class: 'foot' }, L('Noktalı çizgi düğümün mevcut olduğu, mavi çizgi iki düğümün bağlı olduğu zamandır. Zamanı seçmek için dokunun, kaydırmak için sürükleyin.', 'Dotted lines show node presence, blue lines show when two nodes are linked. Tap to choose a time, drag to pan.'))),
    card(L('Seçilen andaki çizge Gₜ', 'Graph at the selected time Gₜ'), S.bipartite && legend([[L('üst düğüm', 'top node'), 0], [L('alt düğüm', 'bottom node'), 1]]), gv.el, facts)];
}
const legend = (xs) => h('div', { class: 'legend' }, xs.map(([t, i]) => h('span', null, swatch(i), t)));
const tile = (label, v, sym, info) => h(info ? 'button' : 'div', { class: `tile ${info ? 'tap' : ''}`, type: info ? 'button' : undefined, onClick: info && (() => sheet(label, h('div', { class: 'explain' }, sym && h('p', { class: 'formula' }, sym), h('p', null, info)))) }, h('span', { class: 'tile-label' }, label), h('span', { class: 'tile-value' }, typeof v === 'string' ? v : num(v)), sym && h('span', { class: 'tile-sym' }, sym));

// ── Ölçüler ───────────────────────────────────────────────────────────────

function viewMeasures() {
  const S = layer().S, items = [['global', L('Akış', 'Stream')], ['time', L('Zaman', 'Time')], ['nodes', L('Düğümler', 'Nodes')], ['links', L('Bağlantılar', 'Links')]];
  if (S.weighted || S.bipartite || S.directed) items.push(['ext', L('Uzantı', 'Extension')]);
  if (!items.some(([k]) => k === app.sub.measures)) app.sub.measures = 'global';
  return [sub('measures', items, L('Ölçü düzeyi', 'Measure level')), later('overview', null, (r) => ({ global: () => globalTiles(r.metrics, r.bipartite?.m), time: () => timeCharts(r.series), nodes: () => nodeTable(r), links: () => linkTable(r), ext: () => extension(r) })[app.sub.measures]())];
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
function timeCharts(series) {
  const f = (t) => fmt(t), one = (key, title, max) => card(title, stepChart(series, key, { fmt: f, max, label: title, onTime: toTime }));
  return [h('div', { class: 'charts' }, one('nodes', L('Mevcut düğüm |Vₜ|', 'Nodes present |Vₜ|')), one('links', L('Etkin bağlantı |Eₜ|', 'Active links |Eₜ|')), one('dExp', L('Beklenen derece d̂(t)', 'Expected degree d̂(t)')), one('density', L('Yoğunluk δ(t)', 'Density δ(t)'), 1), one('cc', L('Geçişlilik cc(t)', 'Transitivity cc(t)'), 1), one('ccMean', L('Ortalama kümelenme cc(Gₜ)', 'Mean clustering cc(Gₜ)'), 1)),
    card(L('Bütün anlar', 'All instants'), table([{ key: 'b', label: L('Başlangıç', 'Start'), num: 1, fmt: (x) => fmt(x) }, { key: 'e', label: L('Bitiş', 'End'), num: 1, fmt: (x) => fmt(x) }, ...[['nodes', '|Vₜ|'], ['links', '|Eₜ|'], ['k', 'kₜ'], ['l', 'lₜ'], ['d', 'd(t)'], ['dExp', 'd̂(t)'], ['density', 'δ(t)'], ['cc', 'cc(t)'], ['ccMean', 'cc(Gₜ)']].map(([key, label]) => ({ key, label, num: 1 }))], series, { name: 'zaman', search: false, onRow: (r) => toTime((r.b + r.e) / 2) })),
    h('p', { class: 'foot' }, L('Eğride bir ana dokunursanız Akış ekranı o anda açılır.', 'Tap a chart to open the Stream view at that time.'))];
}
const nodeCol = () => ({ key: 'id', label: L('Düğüm', 'Node'), fmt: (x) => layer().S.label.get(x) || x });
function nodeTable(r) {
  const S = layer().S, rows = [...r.nodes].map(([id, m]) => ({ id, side: S.side.get(id) === 'top' ? L('üst', 'top') : L('alt', 'bottom'), ...m, ...(r.weighted ? { strength: r.weighted.n.get(id).strength } : {}), ...(r.directed ? r.directed.n.get(id) : {}) }));
  const cols = [nodeCol(), S.bipartite && { key: 'side', label: L('Taraf', 'Side') }, { key: 'n', label: 'nᵥ', num: 1, title: L('Mevcudiyet oranı |Tᵥ|/|T|', 'Presence ratio |Tᵥ|/|T|') }, { key: 'degree', label: L('Derece', 'Degree'), num: 1, title: 'd(v) = |N(v)| / |T|' }, { key: 'expDegree', label: L('Bekl. derece', 'Exp. degree'), num: 1, title: 'd̂(v)' }, { key: 'density', label: L('Yoğunluk', 'Density'), num: 1, title: 'δ(v)' }, { key: 'cc', label: L('Kümelenme', 'Clustering'), num: 1, title: 'cc(v)' }, { key: 'ccMeanPresent', label: L('Ort. anlık küm.', 'Mean inst. cc'), num: 1, title: '∫ ccₜ(v)/|Tᵥ| dt' }, r.weighted && { key: 'strength', label: L('Güç', 'Strength'), num: 1, title: 's(v)' }, ...(r.directed ? [['dOut', 'd⁺'], ['dIn', 'd⁻']].map(([key, label]) => ({ key, label, num: 1 })) : [])].filter(Boolean);
  return card(L('Düğüm ölçüleri', 'Node measures'), table(cols, rows, { name: 'dugumler', sort: { key: 'degree', dir: -1 } }));
}
function linkTable(r) {
  return card(L('Bağlantı ölçüleri', 'Link measures'), table([{ key: 'u', label: L('Birinci', 'First') }, { key: 'v', label: L('İkinci', 'Second') }, { key: 'presence', label: L('Süre', 'Duration'), num: 1, title: '|Tᵤᵥ|' }, { key: 'm', label: 'mᵤᵥ', num: 1, title: '|Tᵤᵥ|/|T|' }, { key: 'density', label: L('Yoğunluk', 'Density'), num: 1, title: 'δ(uv)' }, { key: 'uniformity', label: L('Tekdüzelik', 'Uniformity'), num: 1, title: '⋓(u,v)' }, layer().S.weighted && { key: 'weight', label: L('Ort. ağırlık', 'Mean weight'), num: 1, title: 'ω(uv) = ∫ω(t,uv)dt / |T|' }].filter(Boolean), r.links, { name: 'baglantilar', sort: { key: 'presence', dir: -1 } }));
}
function extension(r) {
  const out = [], tiles = (xs) => h('div', { class: 'tiles' }, xs);
  if (r.bipartite) {
    const m = r.bipartite.m;
    out.push(h('h3', { class: 'sec' }, L('İki parçalı', 'Bipartite')), tiles([tile(L('Üst düğüm', 'Top nodes'), m.nTop, 'n⊤'), tile(L('Alt düğüm', 'Bottom nodes'), m.nBottom, 'n⊥'), tile(L('Üst ort. derece', 'Top avg. degree'), m.dTop, 'd⊤'), tile(L('Alt ort. derece', 'Bottom avg. degree'), m.dBottom, 'd⊥'), tile(L('İki parçalı yoğunluk', 'Bipartite density'), m.density, 'δ = m·|T| / Σ|Tᵤ∩Tᵥ|', L('Bir üst ve bir alt düğüm birlikte mevcutken bağlı olma olasılığı. [2] bölüm 3', 'Probability that a top and a bottom node present together are linked. [2] section 3')), tile(L('Geçişlilik', 'Transitivity'), m.tr, '|⋈| / |N|', L('a-b-c-d yollarından a ile d’si de bağlı olanların payı. [2] bölüm 3', 'Share of a-b-c-d paths whose ends are also linked. [2] section 3'))]),
      card(L('Jaccard kümelenmesi ve artıklık', 'Jaccard clustering and redundancy'), later('bipartiteNode', null, (N) => table([nodeCol(), { key: 'side', label: L('Taraf', 'Side') }, { key: 'ccJaccard', label: 'cc(v)', num: 1, title: L('Jaccard tabanlı', 'Jaccard based') }, { key: 'redundancy', label: 'rc(v)', num: 1, title: L('Komşu çiftlerinden, v dışında ortak komşusu olanların payı', 'Share of neighbour pairs with another common neighbour') }], [...N].map(([id, x]) => ({ id, side: layer().S.side.get(id) === 'top' ? L('üst', 'top') : L('alt', 'bottom'), ...x })), { name: 'iki-parcali', sort: { key: 'redundancy', dir: -1 } }), { ask: L('Komşuların komşuları üzerinden hesaplanır.', 'Computed over neighbours of neighbours.') })),
      card([h('h3', null, L('Çiftlerin ortaklığı', 'Pair overlap')), select([['top', L('Üst düğümler', 'Top nodes')], ['bottom', L('Alt düğümler', 'Bottom nodes')]], app.form.jac ||= 'top', (x) => { app.form.jac = x; render(); })], h('p', { class: 'foot' }, L('Jaccard, ortak komşulukların birleşik komşuluğa oranıdır; çok bağlantılı düğümün büyüklük etkisini giderir.', 'Jaccard is the shared neighbourhood over the joint one; it removes the size effect of highly linked nodes.')), later('jaccardPairs', { side: app.form.jac }, (x) => table([{ key: 'u', label: L('Birinci', 'First') }, { key: 'v', label: L('İkinci', 'Second') }, { key: 'jaccard', label: 'Jaccard cc(uv)', num: 1 }, { key: 'common', label: L('Ort. ortak komşu', 'Mean common'), num: 1, title: '∫|Nₜ(u)∩Nₜ(v)|dt / |T|' }], x, { name: 'jaccard', sort: { key: 'jaccard', dir: -1 } }))),
      card(L('Beşli kümelenme cc*', 'Quintuplet clustering cc*'), later('bipartiteFive', null, (x) => [tiles([tile(L('Beşli geçişlilik', 'Quintuplet transitivity'), x.tr, 'a-b-c-d-e, f')]), table([nodeCol(), { key: 'cc', label: 'cc*(v)', num: 1 }], [...x.node].map(([id, cc]) => ({ id, cc })), { name: 'cc-yildiz', sort: { key: 'cc', dir: -1 } })], { ask: L('Bütün beş düğümlü yolları sayar; yoğun veride uzun sürebilir.', 'Counts all five-node paths; can take long on dense data.') })));
  }
  if (r.weighted) {
    const m = r.weighted.m; app.form.kind ||= 'product'; app.form.alpha ??= 0.5;
    const kinds = [['product', L('Çarpım', 'Product')], ['mean', L('Aritmetik', 'Arithmetic')], ['geometric', L('Geometrik', 'Geometric')], ['max', L('En büyük', 'Max')], ['min', L('En küçük', 'Min')]], k = app.form.kind;
    const d = (id) => r.nodes.get(id).degree;
    out.push(h('h3', { class: 'sec' }, L('Ağırlıklı', 'Weighted')), tiles([tile('ω min', m.wMin), tile('ω max', m.wMax), tile(L('Ortalama ağırlık', 'Mean weight'), m.wMean, '⟨ω⟩'), tile(L('Yoğunluk, var olanlara göre', 'Density, present links'), m.densityMaxPresent, 'Σ∫ω / ωmax·|E|', L('Var olan her bağlantı en büyük ağırlıkta olsaydı. [2] bölüm 2', 'Against all present links at maximal weight. [2] section 2')), tile(L('Yoğunluk, tüm olasılara göre', 'Density, possible links'), m.densityMaxPossible, 'Σ∫ω / ωmax·|T×V⊗V|', L('Bütün çiftler en büyük ağırlıkla hep bağlı olsaydı. [2] bölüm 2', 'Against all pairs always linked at maximal weight. [2] section 2')), m.wMax <= 1 && m.wMin >= 0 && tile(L('Yoğunluk, kesinlik', 'Density, certainty'), m.densityCertainty, 'Σ∫ω / |T×V⊗V|', L('Ağırlık 0 ile 1 arasında bağlantının var olma kesinliği ise. [2] bölüm 2', 'When weights are certainties in [0,1]. [2] section 2'))].filter(Boolean)),
      card(L('Güç ve ağırlıklı kümelenme', 'Strength and weighted clustering'), h('div', { class: 'list flat' }, field(L('Üçlünün değeri', 'Triplet value'), select(kinds, k, (v) => { app.form.kind = v; render(); })), field(L('α (derece ile gücün dengesi)', 'α (degree vs strength)'), input(app.form.alpha, (v) => { const x = Number(v.replace(',', '.')); if (Number.isFinite(x)) { app.form.alpha = x; render(); } }, { inputMode: 'decimal' }))),
        tiles([tile(L('Ağırlıklı geçişlilik', 'Weighted transitivity'), m.tr[k], `tr (${kinds.find((x) => x[0] === k)[1]})`)]),
        table([nodeCol(), { key: 'strength', label: 's(v)', num: 1, title: L('Güç', 'Strength') }, { key: 'deg', label: 'd(v)', num: 1 }, { key: 'mix', label: 'd·(s/d)^α', num: 1 }, { key: 'cc', label: 'cc(v)', num: 1 }, { key: 'barrat', label: 'cc Barrat', num: 1 }], [...r.weighted.n].map(([id, x]) => ({ id, strength: x.strength, deg: d(id), mix: d(id) ? d(id) * (x.strength / d(id)) ** app.form.alpha : 0, cc: x.cc[k], barrat: x.ccBarrat })), { name: 'agirlikli', sort: { key: 'strength', dir: -1 } })));
  }
  if (r.directed) {
    const m = r.directed.m;
    out.push(h('h3', { class: 'sec' }, L('Yönlü', 'Directed')), tiles([tile(L('Yönlü yoğunluk', 'Directed density'), m.density, 'Σ|Tᵤ,ᵥ| / Σ|Tᵤ∩Tᵥ|', L('Olası çiftler sıralıdır ve döngüleri de içerir. [2] bölüm 4', 'Pairs are ordered and include loops. [2] section 4')), tile(L('Karşılıklı bağlantı', 'Symmetric links'), m.symmetric), tile(L('Döngü', 'Loops'), m.loops), tile(L('Çevrimsel geçişlilik', 'Cyclic transitivity'), m.trCyclic, 'u→v→w→u'), tile(L('Geçişli geçişlilik', 'Transitive transitivity'), m.trTransitive, 'u→v→w, u→w')]),
      card(L('Yönlü düğüm ölçüleri', 'Directed node measures'), table([nodeCol(), ...[['dOut', 'd⁺'], ['dIn', 'd⁻'], ['sOut', 's⁺'], ['sIn', 's⁻'], ['ccOut', 'cc⁺'], ['ccIn', 'cc⁻'], ['ccCyclic', L('cc çevrimsel', 'cc cyclic')], ['ccTransitive', L('cc geçişli', 'cc transitive')]].map(([key, label]) => ({ key, label, num: 1 }))], [...r.directed.n].map(([id, x]) => ({ id, ...x })), { name: 'yonlu', sort: { key: 'dOut', dir: -1 } })));
  }
  return out;
}

// ── Yapı ──────────────────────────────────────────────────────────────────

const ivText = (r) => `${r.openLeft ? ']' : '['}${fmt(r.b)}, ${fmt(r.e)}${r.openRight ? '[' : ']'}`;
const box = (r) => Object.fromEntries(r.nodes.map((v) => [v, [[r.b, r.e]]]));
function withStream(build, height = 340) {
  const v = newStream(height, { onTime: (t) => { app.t = t; } }).set(layer().S);
  return [card(null, v.el), build(v)];
}
/** Kümeleri listeler; seçilen satır çizimde boyanır. */
function clusterList(v, rows, name) {
  const cols = [{ key: 'names', label: L('Düğümler', 'Nodes') }, { key: 'size', label: L('Boyut', 'Size'), num: 1 }, { key: 'iv', label: L('Zaman', 'Time') }, { key: 'dur', label: L('Süre', 'Duration'), num: 1 }];
  const data = rows.map((r) => ({ ...r, names: r.nodes.join(', '), size: r.nodes.length, iv: ivText(r), dur: r.e - r.b + (layer().S.discrete ? 1 : 0) }));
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
          return [h('p', { class: 'foot' }, L(`${num(r.length)} zayıf bağlı bileşen. Zaman yönü gözetilmez.`, `${num(r.length)} weakly connected components. Time order is ignored.`)), table([{ key: 'i', label: '#', num: 1 }, { key: 'names', label: L('Düğümler', 'Nodes') }, { key: 'size', label: L('Boyut', 'Size'), num: 1 }], r.map((c, i) => ({ i: i + 1, c, names: Object.keys(c).join(', '), size: Object.keys(c).length })), { name: 'zayif-bilesenler', onRow: (x) => v.mark([{ cluster: x.c, color: solid((x.i - 1) % 8) }]) })];
        }) : app.form.comp === 'strong' ? later('strong', null, (r) => [h('p', { class: 'foot' }, L(`${num(r.length)} bileşen W’yi parçalara ayırır: her anda o anki çizgenin bir bileşeni.`, `${num(r.length)} components partition W: at each time, a component of the graph at that time.`)), clusterList(v, r, 'bilesenler')])
          : later('strongClusters', null, (r) => [h('p', { class: 'foot' }, L(`${num(r.length)} küme; birbirinin üstüne binebilir. Erişilebilirlik akışının en büyük kompakt klikleridir.`, `${num(r.length)} clusters, possibly overlapping: maximal compact cliques of the reachability stream.`)), clusterList(v, r, 'guclu-kumeler')], { ask: L('Aynı anda birbirine erişen her çift için bağlantı kurar; büyük bileşenlerde uzun sürebilir.', 'Links every pair that can reach each other at the same time; long for large components.') }))),
      card(L('Bağlılık', 'Connectedness'), later('connected', null, (r) => h('div', { class: 'tiles' }, tile(L('Zayıf bağlı', 'Weakly connected'), r.weak), tile(L('Güçlü bağlı', 'Strongly connected'), r.strong))))];
    },
    cores: () => withStream((v) => card(L('k-çekirdekler ve k-kabuklar', 'k-cores and k-shells'), later('cores', null, (r) => {
      const max = Math.max(0, ...r.map((x) => x.core)), k = Math.min(app.form.core ?? max, max), one = (f) => { const c = {}; for (const x of r) if (f(x)) (c[x.id] ||= []).push([x.b, x.e]); return c; };
      const paint = (k) => v.mark([{ cluster: one((x) => x.core >= k), color: solid(0) }]);
      requestAnimationFrame(() => paint(k));
      const W = r.reduce((s, x) => s + x.e - x.b, 0) || 1;
      return [h('p', { class: 'foot' }, L(`En yüksek çekirdek ${max}. Boyalı alan seçilen k için k-çekirdektir.`, `Highest core is ${max}. The highlighted area is the k-core for the chosen k.`)),
        max < 8 ? segmented(Array.from({ length: max + 1 }, (_, i) => [i, `k = ${i}`]), k, (x) => { app.form.core = x; paint(x); }, 'k') : field('k', input(k, (x) => { app.form.core = Math.max(0, Math.min(max, parseInt(x, 10) || 0)); paint(app.form.core); }, { inputMode: 'numeric' })),
        table([{ key: 'k', label: 'k', num: 1 }, { key: 'share', label: L('k-kabuk payı', 'k-shell share'), num: 1 }, { key: 'n', label: L('Düğüm', 'Nodes'), num: 1 }], Array.from({ length: max + 1 }, (_, i) => { const x = r.filter((y) => y.core === i); return { k: i, share: x.reduce((s, y) => s + y.e - y.b, 0) / W, n: new Set(x.map((y) => y.id)).size }; }), { name: 'kabuklar', search: false }),
        h('h3', { class: 'sec' }, L('Çekirdek sayıları', 'Core numbers')), table([nodeCol(), { key: 'core', label: L('Çekirdek', 'Core'), num: 1 }, { key: 'iv', label: L('Zaman', 'Time') }], r.map((x) => ({ ...x, iv: ivText(x) })), { name: 'cekirdekler', sort: { key: 'core', dir: -1 } })];
    })))
  };
  void S;
  return [k, body[app.sub.structure]()];
}

// ── Yollar ────────────────────────────────────────────────────────────────

const nodeSelect = (v, set) => select(layer().S.V.map((x) => [x, layer().S.label.get(x) || x]), v, set);
const timeInput = (v, set) => input(show(v), (x) => { try { set(parse(x)); } catch (e) { toast(message(e.message), 'error'); } });
function pathForm() {
  const S = layer().S, f = (app.form.path ||= {});
  if (f.key !== layer().key) Object.assign(f, { key: layer().key, u: S.V[0], v: S.V[S.V.length - 1], a: S.times.get(S.V[0])[0]?.b ?? S.T[0].b, w: last(S.times.get(S.V[S.V.length - 1]).at(-1) ?? S.T.at(-1), S.discrete), gamma: 0, delay: 0, result: null });
  return f;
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
      const runIt = () => res.replaceChildren(later('reachable', { from: [f.a, f.u] }, (r) => {
        const c = {}; for (const x of r.cluster) (c[x.id] ||= []).push([x.b, x.e]);
        const hops = r.tree.links.flatMap((l) => l.times.map((t) => ({ t: t[0], u: l.u, v: l.v }))).sort((a, b) => a.t - b.t);
        requestAnimationFrame(() => v.mark([{ cluster: c, color: solid(0) }]));
        return [h('p', { class: 'foot' }, L(`${num(Object.keys(c).length)} / ${num(S.V.length)} düğüme erişiliyor. Boyalı alan erişilebilir küme R(r).`, `${num(Object.keys(c).length)} of ${num(S.V.length)} nodes reached. The highlighted area is R(r).`)), h('div', { class: 'actions' }, button(L('Çağlayanı akış olarak aç', 'Open cascade as a stream'), () => { if (push(r.tree, L(`Çağlayan (${fmt(f.a)}, ${f.u})`, `Cascade (${fmt(f.a)}, ${f.u})`))) go('stream'); }, { kind: 'tinted' })),
          table([{ key: 't', label: L('Varış', 'Arrival'), num: 1, fmt: (x) => fmt(x) }, { key: 'u', label: L('Önceki', 'From') }, { key: 'v', label: L('Düğüm', 'Node') }, { key: 'w', label: L('Erişme süresi', 'Time to reach'), num: 1 }], hops.map((x) => ({ ...x, w: x.t - f.a })), { name: 'caglayan' })];
      }));
      requestAnimationFrame(runIt);
      const set = (k) => (x) => { f[k] = x; runIt(); };
      return [group(L('Kök r = (α, u)', 'Root r = (α, u)'), [field(L('Düğüm u', 'Node u'), nodeSelect(f.u, set('u'))), field(L('Zaman α', 'Time α'), timeInput(f.a, set('a')))]), card(null, v.el), card(L('Erişilebilir küme ve çağlayan', 'Reachable cluster and cascade'), res)];
    },
    pairs: () => card(L('Uzaklık ve gecikme', 'Distance and latency'), later('summary', null, (r) => {
      const rows = [...r.distance].flatMap(([u, m]) => [...m].filter(([v]) => v !== u).map(([v, d]) => ({ u, v, d, l: r.latency.get(u).get(v) }))), ok = rows.filter((x) => x.d < Infinity).length;
      return [h('div', { class: 'tiles' }, tile(L('Çap', 'Diameter'), r.diameter, 'max ∂', L('W’nin iki öğesi arasındaki en büyük sonlu uzaklık. [1] bölüm 14', 'Largest finite distance between elements of W. [1] section 14')), tile(L('En uzun gecikme', 'Lapse'), dur(r.lapse), 'max ℓ', L('En büyük sonlu gecikme (lapse). [1] bölüm 14', 'Largest finite latency. [1] section 14')), tile(L('Taşma zamanı', 'Flood time'), dur(r.floodTime), 'max T', L('Bir öğeden diğerine erişmek için gereken en büyük sonlu süre; sürekli zamanda üst sınırdır. [1] bölüm 14', 'Largest finite time to reach; a supremum in continuous time. [1] section 14')), tile(L('Erişilen çift', 'Reachable pairs'), rows.length ? ok / rows.length : 0)),
        table([{ key: 'u', label: L('Nereden', 'From') }, { key: 'v', label: L('Nereye', 'To') }, { key: 'd', label: L('Uzaklık', 'Distance'), num: 1, title: '∂(u,v)' }, { key: 'l', label: L('Gecikme', 'Latency'), num: 1, title: 'ℓ(u,v)' }], rows, { name: 'ciftler', sort: { key: 'd', dir: 1 } })];
    }, { ask: L('Her düğümden her düğüme, bütün başlangıç anları için hesaplanır.', 'Computed from every node to every node for all starting times.') })),
    central: () => {
      const c = (app.form.close ||= { cost: 'distance', gamma: 1 }), t = app.t;
      return [card([h('h3', null, L(`Yakınlık, t = ${fmt(t)}`, `Closeness, t = ${fmt(t)}`))], h('div', { class: 'list flat' }, field('t', timeInput(t, (x) => { app.t = x; fixTime(); render(); })), field(L('Maliyet', 'Cost'), select([['distance', L('Uzunluk ∂', 'Length ∂')], ['time', L('Süre + γ·∂', 'Time + γ·∂')]], c.cost, (x) => { c.cost = x; render(); })), c.cost === 'time' && field('γ', numIn(c.gamma, (x) => { c.gamma = x; render(); }))),
        later('closeness', { t, ...c }, (r) => table([nodeCol(), { key: 'c', label: 'Cₜ(v)', num: 1 }], [...r].map(([id, x]) => ({ id, c: x })), { name: 'yakinlik', sort: { key: 'c', dir: -1 } }))),
      card(L('Arasındalık', 'Betweenness'), h('p', { class: 'foot' }, L('En kısa en hızlı yolların ne kadarının düğümden geçtiği, bütün başlangıç ve bitiş anları üzerinden kesin integralle.', 'Share of shortest fastest paths through the node, integrated exactly over all start and end times.')),
        later('betweenness', null, (r) => { const all = layer().S.T.reduce((s, x) => s + x.e - x.b, 0) ** 2; return table([nodeCol(), { key: 'b', label: 'B(v)', num: 1 }, { key: 'n', label: 'B(v)/|T|²', num: 1 }], [...r].map(([id, b]) => ({ id, b, n: all ? b / all : 0 })), { name: 'arasindalik', sort: { key: 'b', dir: -1 } }); }, { ask: L(`Kesin hesap ağırdır: ${num(S.V.length)} düğüm, ${num(S.links.reduce((s, x) => s + x.times.length, 0))} bağlantı aralığı. 25 düğüm ve 200 aralık için yaklaşık 15 saniye sürer, büyük veride çok daha uzun. İstediğiniz an durdurabilirsiniz.`, `The exact computation is heavy: ${num(S.V.length)} nodes, ${num(S.links.reduce((s, x) => s + x.times.length, 0))} link intervals. 25 nodes and 200 intervals take about 15 seconds, larger data much longer. You can stop at any time.`) }))];
    },
  };
  return [head, body[app.sub.paths]()];
}

// ── Kümeler ───────────────────────────────────────────────────────────────

/** "a: 1-4, 5-8; b: 5..9" → küme. Aralık yazılmazsa düğümün bütün zamanı alınır. */
function parseCluster(text) {
  const S = layer().S, out = {}, names = [...S.V].sort((a, b) => b.length - a.length);
  for (const part of text.split(/[;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const id = names.find((v) => part === v || (part.startsWith(v) && /^\s*:/.test(part.slice(v.length))));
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
const family = () => Object.fromEntries(app.clusters.map((c) => [c.name, Object.fromEntries(Object.entries(c.set).filter(([v]) => layer().S.times.has(v)))]).filter(([, s]) => Object.keys(s).length));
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
    names.map((k) => card(L(`${k} kümesinin arasındalığı`, `Betweenness of ${k}`), later('betweennessOf', { X: F[k] }, (x) => h('div', { class: 'tiles' }, tile('B(X)', x)), { ask: L('Kümeye uğrayan en kısa en hızlı yollar.', 'Shortest fastest paths that meet the cluster.') }))).slice(0, 6)])];
}

// ── Dönüştür ──────────────────────────────────────────────────────────────

async function transform(kind, args, name, other) {
  try { const spec = await run('transform', { kind, args, other }); if (push({ ...spec, timeFormat: layer().spec.timeFormat }, name)) { go('stream'); toast(L(`“${name}” açıldı. Bütün ekranlar artık bu akışı çözümlüyor.`, `“${name}” opened. All views now analyse this stream.`)); return true; } }
  catch (e) { if (!e.stopped) toast(message(e.message), 'error'); }
  return false;
}
function viewTransform() {
  const S = layer().S, a = S.T[0].b, b = last(S.T.at(-1), S.discrete);
  const ask = (title, body, act) => () => sheet(title, body, [{ label: L('Uygula', 'Apply'), run: async (close) => { if (await act()) close(); } }]);
  const sel = { a, b, pick: new Set(S.V) }, d = { delta: Number(((b - a) / 20).toPrecision(2)) || 1, weighted: true }, tau = { v: 1 }, core = { k: 2 };
  if (S.discrete) d.delta = Math.max(1, Math.round(d.delta));
  const chips = () => { const el = h('div', { class: 'chips' }), draw = () => el.replaceChildren(...S.V.slice(0, 400).map((v) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(sel.pick.has(v)), onClick: (e) => { const on = !sel.pick.has(v); on ? sel.pick.add(v) : sel.pick.delete(v); e.currentTarget.setAttribute('aria-pressed', String(on)); } }, S.label.get(v) || v))); draw(); return [h('div', { class: 'actions' }, button(L('Hepsi', 'All'), () => { sel.pick = new Set(S.V); draw(); }, { kind: 'plain' }), button(L('Hiçbiri', 'None'), () => { sel.pick = new Set(); draw(); }, { kind: 'plain' })), el]; };
  const second = (kind, name) => () => { const f = h('input', { type: 'file', accept: '.xlsx,.json,.csv,.tsv,.txt', onChange: async (e) => {
    try { const F = await readFile(e.target.files[0]); let o; if (/^\s*\{/.test(F[0].text || '')) o = readJSON(JSON.parse(F[0].text)); else { const { links, nodes } = pickTables(F.map((f) => (f.tab ? f : { ...f, tab: splitTable(f.text) }))), tab = links.tab; o = tableToSpec(tab, guessRoles(tab), { nodeTab: nodes?.tab, nodeRoles: nodes && guessRoles(nodes.tab, 'nodes'), bipartite: S.bipartite, directed: S.directed, discrete: S.discrete }).spec; } await transform(kind, {}, name, o); } catch (x) { toast(message(x.message), 'error'); } } }); f.click(); };
  const row = rowButton;
  return [
    group(L('Seçim', 'Selection'), [
      row(L('Alt akış', 'Sub-stream'), L('Düğümlere ve zamana göre kes', 'Cut by nodes and time'), ask(L('Alt akış', 'Sub-stream'), [group(L('Zaman', 'Time'), [field(L('Başlangıç', 'Start'), timeInput(a, (x) => { sel.a = x; })), field(L('Bitiş', 'End'), timeInput(b, (x) => { sel.b = x; }))]), group(L('Düğümler', 'Nodes'), h('div', { class: 'row block' }, chips()))], () => transform('sub', { nodes: [...sel.pick], time: [sel.a, sel.b] }, L('Alt akış', 'Sub-stream')))),
      app.clusters.length > 0 && row(L('Kümenin alt akışı', 'Cluster sub-stream'), L('S(C): yalnız kümenin içi', 'S(C): inside a cluster only'), () => { const F = family(); sheet(L('Küme seç', 'Pick a cluster'), group(null, Object.keys(F).map((k) => row(k, null, () => { document.querySelector('.scrim')?.remove(); transform('sub', { cluster: F[k] }, `S(${k})`); })))); }),
      row(L('k-çekirdek', 'k-core'), L('Yalnız çekirdekte kalanlar', 'Keep only the core'), ask(L('k-çekirdek', 'k-core'), group(null, field('k', input(2, (x) => { core.k = parseInt(x, 10) || 0; }, { inputMode: 'numeric' }))), () => transform('core', { k: core.k }, L(`${core.k}-çekirdek`, `${core.k}-core`))))]),
    group(L('Zaman ve ağırlık', 'Time and weight'), [
      row(L('Δ çözümlemesi', 'Δ-analysis'), L('Δ içinde en az bir kez görülen bağı sürekli say', 'Treat ties seen at least once within Δ as continuous'), ask(L('Δ çözümlemesi', 'Δ-analysis'), group(null, [field('Δ', input(d.delta, (x) => { d.delta = Number(x.replace(',', '.')); }, { inputMode: 'decimal' })), toggle(L('Ağırlık ver', 'Add weights'), true, (x) => { d.weighted = x; }, L('Ağırlık, Δ penceresindeki bağlantı süresidir', 'Weight is the linked time within the Δ window'))], L('Anlık bağlantılar (mesaj, arama) için gereklidir: süresi 0 olan bağların yoğunluğu 0’dır. Yeni T iki uçtan Δ/2 kısalır.', 'Needed for instantaneous links (messages, calls), whose density is 0. The new T is shorter by Δ/2 at both ends.')), () => transform('delta', { ...d }, `Δ = ${d.delta}`))),
      S.weighted && row(L('Ağırlık eşiği', 'Weight threshold'), L('Sτ: ağırlığı τ ve üstü olanlar', 'Sτ: weights at least τ'), ask(L('Ağırlık eşiği', 'Weight threshold'), group(null, field('τ', input(1, (x) => { tau.v = Number(x.replace(',', '.')); }, { inputMode: 'decimal' }))), () => transform('threshold', { tau: tau.v }, `τ = ${tau.v}`)))]),
    group(L('Türetilmiş akışlar', 'Derived streams'), [
      ...(S.bipartite ? [['top', L('Üst izdüşüm', 'Top projection'), L('Ortak alt komşusu olan üst düğümler bağlanır', 'Top nodes are linked by common bottom neighbours')], ['bottom', L('Alt izdüşüm', 'Bottom projection'), L('Ortak üst komşusu olan alt düğümler bağlanır', 'Bottom nodes are linked by common top neighbours')]].map(([k, t, n]) => {
        const st = { w: 'count' }, W = [['count', L('Ortak komşu sayısı', 'Common neighbours')], ['jaccard', L('Jaccard katsayısı', 'Jaccard coefficient')], ['none', L('Ağırlıksız', 'Unweighted')]];
        return row(t, n, ask(t, group(null, field(L('Bağlantı ağırlığı', 'Link weight'), select(W, 'count', (x) => { st.w = x; })), L('Ortak komşu sayısı ω(t,uv) = |Nₜ(u)∩Nₜ(v)|. Jaccard, bunu iki düğümün o andaki bütün komşularına böler; komşusu çok olan düğümün her düğümle ortak görünmesini önler.', 'Common neighbours: ω(t,uv) = |Nₜ(u)∩Nₜ(v)|. Jaccard divides this by all neighbours of the two nodes at that time, so highly linked nodes do not look close to everyone.')), () => transform(k, { weighted: st.w === 'none' ? false : st.w }, st.w === 'jaccard' ? `${t} (Jaccard)` : t)));
      }) : []),
      app.clusters.length > 1 && row(L('Bölüm akışı', 'Quotient stream'), L('Her küme bir düğüm olur', 'Each cluster becomes a node'), () => transform('quotient', { family: family() }, L('Bölüm akışı', 'Quotient stream'))),
      row(L('Çizgi akışı', 'Line stream'), L('Her bağlantı bir düğüm olur', 'Each link becomes a node'), () => transform('line', {}, L('Çizgi akışı', 'Line stream'))),
      row(L('Erişilebilirlik akışı', 'Reachability stream'), L('Aynı anda birbirine erişenler bağlı', 'Links nodes that reach each other at the same time'), () => transform('reach', {}, L('Erişilebilirlik akışı', 'Reachability stream'))),
      S.directed && row(L('Yönsüz görünüm', 'Undirected view'), L('Okları at', 'Drop directions'), () => transform('undirected', {}, L('Yönsüz görünüm', 'Undirected view')))]),
    group(L('İkinci akışla', 'With a second stream'), [row(L('Birleşim', 'Union'), L('İki akıştan birinde olanlar', 'Present in either stream'), second('union', L('Birleşim', 'Union'))), row(L('Kesişim', 'Intersection'), L('İki akışta da olanlar', 'Present in both streams'), second('intersect', L('Kesişim', 'Intersection')))]),
    group(L('Çizge', 'Graph'), row(L('Üretilen çizge G(S)', 'Induced graph G(S)'), L('Düğüm ve bağlantı ortalamalarını CSV olarak indir (Gephi’ye uygun)', 'Download averaged edges as CSV (Gephi-ready)'), () => { const g = inducedGraph(S); save('uretilen-cizge.csv', ['Source,Target,Type,Weight,Presence', ...g.links.map((l) => [l.u, l.v].map((x) => `"${x.replace(/"/g, '""')}"`).join(',') + `,${S.directed ? 'Directed' : 'Undirected'},${l.weight},${l.presence}`)].join('\n')); }))];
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
