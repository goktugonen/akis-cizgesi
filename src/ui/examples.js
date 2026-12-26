import projeler from '../../examples/kurgusal-kisi-proje.csv';
import okul from '../../examples/kurgusal-okul-temasi.csv';
import gruplar from '../../examples/kurgusal-okul-gruplari.csv';
import sekil1 from '../../examples/makale-sekil-1.json';
import agirlikli from '../../examples/makale-agirlikli.json';
import ikiParcali from '../../examples/makale-iki-parcali.json';
import yonlu from '../../examples/makale-yonlu.json';

import WTET from '../../examples/tablolar/WTET.csv';
import WTNT from '../../examples/tablolar/WTNT.csv';
import TT from '../../examples/tablolar/TT.csv';

export const EXAMPLES = [
  { name: ['Makaledeki ilk örnek', 'First example of the paper'], note: ['Latapy, Viard, Magnien 2018, Şekil 1', 'Latapy, Viard, Magnien 2018, Fig. 1'], json: sekil1 },
  { name: ['Kişiler ve projeler (kurgusal)', 'People and projects (fictional)'], note: ['Tarihli, iki parçalı liste', 'Dated, bipartite list'], csv: projeler, opts: { bipartite: true } },
  { name: ['Okulda temas (kurgusal)', 'School contacts (fictional)'], note: ['İki sınıf, 20 öğrenci, 480 dakika', 'Two classes, 20 pupils, 480 minutes'], csv: okul, nodes: gruplar },
  { name: ['İki parçalı örnek', 'Bipartite example'], note: ['Latapy, Magnien, Viard 2021, Şekil 4', 'Latapy, Magnien, Viard 2021, Fig. 4'], json: ikiParcali },
  { name: ['Yönlü örnek', 'Directed example'], note: ['Latapy, Magnien, Viard 2021, Şekil 5', 'Latapy, Magnien, Viard 2021, Fig. 5'], json: yonlu },
  { name: ['Ağırlıklı örnek', 'Weighted example'], note: ['Zamanla değişen bağlantı ağırlıkları', 'Link weights that change over time'], json: agirlikli },
  { name: ['Üç tablolu örnek (kurgusal)', 'Example with three tables (fictional)'], note: ['BWTET, WTNT ve TT: ağırlıklı bağlantılar, ağırlıklı düğümler, gözlem aralığı', 'BWTET, WTNT and TT: weighted links, weighted nodes, observation span'], tables: { WTET, WTNT, TT }, opts: { bipartite: true } },
];

export { default as sablonTr } from '../../sablonlar/sablon.xlsx';
export { default as sablonEn } from '../../sablonlar/template.xlsx';
