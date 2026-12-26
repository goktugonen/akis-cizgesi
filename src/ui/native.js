// Masaüstü programı: arayüzün hesap işçisinin yerini yerel çekirdek alır (masaustu/src/main.rs).
import { parse } from '../engine/engine.js';
import { serve } from './serve.js';

let count = 0;
globalThis.__NATIVE__ = {
  /** Worker ile aynı biçimde konuşan bir bağlantı; her bağlantının kendi çekirdeği vardır. */
  connect() {
    const id = `${Date.now()}-${++count}`, w = { onmessage: null, onerror: null };
    let over = false, now = null, seen = -1, queue = Promise.resolve();
    const ask = async (what, body) => {
      const r = await fetch(`/${what}/${id}`, { method: 'POST', body });
      if (!r.ok) throw Object.assign(new Error((await r.text()) || `HTTP ${r.status}`), { fatal: true });
      return r;
    };
    const say = (data) => { if (!over) w.onmessage?.({ data }); }, progress = (p) => { if (now !== null && p !== seen) { seen = p; say({ id: now, progress: p }); } };
    const raw = async (req) => (await ask('cagri', typeof req === 'string' ? req : JSON.stringify(req))).text();
    const E = {
      raw,
      bytes: async (req) => new Uint8Array(await (await ask('cagri', JSON.stringify(req))).arrayBuffer()),
      call: async (op, args, key = 's', more) => parse(await raw({ op, key, args, ...more })),
      load: async (spec, key = 's') => parse(await raw({ op: 'load', key, spec })),
      feed: (u8) => ask('besle', u8),
    };
    const handle = serve(E, say, progress);
    const watch = setInterval(async () => { if (now !== null) { try { const p = Number(await (await ask('ilerleme')).text()); if (p > 0) progress(p); } catch { /* hesap sürüyor */ } } }, 250);
    w.postMessage = (m) => { queue = queue.then(async () => { if (over) return; now = m.id; await handle(m); now = null; }); };
    w.terminate = () => { over = true; clearInterval(watch); ask('kapat').catch(() => {}); };
    return w;
  },
};
