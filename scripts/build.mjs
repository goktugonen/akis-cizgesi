// Kaynakları tek dosyalık index.html'e derler. `--check` yalnız güncel mi diye bakar.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const at = (p) => new URL(`../${p}`, import.meta.url).pathname;
const bundle = async (entry) => (await build({ entryPoints: [at(entry)], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', loader: { '.csv': 'text', '.xlsx': 'binary' }, define: { 'import.meta.url': '""' } })).outputFiles[0].text;
const [app, worker] = await Promise.all([bundle('src/ui/app.js'), bundle('src/ui/worker.js')]);
// Çekirdek (Rust, WebAssembly) sıkıştırılıp dosyanın içine gömülür: npm run rust
const core = gzipSync(readFileSync(at('src/engine/cekirdek.wasm')), { level: 9 });
core[9] = 3; // gzip başlığındaki işletim sistemi baytı: her makinede aynı çıktı
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const html = readFileSync(at('src/ui/index.html'), 'utf8')
  .replace('<!--STYLE-->', () => `<style>${readFileSync(at('src/ui/style.css'), 'utf8').trim()}</style>`)
  .replace('<!--SCRIPT-->', () => `<script>globalThis.__CORE__='${core.toString('base64')}';globalThis.__WORKER__=${safe(JSON.stringify(worker))}</script>\n<script>${safe(app.trim())}</script>`);
const old = (() => { try { return readFileSync(at('index.html'), 'utf8'); } catch { return ''; } })();
if (process.argv.includes('--check')) { if (old !== html) { console.error('index.html güncel değil: npm run build'); process.exit(1); } } else { writeFileSync(at('index.html'), html); console.log(`index.html ${(html.length / 1024).toFixed(0)} KB`); }
