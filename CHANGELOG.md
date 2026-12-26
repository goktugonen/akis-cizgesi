# Değişiklik günlüğü

Sürümler [anlamsal sürümleme](https://semver.org/lang/tr/) kuralını izler.

## 0.2.0 (2026-12-26)

- Hesap çekirdeği Rust ile yeniden yazıldı ve WebAssembly olarak `index.html` içine kondu; uzun hesaplar işlemci çekirdeklerine bölünür. JavaScript çekirdeği kütüphane ve karşılaştırma için durur.
- Büyük veri kipi: dosya belleğe bütün olarak alınmadan okunur, ölçüler verinin tamamından hesaplanır, tam tablolar CSV olarak iner.
- Windows programı: aynı arayüz, yerel çekirdek, tarayıcı sekmesinin bellek sınırı olmadan.
- Uzun hesaplarda kalan süre gösterilir.
- Düzeltme: açık uçlu aralıkların sınırındaki yollar aradalıkta eksik sayılıyordu.
- Düzeltme: kapanmayan üçlülerde Barrat katsayısı yuvarlama yüzünden çok büyük çıkabiliyordu.
- Düzeltme: ağırlığı okunamadığı için atlanan düğüm satırı, düğümü hiç mevcut değilmiş gibi bırakıyordu.
- Düzeltme: içinde satır sonu bulunan hücreler, noktalı virgüllü dosyalarda ayracın yanlış tanınmasına yol açıyordu.
- Excel (`.xlsx`) dosyaları doğrudan açılır; Türkçe ve İngilizce şablon eklendi.
- Tablo sözlüğü: NT, ET, TT, WT ve ağırlıklı, zamanlı, yönlü, iki parçalı bütün birleşimleri. Birden çok tablo birlikte içe aktarılır, etkin akış aynı kodlarla dışa aktarılır.
- Zamansız tablolar durağan ağ olarak açılır; zaman tablosu gözlem aralıklarını ve adlı dönemleri verir.
- Düğüm ağırlıkları: ölçüler, düğüm eşiği, çizimde gösterim.
- İzdüşüm için 15 ağırlık seçeneği.
- En kısa ve en hızlı yol ağaçları, k-kabuk, küme komşuluğu, bir anın aradalığı.
- Ağırlıkların zamanla değişimi, eşik eğrisi, derece ve güç ilintisi, giriş ve çıkış derecesi ilintisi.
- Düzeltme: iki parçalı veride hiç bağlantısı olmayan düğümler sessizce alt düğüm sayılıyordu; tarafları artık gruplarından bulunur, bulunamazsa uyarı verilir.
- README iki dilde yöntemi, veri hazırlamayı ve ölçülerin formüllerini anlatır.
- Hata iletileri İngilizce arayüzde İngilizcedir.
- İki parçalı örnek, kişiler ve projelerden oluşan genel bir örnekle değişti.

## 0.1.0 (2026-12-26)

İlk sürüm.

- Latapy, Viard ve Magnien (2018) ile Latapy, Magnien ve Viard (2021) makalelerindeki kavramlar için hesap çekirdeği.
- CSV, TSV ve JSON içe aktarma; CSV, JSON ve SVG dışa aktarma.
- Türkçe ve İngilizce, açık ve koyu görünümlü, telefonda da çalışan tarayıcı arayüzü.
- İki parçalı akıştan ağırlıksız, ortak komşu sayısıyla ya da anlık Jaccard katsayısıyla ağırlıklı izdüşüm.
