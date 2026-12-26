// examples/ altındaki örnek verileri üretir. Ülke, örgüt ve okul verileri kurgusaldır.
import { writeFileSync } from 'node:fs';
let s = 20181003; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(r() * (b - a + 1));
const out = (f, x) => writeFileSync(new URL(`../examples/${f}`, import.meta.url), typeof x === 'string' ? x : JSON.stringify(x, null, 1) + '\n');
const N1 = [{ id: 'a' }, { id: 'b', times: [[0, 4], [5, 10]] }, { id: 'c', times: [[4, 9]] }, { id: 'd', times: [[1, 3]] }];
out('makale-sekil-1.json', { name: 'Şekil 1, akış çizgesi', source: 'Latapy, Viard, Magnien 2018, Fig. 1 (sol)', T: [0, 10], nodes: N1, links: [{ u: 'a', v: 'b', times: [[1, 3], [7, 8]] }, { u: 'a', v: 'c', times: [[4.5, 7.5]] }, { u: 'b', v: 'c', times: [[6, 9]] }, { u: 'b', v: 'd', times: [[2, 3]] }] });
out('makale-agirlikli.json', { name: 'Ağırlıklı akış', source: 'Fig. 1 üzerine kurgusal ağırlıklar', T: [0, 10], weighted: true, nodes: N1, links: [{ u: 'a', v: 'b', times: [[1, 3, 1, 3], [7, 8, 2]] }, { u: 'a', v: 'c', times: [[4.5, 6, 2], [6, 7.5, 2, 0.5]] }, { u: 'b', v: 'c', times: [[6, 9, 1.5]] }, { u: 'b', v: 'd', times: [[2, 3, 1]] }] });
out('makale-iki-parcali.json', { name: 'İki parçalı akış', source: 'Latapy, Magnien, Viard 2021, Fig. 4', T: [0, 10], bipartite: true, nodes: [...'uv'].map((id) => ({ id, side: 'top' })).concat([...'abc'].map((id) => ({ id, side: 'bottom' }))), links: [{ u: 'u', v: 'a', times: [[0, 2], [3, 9]] }, { u: 'u', v: 'b', times: [[4, 5], [8, 10]] }, { u: 'u', v: 'c', times: [[1, 5]] }, { u: 'v', v: 'b', times: [[2, 7]] }, { u: 'v', v: 'c', times: [[0, 8]] }] });
out('makale-yonlu.json', { name: 'Yönlü akış', source: 'Latapy, Magnien, Viard 2021, Fig. 5', T: [0, 10], directed: true, nodes: N1, links: [{ u: 'a', v: 'b', times: [[1, 3]] }, { u: 'b', v: 'a', times: [[2.5, 3.5]] }, { u: 'c', v: 'a', times: [[4.5, 7.5]] }, { u: 'b', v: 'c', times: [[6, 9]] }, { u: 'd', v: 'b', times: [[2, 3]] }] });
const day = (y) => new Date(Date.UTC(y, ri(0, 11), ri(1, 28))).toISOString().slice(0, 10);
let csv = 'ulke,orgut,ilk_tarih,son_tarih\n';
const C = ['Aldoria', 'Berenya', 'Cassar', 'Dravia', 'Elmark', 'Fenland', 'Galvia', 'Hestia', 'Istran', 'Jorvik'];
for (let o = 1; o <= 14; o++) { const y0 = ri(1996, 2014), pop = 0.25 + 0.6 * r(); for (const c of C) if (r() < pop) { const b = Math.min(2020, y0 + ri(0, 6)); csv += `${c},Örgüt ${String(o).padStart(2, '0')},${day(b)},${r() < 0.3 ? day(Math.min(2024, b + ri(2, 9))) : ''}\n`; } }
out('kurgusal-ulke-orgut.csv', csv);
let k = 'source,target,start,end\n';
const names = ['Ada', 'Baran', 'Cem', 'Deniz', 'Ece', 'Fırat', 'Gül', 'Hakan', 'Irmak', 'Kaan', 'Lale', 'Mert', 'Nil', 'Onur', 'Pelin', 'Rüya', 'Selin', 'Tuna', 'Umut', 'Zeynep'];
const rows = [];
for (let i = 0; i < 170; i++) { const g = r() < 0.8, a = ri(0, 19), t = ri(0, 460); let b = g ? (a < 10 ? ri(0, 9) : ri(10, 19)) : ri(0, 19); if (a === b) continue; rows.push([t, `${names[Math.min(a, b)]},${names[Math.max(a, b)]},${t},${Math.min(480, t + ri(3, 35))}`]); }
out('kurgusal-okul-temasi.csv', k + rows.sort((x, y) => x[0] - y[0]).map((x) => x[1]).join('\n') + '\n');
out('kurgusal-okul-gruplari.csv', 'id,group\n' + names.map((n, i) => `${n},${i < 10 ? '5-A' : '5-B'}`).join('\n') + '\n');
