// Hesap işçisi: Rust çekirdeğinin bir kopyasını taşır. İletiler sırayla işlenir.
import { createEngine } from '../engine/engine.js';
import { serve } from './serve.js';
let handle = null, now = null, seen = 0;
const progress = (p) => { const n = performance.now(); if (now !== null && n - seen > 80) { seen = n; postMessage({ id: now, progress: p }); } };
async function take(m) {
  now = m.id;
  if (!m.init) return handle(m);
  try { handle = serve(await createEngine(m.init, { onProgress: progress }), (r, t) => postMessage(r, t || []), progress); postMessage({ id: m.id, result: true }); } catch (e) { postMessage({ id: m.id, error: e.message || String(e), fatal: true }); }
}
let queue = Promise.resolve();
onmessage = ({ data }) => { queue = queue.then(() => take(data)); };
