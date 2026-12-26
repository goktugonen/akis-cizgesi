import { createStream } from '../core/index.js';
import { OPS } from '../core/ops.js';
let S = null, key = null;
onmessage = ({ data: { id, k, spec, op, args } }) => {
  try {
    if (spec) { S = createStream(spec); key = k; }
    if (key !== k) throw new Error('Akış yüklenmedi');
    let last = 0;
    const progress = (p) => { const n = performance.now(); if (n - last > 80) { last = n; postMessage({ id, progress: p }); } };
    postMessage({ id, result: OPS[op](S, progress, args || {}) });
  } catch (e) { postMessage({ id, error: e.message || String(e) }); }
};
