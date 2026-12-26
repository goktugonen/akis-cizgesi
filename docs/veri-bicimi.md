# Veri biçimi

Veri tarayıcıda okunur ve bilgisayardan çıkmaz.

## Bağlantı tablosu (zorunlu)

CSV ya da TSV. Her satır iki düğümün bir zaman aralığında bağlı olduğunu söyler. Aynı ikili birden çok satırda geçebilir.

```csv
ulke,orgut,ilk_tarih,son_tarih
Aldoria,Örgüt 01,2017-03-28,
Dravia,Örgüt 01,2017-05-04,2021-06-30
```

| Rol | Tanınan sütun adlarından bazıları | Not |
|---|---|---|
| Birinci düğüm | `kaynak`, `source`, `u`, `ulke`, `country` | İki parçalı veride üst düğüm (⊤) |
| İkinci düğüm | `hedef`, `target`, `v`, `orgut` | İki parçalı veride alt düğüm (⊥) |
| Başlangıç | `baslangic`, `start`, `ilk_tarih` | Boşsa gözlemin başı |
| Bitiş | `bitis`, `end`, `son_tarih` | Boşsa gözlemin sonu |
| Tek an | `t`, `time`, `zaman` | Başlangıç ve bitiş yoksa; istenirse sabit süre verilir |
| Ağırlık | `agirlik`, `weight`, `w` | İsteğe bağlı |

Sütunlar tanınmazsa ya da yanlış eşleşirse içe aktarma ekranında elle seçilir. Zaman sayı ya da tarih olabilir. Tarihler 1 Ocak 1970'ten bu yana geçen güne çevrilir, bu yüzden süreler gün cinsindendir.

**Dikkat:** bitişi boş satırlar gözlemin sonuna uzatılır. Verinizin gerçek gözlem aralığı tablodaki ilk ve son tarihten genişse aralığı içe aktarma ekranında kendiniz verin; yoğunluk ve derece gibi bütün oranlar bu aralığa bölünür.

## Düğüm tablosu (isteğe bağlı)

Düğümlerin hangi zamanlarda mevcut olduğunu ve grubunu verir. Verilmezse her düğüm bütün gözlem boyunca mevcut sayılır.

```csv
id,start,end,group
Aldoria,1999-03-12,,A
```

Bağlantılar iki ucunun da mevcut olduğu zamana kırpılır.

## Zaman türü

- **Sürekli:** `[1,3]` aralığının süresi 2'dir. Tek anlık bağlantının süresi 0'dır; süreye dayalı ölçülere katkı vermez, yollara verir.
- **Ayrık:** `[1,3]` üç adımdır, süresi 3'tür.

## JSON

```json
{
  "T": [0, 10],
  "nodes": [{ "id": "a", "times": [[0, 10]] }, { "id": "b", "times": [[0, 4], [5, 10]] }],
  "links": [{ "u": "a", "v": "b", "times": [[1, 3], [7, 8]] }]
}
```

`discrete`, `directed`, `bipartite` ve `weighted` alanları `true` olabilir. Ağırlıklı bağlantıda aralık `[b, e, w]` ya da doğrusal değişen ağırlık için `[b, e, w0, w1]` yazılır. Örnekler [`examples/`](../examples) klasöründedir.
