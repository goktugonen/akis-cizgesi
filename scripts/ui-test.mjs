// Derlenmiş index.html'i gerçek tarayıcıda baştan sona dener.
// CHROMIUM=/yol/chrome npm run test:ui   (SHOTS=klasör verilirse ekran görüntüsü alır; bölüm adı verilirse yalnız o koşar)
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const file = new URL('../index.html', import.meta.url).href, shots = process.env.SHOTS;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, channel: process.env.CHROMIUM ? undefined : 'chrome' });
const errors = [];
const open = async (o = {}) => { const c = await browser.newContext({ locale: 'tr-TR', reducedMotion: 'reduce', viewport: { width: 1280, height: 860 }, ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(e.stack)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text())); await p.goto(file); return p; };
const snap = async (p, n) => { if (shots) { await p.waitForTimeout(120); await p.screenshot({ path: `${shots}/${n}.png` }); } };
const tab = (p, t) => p.click(`.tab:has-text("${t}")`), seg = (p, t) => p.click(`.segmented button:has-text("${t}")`);
const idle = (p) => p.waitForFunction(() => !document.querySelector('.wait') && ![...document.querySelectorAll('.later')].some((x) => !x.children.length));
const noError = async (p, w) => { await idle(p); assert.equal(await p.locator('.error:visible, .toast.error').count(), 0, `${w}: ${await p.locator('.error:visible, .toast.error').allTextContents()}`); };
const fits = async (p, w) => assert.ok(await p.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth + 1; }), `${w}: yatay taşma`);
const example = async (p, t) => { await tab(p, 'Veri'); await p.click(`.row:has-text("${t}")`); await p.waitForSelector('.stream canvas'); };

async function tour(p, tag) {
  const seen = async (n) => { await noError(p, n); await fits(p, n); await snap(p, `${tag}-${n}`); };
  await seen('akis');
  await tab(p, 'Ölçüler');
  for (const s of await p.locator('.segmented button').allTextContents()) { await seg(p, s); await seen(`olcu-${s}`); }
  await tab(p, 'Yapı');
  for (const s of ['Klikler', 'Bileşenler', 'Çekirdekler']) { await seg(p, s); await seen(`yapi-${s}`); }
  await tab(p, 'Yollar');
  for (const s of ['Yol bul', 'Erişim', 'Çiftler', 'Merkezilik']) { await seg(p, s); if (s === 'Çiftler') await p.click('.ask button'); await seen(`yol-${s}`); }
  await tab(p, 'Kümeler'); await seen('kume');
  await tab(p, 'Dönüştür'); await seen('donustur');
}

// Bölümler birbirinden bağımsızdır ve aynı anda koşar.
const parts = {
 async makale() {
  const p = await open();
  await snap(p, 'acilis');
  await example(p, 'Makaledeki ilk'); await tour(p, 'sekil1');
  await tab(p, 'Ölçüler'); await seg(p, 'Akış'); await idle(p);
  assert.match(await p.locator('.tile:has-text("Düğüm sayısı")').innerText(), /2,6/);
  await p.click('.tile:has-text("Düğüm sayısı")'); await p.waitForSelector('.sheet'); await p.keyboard.press('Escape'); await p.waitForSelector('.scrim', { state: 'detached' });
  await tab(p, 'Yollar'); await seg(p, 'Merkezilik'); await p.locator('.ask button').nth(1).click(); await noError(p, 'aradalık'); await p.waitForSelector('th:has-text("B(v)/|T|²")');

  // Küme oluşturma
  await tab(p, 'Kümeler');
  for (const [n, t] of [['A', 'a: 1..4, 5..8\nb: 5..9'], ['B', 'c: 4..9']]) { await p.click('button:has-text("Küme ekle")'); await p.fill('.sheet input >> nth=0', n); await p.fill('.sheet textarea', t); await p.click('.sheet button:has-text("Kaydet")'); await p.waitForSelector('.scrim', { state: 'detached' }); }
  await noError(p, 'kümeler'); await snap(p, 'kumeler-dolu');
  await p.click('button:has-text("Bölüm akışını aç")'); await p.waitForSelector('.stream canvas'); await noError(p, 'bölüm');

 },
 async ikiParcali() {
  const p = await open();
  await tab(p, 'Veri');
  await p.setInputFiles('input[type=file]', { name: 'liste.csv', mimeType: 'text/csv', buffer: readFileSync(new URL('../examples/kurgusal-kisi-proje.csv', import.meta.url)) });
  await p.waitForSelector('.sheet'); assert.ok(await p.locator('.sheet .switch input >> nth=0').isChecked(), 'iki parçalı tanınmadı'); await snap(p, 'ice-aktar');
  await p.click('.sheet button:has-text("Aktar")'); await p.waitForSelector('.stream canvas'); await noError(p, 'aktarma'); await tour(p, 'kisi');
  await p.click('.row:has-text("Üst izdüşüm")'); assert.equal(await p.locator('.sheet input[type=radio]').count(), 10, 'ağırlıksız izdüşüm seçenekleri'); await snap(p, 'izdusum-secenek'); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.layers select'); await p.waitForSelector('.scrim', { state: 'detached' }); await p.waitForSelector('.stream canvas'); await noError(p, 'izdüşüm'); await tour(p, 'izdusum');
  await p.click('.row:has-text("Alt akış")'); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.scrim', { state: 'detached' }); await noError(p, 'alt akış');
  await tab(p, 'Dönüştür'); await p.click('.row:has-text("Ağırlık eşiği")'); await p.fill('.sheet input', '3'); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.scrim', { state: 'detached' }); await noError(p, 'eşik');

 },
 async digerleri() {
  const p = await open();
  for (const x of ['Okulda temas', 'Yönlü örnek', 'Ağırlıklı örnek', 'İki parçalı örnek', 'Üç tablolu']) { await example(p, x); await tour(p, x.split(' ')[0]); }
  await example(p, 'İki parçalı örnek'); await tab(p, 'Dönüştür'); await p.click('.row:has-text("Çizgi akışı")'); await p.waitForSelector('.layers select'); await noError(p, 'çizgi');
  await tab(p, 'Dönüştür'); await p.click('.row:has-text("Δ çözümlemesi")'); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.scrim', { state: 'detached' }); await noError(p, 'delta');

  // Excel şablonu: indir, geri yükle; sayfalar adlarından tanınmalı
  await tab(p, 'Veri'); const [down] = await Promise.all([p.waitForEvent('download'), p.click('.row:has-text("Excel şablonunu indir")')]);
  await p.setInputFiles('input[type=file]', { name: 'sablon.xlsx', mimeType: 'application/octet-stream', buffer: readFileSync(await down.path()) });
  await p.waitForSelector('.sheet .group:has-text("Düğümler") [data-code]:has-text("TNT")'); await snap(p, 'excel'); await p.click('.sheet button:has-text("Aktar")'); await p.waitForSelector('.scrim', { state: 'detached' }); await p.waitForSelector('.stream canvas'); await noError(p, 'excel');

  // Bozuk dosya anlaşılır hata vermeli
  await tab(p, 'Veri'); await p.setInputFiles('input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await p.waitForSelector('.toast.error:has-text("links")');

  // Oynatma ve İngilizce, koyu görünüm
  await example(p, 'Okulda temas'); await p.click('button[title="Oynat"]'); await p.waitForTimeout(500); const a = await p.inputValue('input[type=range]'); await p.waitForTimeout(400); assert.notEqual(a, await p.inputValue('input[type=range]')); await p.click('button[title="Duraklat"]');
  await p.click('button[title*="koyu"]'); await snap(p, 'koyu'); await p.click('button:has-text("English")'); await p.waitForSelector('h1:has-text("Stream")'); await snap(p, 'ingilizce');
  await tab(p, 'Data'); await p.setInputFiles('input[type=file]', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('source,target,start,end\na,b,5,2\n') }); await p.click('.sheet button:has-text("Import")'); await p.waitForSelector('.sheet .error:has-text("end is before start")');

 },
 async tablolar() {
  const p = await open(), up = (names) => p.setInputFiles('input[type=file]', names.map((n) => ({ name: `${n}.csv`, mimeType: 'text/csv', buffer: readFileSync(new URL(`../examples/tablolar/${n}.csv`, import.meta.url)) })));
  const load = async (names, bipartite, directed) => {
    await tab(p, 'Veri'); await up(names); await p.waitForSelector('.sheet .kind-line');
    for (const [i, v] of [bipartite, directed].entries()) { const x = p.locator('.sheet .switch input').nth(i); if (await x.isChecked() !== v) await p.locator('.sheet .switch').nth(i).click(); }
    if (names.length > 2) await snap(p, 'coklu-tablo');
    await p.click('.sheet button:has-text("Aktar")'); await p.waitForSelector('.scrim', { state: 'detached' }); await p.waitForSelector('.stream canvas'); await noError(p, names.join('+'));
    await tab(p, 'Veri'); return p.locator('.row:has-text("Tablo türleri")').innerText();
  };
  // Bağlantı tablosunun bütün türleri: zaman, ağırlık, yön, taraf
  for (const t of ['ET', 'WET', 'TET', 'WTET']) for (const b of [false, true]) for (const d of [false, true]) assert.ok((await load([t], b, d)).includes(`${b ? 'B' : ''}${d ? 'D' : ''}${t} +`), `${t} ${b} ${d}`);
  assert.match(await load(['WTET', 'WTNT', 'TT'], true, false), /BWTET \+ WTNT \+ TT/);
  await p.click('.row:has-text("Tablo sözlüğü")'); await p.waitForSelector('.sheet:has-text("BDWTET")'); await snap(p, 'sozluk'); await p.keyboard.press('Escape'); await p.waitForSelector('.scrim', { state: 'detached' });
  await tab(p, 'Akış'); await tour(p, 'dugum');
  const side = async (k) => { await tab(p, 'Dönüştür'); await p.click('.row:has-text("Üst izdüşüm")'); await p.check(`.sheet input[value="${k}"]`); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.scrim', { state: 'detached' }); await p.waitForSelector('.stream canvas'); await noError(p, `izdüşüm ${k}`); };
  await tab(p, 'Dönüştür'); await p.click('.row:has-text("Üst izdüşüm")'); const all = await p.locator('.sheet input[type=radio]').evaluateAll((x) => x.map((i) => i.value)); assert.equal(all.length, 15); await p.keyboard.press('Escape'); await p.waitForSelector('.scrim', { state: 'detached' });
  for (const k of all) { await side(k); await p.locator('.layers select').selectOption('0'); }
  await tab(p, 'Yollar'); await seg(p, 'Erişim'); for (const k of ['En kısa', 'En hızlı', 'Öncü']) { await p.click(`.later .segmented button:has-text("${k}")`); await noError(p, `ağaç ${k}`); }
  await p.click('button:has-text("akış olarak aç")'); await p.waitForSelector('.stream canvas'); await noError(p, 'ağaç akışı'); await p.locator('.layers select').selectOption('0');
  await tab(p, 'Yollar'); await seg(p, 'Merkezilik'); await p.click('.card:has-text("Bir anın aradalığı") .ask button'); await noError(p, 'anın aradalığı');
  await tab(p, 'Dönüştür'); await p.click('.row:has-text("Ağırlık eşiği")'); await p.fill('.sheet input >> nth=1', '2'); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.scrim', { state: 'detached' }); await noError(p, 'düğüm eşiği');
 },
 async buyuk() {
  // 80.000 satır: çekirdeğe akıtılır, listeler kırpılır, ölçüler bütün veriden gelir.
  const p = await open(), n = 80000; let total = 0, csv = 'source,target,start,end\n';
  for (let i = 0; i < n; i++) { const u = i % 997, b = (i * 7) % 9001, d = 1 + (i % 5); total += d; csv += `a${u},b${Math.floor(i / 997)},${b},${b + d}\n`; }
  await p.setInputFiles('input[type=file]', { name: 'buyuk.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await p.waitForSelector('.sheet .kind-line'); if (await p.locator('.sheet .switch input >> nth=0').isChecked()) await p.locator('.sheet .switch >> nth=0').click();
  await p.click('.sheet button:has-text("Aktar")'); await p.waitForSelector('.scrim', { state: 'detached' }); await p.waitForSelector('.stream canvas'); await p.waitForSelector(':text("Büyük veri kipi")'); await noError(p, 'büyük veri');
  const ready = () => p.waitForFunction(() => !document.querySelector('.wait') && !document.querySelectorAll('.later:not(.in):not(:has(.ask)):not(:has(.error))').length);
  await tab(p, 'Ölçüler'); await ready(); const T = 9005, m = (await p.locator('.tile:has-text("Bağlantı sayısı")').innerText()).match(/[\d.]+,\d+/)[0];
  assert.ok(Math.abs(Number(m.replace(/\./g, '').replace(',', '.')) - total / T) < 0.01, `m = ${m}, beklenen ${total / T}`);
  for (const x of ['Yapı', 'Yollar', 'Kümeler', 'Dönüştür']) { await tab(p, x); await ready(); await noError(p, `büyük veri ${x}`); }
  await p.click('.row:has-text("Alt akış")'); await p.click('.sheet button:has-text("Uygula")'); await p.waitForSelector('.scrim', { state: 'detached' }); await noError(p, 'büyük alt akış');
 },
 async telefon() {
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await snap(m, 'tel-acilis'); await example(m, 'Kişiler'); await tour(m, 'tel');
 },
};
try {
  await Promise.all((process.argv.length > 2 ? process.argv.slice(2) : Object.keys(parts)).map((k) => parts[k]()));
  assert.deepEqual(errors, []);
  console.log('Arayüz denemesi geçti.');
} catch (e) { console.error(e.message, errors); process.exitCode = 1; } finally { await browser.close(); }
