// README'lerdeki ekran görüntülerini iki dilde yeniden üretir.
// CHROMIUM=/yol/chrome node scripts/readme-shots.mjs
import { chromium } from 'playwright-core';
const file = new URL('../index.html', import.meta.url).href, out = new URL('../docs/gorseller/', import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, channel: process.env.CHROMIUM ? undefined : 'chrome' });
const T = {
  tr: { locale: 'tr-TR', data: 'Veri', school: 'Okulda temas', country: 'Ülkeler ve örgütler', measures: 'Ölçüler', time: 'Zaman', paths: 'Yollar', transform: 'Dönüştür', project: 'Üst izdüşüm', apply: 'Uygula' },
  en: { locale: 'en-GB', data: 'Data', school: 'School contacts', country: 'Countries and organisations', measures: 'Measures', time: 'Time', paths: 'Paths', transform: 'Transform', project: 'Top projection', apply: 'Apply' },
};
const open = async (t, o = {}) => {
  const p = await (await browser.newContext({ locale: t.locale, reducedMotion: 'reduce', deviceScaleFactor: 1.5, viewport: { width: 1200, height: 740 }, ...o })).newPage();
  p.setDefaultTimeout(8000); await p.goto(file); await p.addStyleTag({ content: '.toast{display:none!important}' }); return p;
};
const tab = (p, t) => p.click(`.tab:has-text("${t}")`);
const load = async (p, t, name) => { await tab(p, t.data); await p.click(`.row:has-text("${name}")`); await p.waitForSelector('.stream canvas'); };
const shot = async (p, n) => { await p.waitForFunction(() => !document.querySelector('.wait')); await p.waitForTimeout(300); await p.screenshot({ path: `${out}${n}.png` }); };

try {
  await Promise.all(Object.entries(T).flatMap(([l, t]) => [
    ...['light', 'dark'].map(async (colorScheme) => { const p = await open(t, { colorScheme }); await load(p, t, t.school); await shot(p, `${l}-akis-${colorScheme === 'dark' ? 'koyu' : 'acik'}`); }),
    (async () => {
      const p = await open(t); await load(p, t, t.country);
      await tab(p, t.paths); await shot(p, `${l}-yollar`);
      await tab(p, t.transform); await p.click(`.row:has-text("${t.project}")`); await p.click(`.sheet button:has-text("${t.apply}")`); await p.waitForSelector('.layers select'); await p.waitForSelector('.scrim', { state: 'detached' });
      await tab(p, t.measures); await p.click(`.segmented button:has-text("${t.time}")`); await shot(p, `${l}-zaman`);
    })(),
    (async () => { const p = await open(t, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1.5 }); await load(p, t, t.school); await shot(p, `${l}-telefon`); })(),
  ]));
} finally { await browser.close(); }
