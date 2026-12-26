// Arayüzün iletilerini çekirdeğe götürür. Çekirdek tarayıcıda işçinin içindeki WebAssembly'dir,
// masaüstünde yerel programdır; ikisi aynı işlevleri verir (yerel olanlar söz döndürür).
import { parse } from '../engine/engine.js';
import { shape } from '../engine/shape.js';

export function serve(E, reply, progress) {
  /** Büyük tabloyu dosyadan 8 MB'lık parçalarla okur; dosyanın bütünü hiçbir an bellekte durmaz. */
  async function read({ key, options, tables }) {
    const total = tables.reduce((s, t) => s + t.blob.size, 0) || 1, enc = new TextEncoder();
    let done = 0;
    await E.call('open', options);
    for (const { blob, encoding, ...t } of tables) {
      await E.call('table', { ...t, size: blob.size });
      const dec = encoding && new TextDecoder(encoding);
      for (let i = 0; i < blob.size; i += 8 << 20) {
        let u8 = new Uint8Array(await blob.slice(i, i + (8 << 20)).arrayBuffer());
        done += u8.length;
        if (dec) u8 = enc.encode(dec.decode(u8, { stream: true }));
        await E.feed(u8);
        progress((done / total) * 0.6);
      }
    }
    return E.call('close', {}, key);
  }
  return async function handle({ id, load, spec, key, op, args, read: source, bytes }) {
    try {
      if (source) return reply({ id, result: await read(source) });
      if (spec) await E.load(spec, key);
      if (load) parse(await E.raw(`{"op":"load","key":${JSON.stringify(key)},"spec":${load}}`));
      if (!op) return reply({ id, result: true });
      if (bytes) {
        const u8 = await E.bytes({ op, key, args });
        if (u8[0] === 123) parse(new TextDecoder().decode(u8));
        return reply({ id, result: u8 }, [u8.buffer]);
      }
      if (op === 'text') return reply({ id, result: await E.raw({ op: 'spec', key }) });
      reply({ id, result: shape(op, await E.call(op, args || {}, key)) });
    } catch (e) { reply({ id, error: e.message || String(e), fatal: !!e.fatal }); }
  };
}
