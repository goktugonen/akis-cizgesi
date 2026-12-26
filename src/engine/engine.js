// Rust çekirdeğinin (cekirdek/) WebAssembly sarmalayıcısı. Tarayıcı işçisinde ve Node'da aynı çalışır.

/** {"$m":[[k,v],…]} → Map; gerisi olduğu gibi. */
export function hydrate(x) {
  if (!x || typeof x !== 'object') return x;
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) if (typeof x[i] === 'object') x[i] = hydrate(x[i]); return x; }
  if (x.$m) return new Map(hydrate(x.$m));
  for (const k in x) if (typeof x[k] === 'object') x[k] = hydrate(x[k]);
  return x;
}
/** Çekirdeğin yanıt metni → sonuç; hata yanıtı istisnaya çevrilir. */
export function parse(text) {
  const r = JSON.parse(text);
  if (r?.$error !== undefined) throw new Error(r.$error);
  return hydrate(r);
}

/** bytes: çekirdek.wasm ya da derlenmiş WebAssembly.Module. onProgress: 0..1 */
export async function createEngine(bytes, { onProgress } = {}) {
  let panic = null;
  const text = new TextDecoder(), enc = new TextEncoder();
  const read = (p, n) => text.decode(new Uint8Array(x.memory.buffer, p >>> 0, n >>> 0));
  const r = await WebAssembly.instantiate(bytes, { env: { progress: (v) => onProgress?.(v), failed: (p, n) => { panic = read(p, n); } } });
  const x = (r.instance || r).exports;
  x.start();
  const guard = (f) => {
    try { return f(); } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e;
      const full = !panic || /memory|alloc|capacity/.test(panic);
      throw Object.assign(new Error(full ? 'Bellek yetmedi: tarayıcı sekmesi en çok 4 GB kullanabilir. Daha büyük veri için masaüstü programını kullanın ya da zaman aralığını daraltın.' : `Çekirdek hatası: ${panic}`), { fatal: true });
    }
  };
  const send = (u8) => { const p = guard(() => x.alloc(u8.length)); new Uint8Array(x.memory.buffer, p >>> 0, u8.length).set(u8); return p; };
  const ask = (req, take) => {
    const u8 = enc.encode(typeof req === 'string' ? req : JSON.stringify(req)), p = send(u8), r = BigInt.asUintN(64, guard(() => x.call(p, u8.length)));
    const s = take(Number(r & 0xffffffffn), Number(r >> 32n));
    x.done();
    return s;
  };
  const raw = (req) => ask(req, read);
  return {
    raw,
    /** Yanıtın baytları (büyük CSV'ler metne çevrilmeden Blob olur). */
    bytes: (req) => ask(req, (p, n) => new Uint8Array(x.memory.buffer, p, n).slice()),
    call: (op, args, key = 's', more) => parse(raw({ op, key, args, ...more })),
    load: (spec, key = 's') => parse(raw({ op: 'load', key, spec })),
    feed: (u8) => { const p = send(u8); guard(() => x.feed(p, u8.length)); },
    memory: () => x.memory.buffer.byteLength,
  };
}
