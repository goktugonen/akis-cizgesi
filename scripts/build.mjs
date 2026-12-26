// Kaynakları tek dosyalık index.html'e derler. `--check` yalnız güncel mi diye bakar.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const at = (p) => new URL(`../${p}`, import.meta.url).pathname;
const bundle = async (entry) => (await build({ entryPoints: [at(entry)], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', loader: { '.csv': 'text', '.xlsx': 'binary' }, define: { 'import.meta.url': '""' } })).outputFiles[0].text;
const [app, worker, native] = await Promise.all([bundle('src/ui/app.js'), bundle('src/ui/worker.js'), bundle('src/ui/native.js')]);
// Çekirdek (Rust, WebAssembly) sıkıştırılıp dosyanın içine gömülür: npm run rust
const core = gzipSync(readFileSync(at('src/engine/cekirdek.wasm')), { level: 9 });
core[9] = 3; // gzip başlığındaki işletim sistemi baytı: her makinede aynı çıktı
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const html = readFileSync(at('src/ui/index.html'), 'utf8')
  .replace('<!--STYLE-->', () => `<style>${readFileSync(at('src/ui/style.css'), 'utf8').trim()}</style>`)
  .replace('<!--SCRIPT-->', () => `<script>globalThis.__CORE__='${core.toString('base64')}';globalThis.__WORKER__=${safe(JSON.stringify(worker))}</script>\n<script>${safe(app.trim())}</script>`);
// Masaüstü programının sayfası: çekirdek yerelde olduğu için WebAssembly ve işçi içermez.
const desk = readFileSync(at('src/ui/index.html'), 'utf8')
  .replace('<!--STYLE-->', () => `<style>${readFileSync(at('src/ui/style.css'), 'utf8').trim()}</style>`)
  .replace('<!--SCRIPT-->', () => `<script>${safe(native.trim())}</script>\n<script>${safe(app.trim())}</script>`);
for (const [file, text] of [['index.html', html], ['masaustu/sayfa.html', desk]]) {
  const old = (() => { try { return readFileSync(at(file), 'utf8'); } catch { return ''; } })();
  if (!process.argv.includes('--check')) { writeFileSync(at(file), text); console.log(`${file} ${(text.length / 1024).toFixed(0)} KB`); } else if (old !== text) { console.error(`${file} güncel değil: npm run build`); process.exitCode = 1; }
}
