# Tablo sözlüğü

[English](table-glossary.md)

Akış verisi en çok dört soruya yanıt verir: kimler var, kimler bağlı, ne zaman, ne kadar güçlü. Bu projede her yanıtın bir tablosu ve kısa bir kodu vardır.

## Kodlar nasıl okunur

| Harf | Yer | Anlamı |
|---|---|---|
| `N` ya da `E` | Sondan ikinci | Düğüm (*node*) ya da bağlantı (*edge*) |
| `T` | En sonda | Tablo |
| `T` | `N` ya da `E` önünde | Zamanlı (*temporal*): başlangıç ve bitiş sütunları var |
| `W` | Zaman harfinin önünde | Ağırlıklı (*weighted*): ağırlık sütunu var |
| `D` ya da `U` | `W` harfinin önünde | Yönlü (*directed*) ya da yönsüz (*undirected*). `U` yazılmayabilir |
| `B` | En başta | İki parçalı (*bipartite*) |

`BDWTET` böylece **B**ipartite **D**irected **W**eighted **T**emporal **E**dge **T**able, yani iki parçalı, yönlü, ağırlıklı ve zamanlı bağlantı tablosudur.

## Temel tablolar

| Kod | Uzun adı | Sütunlar | Ne anlatır | Örnek |
|---|---|---|---|---|
| **NT** | NodeTable | `id` | Düğümler. Hepsi gözlemin tamamında mevcuttur | [NT.csv](../examples/tablolar/NT.csv) |
| **ET** | EdgeTable | `kaynak`, `hedef` | Bağlantılar. Zaman yoktur, ağ durağandır | [ET.csv](../examples/tablolar/ET.csv) |
| **TT** | TimeTable | `baslangic`, `bitis`, isterseniz `id` | Gözlem aralığı ya da adlı dönemler | [TT.csv](../examples/tablolar/TT.csv) |
| **WT** | WeightTable | `kaynak`, `hedef` ya da `id`; `agirlik`; isterseniz `baslangic`, `bitis` | Ayrı tutulan ağırlıklar | [WT.csv](../examples/tablolar/WT.csv) |

## Düğüm tabloları

| Kod | Uzun adı | Sütunlar | Örnek |
|---|---|---|---|
| **NT** | NodeTable | `id` | [NT.csv](../examples/tablolar/NT.csv) |
| **WNT** | WeightedNodeTable | `id`, `agirlik` | [WNT.csv](../examples/tablolar/WNT.csv) |
| **TNT** | TemporalNodeTable | `id`, `baslangic`, `bitis` | [TNT.csv](../examples/tablolar/TNT.csv) |
| **WTNT** | WeightedTemporalNodeTable | `id`, `baslangic`, `bitis`, `agirlik` | [WTNT.csv](../examples/tablolar/WTNT.csv) |

Dördüne de `taraf` (`ust` ya da `alt`), `grup` ve `etiket` sütunları eklenebilir.

## Bağlantı tabloları

Sütunlar yalnız zamana ve ağırlığa göre değişir. Yön ve taraf, aynı sütunların nasıl okunacağını belirler.

| Sütunlar | Yönsüz | Yönlü | İki parçalı | İki parçalı ve yönlü |
|---|---|---|---|---|
| `kaynak`, `hedef` | **ET** | **DET** | **BET** | **BDET** |
| … ve `agirlik` | **WET** | **DWET** | **BWET** | **BDWET** |
| … ve `baslangic`, `bitis` | **TET** | **DTET** | **BTET** | **BDTET** |
| … ve üçü birden | **WTET** | **DWTET** | **BWTET** | **BDWTET** |

- **Yönsüz:** iki sütunun sırası önemsizdir.
- **Yönlü:** bağ `kaynak` düğümünden `hedef` düğümüne gider.
- **İki parçalı:** `kaynak` üst, `hedef` alt düğümdür. Bir düğüm iki tarafta birden olamaz. İki parçalı ve yönlü veride bağ her iki tarafa da gidebilir; taraflar bağlantılardan bulunur ya da düğüm tablosundaki `taraf` sütunundan alınır. Hiç bağlantısı olmayan düğümler için `taraf` yazın; yoksa araç aynı `grup` içindeki düğümlere bakar.

Örnekler: [ET](../examples/tablolar/ET.csv), [WET](../examples/tablolar/WET.csv), [TET](../examples/tablolar/TET.csv), [WTET](../examples/tablolar/WTET.csv).

## Tabloları birleştirmek

Bir akış için **yalnız bir bağlantı tablosu zorunludur**. Ona dört düğüm tablosundan biri, bir zaman tablosu ve ağırlık tabloları eklenebilir. On altı bağlantı türünün hepsi, düğüm tablosuz ya da dört düğüm tablosundan biriyle çalışır.

| Elinizdeki veri | Kullanılacak tablolar |
|---|---|
| Kim kiminle bağlı, zaman yok | `ET` |
| Kim kiminle ne zaman görüştü | `TET` |
| Kim hangi projede, ne zaman, kaç saat çalıştı | `BWTET` |
| Ayrıca kişiler farklı zamanlarda katılıp ayrılıyor | `BWTET` + `TNT` |
| Ayrıca kişilerin kıdemi yıllar içinde değişiyor | `BWTET` + `WTNT` |
| Gönderen, alıcı ve ileti zamanı | `DTET` |
| Gözlem süresi verideki tarihlerden uzun | Yukarıdakilerden biri + `TT` |

### Kurallar

1. **Zamansız tablo.** Zaman sütunu olmayan bağlantılar ve düğümler gözlemin tamamında var sayılır. Hiçbir tabloda zaman yoksa sonuçlar bilinen ağ ölçülerine eşit çıkar.
2. **Kesinti.** Bitip yeniden başlayan bir bağ, katılıp ayrılıp dönen bir düğüm ya da değişen bir ağırlık için birden çok satır yazılır.
3. **Kırpma.** Bağlantılar, iki ucunun da mevcut olduğu zamana kırpılır.
4. **TT, `id` olmadan** gözlem aralığını verir. Birden çok satır, arası gözlenmemiş ayrı aralıklar demektir.
5. **TT, `id` ile** dönemleri adlandırır. Öteki tabloların tek zaman sütununa tarih yerine dönemin adı yazılabilir: `Ada,Proje 1,2. dönem`.
6. **WT önceliklidir.** Bir bağlantının ya da düğümün ağırlığı hem kendi tablosunda hem WT'de varsa, WT'nin kapsadığı zamanlarda WT kullanılır. Zamanı boş satır, o bağın bütün süresine uygulanır.

## Araçta

- Dosya ya da Excel sayfası adını kodla bitirirseniz (`satislar-BWTET.csv`) tür kendiliğinden seçilir. Uzun ad da (`WeightedTemporalEdgeTable`) tanınır. Ad bir şey söylemiyorsa araç sütunlara bakar; içe aktarma ekranında tür ve sütunlar elle değiştirilebilir.
- Birden çok tabloyu birlikte bırakın ya da tek bir Excel dosyasında ayrı sayfalara koyun.
- **Veri** ekranı etkin akışın kodlarını gösterir (`BWTET + WTNT + TT`) ve tabloları aynı adlarla indirir.
- **Veri › Tablo sözlüğü** bu sayfanın kısa halidir ve örnek dosyaları indirir.
