// Arayüz ile çekirdek arasındaki katman: işçi havuzu, büyük hesapların bölünmesi, süre tahmini.
import { L } from './dom.js';
const native = globalThis.__NATIVE__; // masaüstü programı aynı iletileri yerel çekirdeğe götürür
const cores = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
/** Kaynaklarına göre bölünebilen işlemler: toplam parça sayısının adı ve birleştirme. */
const SPLIT = {
  summary: ['n', (a, b) => {
    for (const k of ['diameter', 'lapse', 'floodTime']) a[k] = Math.max(a[k], b[k]);
    for (const k of ['reached', 'hops', 'lat']) a[k] += b[k];
    b.histogram.forEach((x, i) => { a.histogram[i] = (a.histogram[i] || 0) + x; });
    for (const k of ['distance', 'latency']) if (a[k]) for (const [u, m] of b[k]) a[k].set(u, m);
    return a;
  }],
  closeness: ['n', (a, b) => { for (const [k, v] of b) a.set(k, v); return a; }],
  betweenness: ['sources', (a, b) => { for (const [k, v] of b) a.set(k, a.get(k) + v); return a; }],
  betweennessAt: ['sources', (a, b) => { b.node.forEach(([, x], i) => { a.node[i][1] += x; }); a.time += b.time; return a; }],
  betweennessOf: ['sources', (a, b) => a + b],
};
const stopped = () => Object.assign(new Error('durduruldu'), { stopped: true });

let module = null, seq = 0;
/** Sıkıştırılmış çekirdek → WebAssembly.Module (bir kez derlenir, bütün işçiler paylaşır). */
function compile() {
  return (module ||= (async () => {
    let bytes;
    if (globalThis.__CORE__) {
      const raw = Uint8Array.from(atob(globalThis.__CORE__), (c) => c.charCodeAt(0));
      bytes = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      globalThis.__CORE__ = null;
    } else bytes = await (await fetch(new URL('../engine/cekirdek.wasm', import.meta.url))).arrayBuffer();
    return WebAssembly.compile(bytes);
  })().catch((e) => { module = null; throw new Error(L(`Hesap çekirdeği açılamadı. Tarayıcınızı güncelleyin (Chrome, Edge, Firefox ya da Safari 16.4 ve üstü). ${e.message}`, `The compute core could not start. Please update your browser (Chrome, Edge, Firefox or Safari 16.4+). ${e.message}`)); }));
}

class Unit {
  constructor() {
    this.jobs = new Map(); this.has = new Set(); this.busy = new Map();
    this.w = native ? native.connect() : globalThis.__WORKER__ ? new Worker(URL.createObjectURL(new Blob([globalThis.__WORKER__], { type: 'text/javascript' }))) : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.w.onmessage = ({ data }) => {
      const j = this.jobs.get(data.id);
      if (!j) return;
      if (data.progress !== undefined) return j.progress?.(data.progress);
      this.jobs.delete(data.id);
      if (data.error === undefined) return j.resolve(data.result);
      if (data.fatal) this.end(new Error(data.error)); // belleği bozulan çekirdek yeniden kurulur
      j.reject(new Error(data.error));
    };
    this.w.onerror = (e) => this.end(new Error(e.message || 'Worker'));
    this.ready = native ? Promise.resolve() : compile().then((init) => this.send({ init }));
    this.ready.catch(() => {});
  }
  send(m, progress) {
    if (this.dead) return Promise.reject(stopped());
    const id = ++seq;
    return new Promise((resolve, reject) => { this.jobs.set(id, { resolve, reject, progress }); this.w.postMessage({ id, ...m }); });
  }
  async ask(m, progress) { await this.ready; return this.send(m, progress); }
  end(e) { this.dead = true; this.w.terminate(); for (const j of this.jobs.values()) j.reject(e); this.jobs.clear(); }
}
let units = [];
const unit = (i) => { if (!units[i] || units[i].dead) units[i] = new Unit(); return units[i]; };

/** Katmanı çekirdeğe yükler. Küçük katman JSON olarak gider; büyük katman tarifinden yeniden kurulur. */
function ensure(u, layer, progress) {
  if (u.has.has(layer.key)) return undefined;
  if (!u.busy.has(layer.key)) u.busy.set(layer.key, bring(u, layer, progress).finally(() => u.busy.delete(layer.key)));
  return u.busy.get(layer.key);
}
async function bring(u, layer, progress) {
  const { recipe } = layer;
  if (!recipe) await u.ask({ key: layer.key, spec: layer.spec }, progress);
  else if (recipe.source) await u.ask({ read: { ...recipe.source, key: layer.key } }, progress);
  else { await ensure(u, recipe.from, progress); await u.ask({ key: recipe.from.key, op: 'transform', args: { ...recipe.args, into: layer.key, limit: -1 } }, progress); }
  u.has.add(layer.key);
}

/**
 * Bir işlemi çalıştırır. progress(oran, kalan saniye). Uzun yol hesapları kaynak kaynak bölünür:
 * parçalar işçilere dağıtılır, kalan süre biten parçaların gerçek hızından hesaplanır.
 */
export async function run(layer, op, args, progress, o = {}) {
  const u = unit(0);
  await ensure(u, layer, progress);
  const m = { key: layer.key, op, args, ...o };
  if (!SPLIT[op]) return u.ask(m, progress);
  const plan = await u.ask({ key: layer.key, op: 'plan' }), [what, merge] = SPLIT[op], total = plan[what];
  if (plan.sources * (plan.arcs + plan.sources) < 2e5) return u.ask(m, progress);
  const parts = Math.min(total, native ? 40 : Math.max(48, cores * 16)), start = performance.now(), team = [u];
  let next = 0, done = 0, out;
  const work = async (x) => {
    while (next < parts) {
      const i = next++, r = await x.ask({ ...m, args: { ...args, from: Math.floor((i * total) / parts), to: Math.floor(((i + 1) * total) / parts) } });
      out = out === undefined ? r : merge(out, r); done++;
      const s = (performance.now() - start) / 1000;
      progress?.(done / parts, s > 1 ? (s / done) * (parts - done) : undefined);
    }
  };
  const first = work(u);
  // Ötekiler akışı ilk işçiden metin olarak alır; çok büyük akışta her kopya bellek ister, tek işçi kalır.
  const small = !layer.recipe || layer.info.intervals < 400000;
  const rest = !native && small && parts > 1 ? Array.from({ length: cores - 1 }, async (_, i) => {
    const x = unit(i + 1);
    team.push(x);
    if (!x.has.has(layer.key)) {
      if (layer.recipe) await x.ask({ key: layer.key, load: await (layer.text ||= u.ask({ key: layer.key, op: 'text' })) }); else await x.ask({ key: layer.key, spec: layer.spec });
      x.has.add(layer.key);
    }
    await work(x);
  }) : [];
  await Promise.all([first, ...rest]);
  return op === 'summary' && out.distance ? sorted(out, layer) : out;
}
/** Parçalar karışık sırada biter; satırları düğüm sırasına koyar. */
function sorted(out, layer) {
  const at = new Map(layer.S.V.map((v, i) => [v, i]));
  for (const k of ['distance', 'latency']) out[k] = new Map([...out[k]].sort((a, b) => at.get(a[0]) - at.get(b[0])));
  return out;
}
/** Büyük tabloyu okur: { info, report }. */
export async function open(key, source, progress) {
  const u = unit(0), r = await u.ask({ read: { ...source, key } }, progress);
  u.has.add(key);
  return r;
}
/** Dönüşümün sonucu küçükse akışın kendisi, büyükse yalnız özeti ({ info }) döner ve çekirdekte kalır. */
export async function derive(layer, args, key, limit) {
  const r = await run(layer, 'transform', { ...args, into: key, limit });
  if (r.info) units[0].has.add(key);
  return r;
}
export const drop = (key) => { for (const u of units) if (u && !u.dead && u.has.delete(key)) u.ask({ key, op: 'drop' }).catch(() => {}); };
export function cancel() { for (const u of units) u?.end(stopped()); units = []; }
