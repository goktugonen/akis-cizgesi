// Çekirdekten gelen Türkçe iletilerin İngilizcesi. Eşleşmeyen ileti olduğu gibi gösterilir.
import { getLang } from './dom.js';
const EN = [
  [/Zaman okunamadı: ("[^"]*")/g, 'Cannot read time: $1'], [/düğüm tablosu: /g, 'node table: '], [/zaman tablosu: /g, 'time table: '], [/ağırlık tablosu: /g, 'weight table: '],
  [/Ağırlık tablosundaki (\d+) kayıt hiçbir bağlantı ya da düğümle eşleşmedi\./g, '$1 entries of the weight table match no link or node.'], [/Bağlantı tablosu yok/g, 'There is no link table'], [/Birden çok zaman tablosu var; yalnız biri kullanılabilir/g, 'There are several time tables; only one can be used'],
  [/(\d+) düğümün bağlantısı da tarafı da yok; alt düğüm sayıldı\. İlki: (.*?)\. Düğüm tablosuna "taraf" sütunu ekleyin\./g, '$1 nodes have neither a link nor a side and were taken as bottom nodes. First: $2. Add a "side" column to the node table.'],
  [/Zaman tablosunda okunabilen satır yok/g, 'The time table has no readable rows'], [/Düğüm adı sütunu seçilmedi/g, 'Choose the node name column'], [/Ağırlık tablosunda ağırlık sütunu seçilmedi/g, 'Choose the weight column of the weight table'],
  [/Bu izdüşüm ağırlığı, zamanla doğrusal değişen bağlantı ağırlıklarında kullanılamaz; ortalamayı seçin/g, 'This projection weight cannot be used with link weights that change linearly over time; choose the mean'], [/düğüm adı boş/g, 'node name is empty'], [/zaman boş/g, 'time is empty'],
  [/bitiş başlangıçtan önce/g, 'end is before start'], [/ağırlık sayı değil/g, 'weight is not a number'],
  [/Dosya boş/g, 'The file is empty'], [/Excel dosyası okunamadı/g, 'Cannot read the Excel file'],
  [/"Birinci düğüm" sütunu seçilmedi/g, 'Choose the "First node" column'], [/"İkinci düğüm" sütunu seçilmedi/g, 'Choose the "Second node" column'],
  [/Okunabilen satır yok(?:\. Satır (\d+): )?/g, (m, n) => (n ? `No readable rows. Row ${n}: ` : 'No readable rows')],
  [/(\d+) satır atlandı\. İlki: satır (\d+), /g, '$1 rows skipped. First: row $2, '], [/(\d+) satır seçilen zaman aralığının dışında kaldı\./g, '$1 rows fall outside the chosen time span.'],
  [/(\d+) satırda düğüm kendisine bağlı; yönsüz akışta atlandı\./g, '$1 rows link a node to itself; skipped in an undirected stream.'],
  [/Zaman sütununda tarih ile düz sayı karışık; düz sayılar gün sayısı olarak okundu\./g, 'The time column mixes dates and plain numbers; plain numbers were read as days.'],
  [/("[^"]*") iki sütunda da geçiyor; bu veri iki parçalı değil/g, '$1 appears in both columns; this data is not bipartite'],
  [/İki akışın zaman türü ve yönlülüğü aynı olmalı/g, 'Both streams must have the same time type and direction'], [/Δ sıfır ya da büyük olmalı/g, 'Δ must be zero or greater'],
  [/Δ çözümlemesi T tek aralık olduğunda tanımlıdır/g, 'Δ-analysis needs T to be a single interval'], [/Δ, akışın süresinden küçük olmalı/g, 'Δ must be shorter than the stream'],
  [/("[^"]*") düğümü T dışında zaman içeriyor/g, 'Node $1 has times outside T'], [/("[^"]*") düğümü (\S+) anında mevcut değil/g, 'Node $1 is not present at time $2'],
  [/("[^"]*") düğümü kendisine bağlı; döngü yalnız yönlü akışta olabilir/g, 'Node $1 is linked to itself; loops are only allowed in directed streams'],
  [/("[^"]*")–("[^"]*") bağlantısı uçlarından biri yokken var/g, 'Link $1–$2 exists while one of its ends is absent'], [/İki parçalı akışta ("[^"]*") ile ("[^"]*") aynı tarafta/g, '$1 and $2 are on the same side of a bipartite stream'],
  [/Aralığın sonu başından önce: /g, 'Interval ends before it starts: '], [/Ayrık zamanda tam sayı gerekir: /g, 'Discrete time needs integers: '], [/Geçersiz aralık: /g, 'Invalid interval: '], [/Bilinmeyen düğüm: /g, 'Unknown node: '],
  [/Bellek yetmedi: .*kullanın ya da zaman aralığını daraltın\./g, 'Out of memory: a browser tab can use at most 4 GB. Use the desktop program for larger data, or narrow the time span.'], [/Erişilebilirlik akışı (\d+) düğüm çifti aralığı içeriyor; bu boyutta kurulamaz \(sınır (\d+)\)/g, 'The reachability stream has $1 pair intervals; it cannot be built at this size (limit $2)'], [/Çekirdek hatası: /g, 'Core error: '],
  [/Ayrık zamanda geçiş süreleri tam sayı olmalı/g, 'In discrete time, transition times must be integers'], [/Bu tablo türü büyük veri kipinde okunamıyor/g, 'This table type cannot be read in big data mode'],
];
export const message = (s) => (getLang() === 'tr' ? s : EN.reduce((x, [re, to]) => x.replace(re, to), String(s)));
