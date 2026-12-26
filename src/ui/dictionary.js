// Tablo sözlüğü: tek kaynak. Arayüz bunu gösterir; aynı liste docs/tablo-sozlugu.md içinde de vardır.
import NT from '../../examples/tablolar/NT.csv';
import ET from '../../examples/tablolar/ET.csv';
import TT from '../../examples/tablolar/TT.csv';
import WT from '../../examples/tablolar/WT.csv';
import TNT from '../../examples/tablolar/TNT.csv';
import TET from '../../examples/tablolar/TET.csv';
import WNT from '../../examples/tablolar/WNT.csv';
import WET from '../../examples/tablolar/WET.csv';
import WTNT from '../../examples/tablolar/WTNT.csv';
import WTET from '../../examples/tablolar/WTET.csv';

/** code, sütunlar, [TR, EN] açıklama, örnek */
export const TABLES = [
  { code: 'NT', cols: ['id', '+taraf/side', '+grup/group', '+etiket/label'], note: ['Düğümler. Hepsi gözlemin tamamında mevcut.', 'Nodes, all present for the whole observation.'], csv: NT },
  { code: 'WNT', cols: ['id', 'agirlik/weight'], note: ['Düğümler ve değişmeyen ağırlıkları.', 'Nodes with constant weights.'], csv: WNT },
  { code: 'TNT', cols: ['id', 'baslangic/start', 'bitis/end'], note: ['Düğümler ve mevcut oldukları aralıklar.', 'Nodes and the intervals in which they are present.'], csv: TNT },
  { code: 'WTNT', cols: ['id', 'baslangic/start', 'bitis/end', 'agirlik/weight'], note: ['Düğümler, mevcut oldukları aralıklar ve o aralıktaki ağırlıkları.', 'Nodes, their presence intervals and their weight in each.'], csv: WTNT },
  { code: 'ET', cols: ['kaynak/source', 'hedef/target'], note: ['Bağlantılar. Zaman yok: bilinen durağan ağ.', 'Links without time: an ordinary static network.'], csv: ET },
  { code: 'WET', cols: ['kaynak/source', 'hedef/target', 'agirlik/weight'], note: ['Ağırlıklı durağan ağ.', 'A weighted static network.'], csv: WET },
  { code: 'TET', cols: ['kaynak/source', 'hedef/target', 'baslangic/start', 'bitis/end'], note: ['Bağlantılar ve sürdükleri aralıklar.', 'Links and the intervals in which they exist.'], csv: TET },
  { code: 'WTET', cols: ['kaynak/source', 'hedef/target', 'baslangic/start', 'bitis/end', 'agirlik/weight'], note: ['Bağlantılar, aralıkları ve o aralıktaki ağırlıkları.', 'Links, their intervals and their weight in each.'], csv: WTET },
  { code: 'TT', cols: ['+id', 'baslangic/start', 'bitis/end'], note: ['Gözlem aralığı T ya da adlı dönemler.', 'The observation span T, or named periods.'], csv: TT },
  { code: 'WT', cols: ['kaynak, hedef ya da id/source, target or id', '+baslangic/start', '+bitis/end', 'agirlik/weight'], note: ['Ayrı tutulan ağırlıklar; bağlantı ya da düğüm için.', 'Weights kept apart, for links or for nodes.'], csv: WT },
];
