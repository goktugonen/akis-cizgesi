// Hesap işçisi: Rust çekirdeğinin bir kopyasını taşır. İletiler sırayla işlenir.
import { createEngine, parse } from '../engine/engine.js';
import { shape } from '../engine/shape.js';
let E = null, now = null, seen = 0;
const progress = (p) => { const n = performance.now(); if (now !== null && n - seen > 80) { seen = n; postMessage({ id: now, progress: p }); } };

/** Büyük tabloyu dosyadan 8 MB'lık parçalarla okur; dosyanın bütünü hiçbir an bellekte durmaz. */
async function read({ key, options, tables }) {
  const total = tables.reduce((s, t) => s + t.blob.size, 0) || 1, enc = new TextEncoder();
  let done = 0;
  E.call('open', options);
  for (const { blob, encoding, ...t } of tables) {
    E.call('table', { ...t, size: blob.size });
    const dec = encoding && new TextDecoder(encoding);
    for (let i = 0; i < blob.size; i += 8 << 20) {
      let u8 = new Uint8Array(await blob.slice(i, i + (8 << 20)).arrayBuffer());
      done += u8.length;
      if (dec) u8 = enc.encode(dec.decode(u8, { stream: true }));
      E.feed(u8);
      progress((done / total) * 0.6);
    }
  }
  return E.call('close', {}, key);
}
async function handle({ id, init, load, spec, key, op, args, read: source, bytes }) {
  now = id;
  try {
    if (init) { E = await createEngine(init, { onProgress: progress }); return postMessage({ id, result: true }); }
    if (source) return postMessage({ id, result: await read(source) });
    if (spec) E.load(spec, key);
    if (load) parse(E.raw(`{"op":"load","key":${JSON.stringify(key)},"spec":${load}}`));
    if (!op) return postMessage({ id, result: true });
    if (bytes) {
      const u8 = E.bytes({ op, key, args });
      if (u8[0] === 123) parse(new TextDecoder().decode(u8));
      return postMessage({ id, result: u8 }, [u8.buffer]);
    }
    if (op === 'text') return postMessage({ id, result: E.raw({ op: 'spec', key }) });
    postMessage({ id, result: shape(op, E.call(op, args || {}, key)) });
  } catch (e) { postMessage({ id, error: e.message || String(e), fatal: !!e.fatal }); }
}
let queue = Promise.resolve();
onmessage = ({ data }) => { queue = queue.then(() => handle(data)); };
