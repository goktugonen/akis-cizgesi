// `--sina`: programı içeriden dener. Örnek, büyük tablo, bölünen hesap, durdurma; sonuç programa yazılır.
addEventListener('load', async () => {
  const errors = [], log = [], start = performance.now();
  addEventListener('error', (e) => errors.push(e.message));
  addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.message || e.reason)));
  const $ = (q, has) => [...document.querySelectorAll(q)].find((x) => !has || x.textContent.includes(has));
  const until = async (f, what) => { const t = performance.now(); for (;;) { const r = f(); if (r) return r; if (performance.now() - t > 60000) throw new Error(`beklenen gelmedi: ${what}`); await new Promise((r) => setTimeout(r, 30)); } };
  const press = async (q, has) => (await until(() => $(q, has), `${q} ${has || ''}`)).click();
  const quiet = () => until(() => !$('.wait') && !$('.scrim') && ![...document.querySelectorAll('.later')].some((x) => !x.classList.contains('in') && !x.querySelector('.ask,.error')), 'hesabın bitmesi');
  const number = (s) => Number(s.replace(/\./g, '').replace(',', '.')), en = $('button', 'Türkçe'); if (en) en.click();
  const lap = (n) => log.push(`${n}: ${((performance.now() - start) / 1000).toFixed(1)} sn`);
  try {
    const n = 300000, rows = ['source,target,start,end']; let total = 0;
    for (let i = 0; i < n; i++) { const b = (i * 7) % 9001, d = 1 + (i % 5); total += d; rows.push(`a${i % 997},b${Math.floor(i / 997)},${b},${b + d}`); }
    const box = new DataTransfer(); box.items.add(new File([`${rows.join('\n')}\n`], 'buyuk.csv', { type: 'text/csv' }));
    await press('.tab', 'Veri');
    const input = await until(() => $('input[type=file]'), 'dosya alanı'); input.files = box.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    const side = await until(() => $('.sheet .switch input'), 'aktarma ekranı'); if (side.checked) side.click();
    await press('.sheet button', 'Aktar'); await until(() => $('.stream canvas') && !$('.scrim'), 'büyük tablo'); lap(`${n} satır açıldı`);
    await press('.tab', 'Ölçüler'); await until(() => $('.tile', 'Bağlantı sayısı'), 'ölçüler'); await quiet();
    const m = number($('.tile', 'Bağlantı sayısı').textContent.match(/[\d.]+,\d+/)[0]), want = total / 9005;
    if (Math.abs(m - want) > 0.01) throw new Error(`m = ${m}, beklenen ${want}`);
    lap('ölçüler');
    for (const x of ['Yapı', 'Yollar', 'Kümeler', 'Dönüştür']) { await press('.tab', x); await quiet(); const e = $('.error:not([hidden])'); if (e) throw new Error(`${x}: ${e.textContent}`); lap(x); }
    // Durdurma: süren aradalık hesabı bırakılır, yeni bağlantı beklemeden çalışır.
    const link = () => { const w = globalThis.__NATIVE__.connect(), jobs = {}; let k = 0; w.onmessage = ({ data }) => { if (data.progress === undefined) jobs[data.id]?.(data); }; return { w, ask: (m) => new Promise((r) => { jobs[++k] = r; w.postMessage({ id: k, key: 'x', ...m }); }) }; };
    const spec = { T: [0, 1000], nodes: Array.from({ length: 120 }, (_, i) => ({ id: `d${i}` })), links: Array.from({ length: 6000 }, (_, i) => ({ u: `d${i % 120}`, v: `d${(i * 7 + 1 + Math.floor(i / 120)) % 120}`, times: [[(i * 13) % 990, ((i * 13) % 990) + 3]] })).filter((l) => l.u !== l.v) };
    const slow = link(); let ended = false; await slow.ask({ spec }); slow.ask({ op: 'betweenness' }).then(() => { ended = true; });
    await new Promise((r) => setTimeout(r, 300)); if (ended) throw new Error('durdurma denemesi için hesap çok kısa'); slow.w.terminate();
    const next = link(), t0 = performance.now(), small = await (await next.ask({ spec }), next.ask({ op: 'info' })); next.w.terminate();
    if (small.error || performance.now() - t0 > 5000) throw new Error(`durdurmadan sonra: ${small.error || 'yavaş'}`); lap('durdurma');
    if (errors.length) throw new Error(errors.join(' | '));
    await fetch('/sina', { method: 'POST', body: `tamam\n${log.join('\n')}\n${navigator.userAgent}` });
  } catch (e) { await fetch('/sina', { method: 'POST', body: `hata: ${e.message}\n${log.join('\n')}\n${errors.join('\n')}` }); }
});
