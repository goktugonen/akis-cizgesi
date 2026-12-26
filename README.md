<div align="center">

<a href="README.md"><img src="docs/gorseller/tr.svg" height="20" alt="Türkiye bayrağı"> <b>Türkçe</b></a>
&nbsp;&nbsp;|&nbsp;&nbsp;
<a href="README.en.md"><img src="docs/gorseller/en.svg" height="20" alt="Birleşik Krallık bayrağı"> English</a>

# Akış Çizgesi Analizi

**Zaman içinde değişen ağları, zamanı dilimlere bölmeden çözümleyen tarayıcı aracı**

[![Denetim](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml/badge.svg)](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml)
[![Sürüm](https://img.shields.io/badge/s%C3%BCr%C3%BCm-0.2.0-0066d6)](CHANGELOG.md)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-0066d6)](LICENSE)

[Hızlı başlangıç](#hızlı-başlangıç) · [Yöntem](#yöntemi-beş-dakikada-öğrenin) · [Veri hazırlama](#verinizi-hazırlayın) · [Metrikler ve formüller](#metrikler-ve-formüller) · [Hangi ölçü](#hangi-soru-için-hangi-ölçü) · [Belgeler](#belgeler) · [Kaynak gösterme](#kaynak-gösterme)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/gorseller/tr-akis-koyu.png">
  <img src="docs/gorseller/tr-akis-acik.png" width="860" alt="Akış ekranı: her satır bir düğüm, mavi çizgiler iki düğümün bağlı olduğu zaman aralıkları">
</picture>

</div>

## Neden akış çizgesi

Boylamsal ağ verisi genellikle iki yoldan incelenir. Bütün yıllar tek bir ağa sıkıştırılırsa ilişkilerin sırası ve süresi kaybolur. Veri zaman dilimlerine bölünürse sonuç, seçilen dilim boyuna bağlı kalır.

Akış çizgesinde (*stream graph*) zaman, ağın bir boyutudur. Yoğunluk, derece, klik ve yol gibi kavramlar doğrudan düğümler ve zaman üzerinde tanımlanır. Bu araç, yaklaşımı kuran iki makaledeki kavramları hesaplar: [Latapy, Viard ve Magnien (2018)](https://doi.org/10.1007/s13278-018-0537-7) ile ağırlıklı, iki parçalı ve yönlü akışları ekleyen [Latapy, Magnien ve Viard (2021)](https://arxiv.org/abs/1906.04840).

## Hızlı başlangıç

1. [`index.html`](index.html) dosyasını indirin ve çift tıklayarak tarayıcıda açın. Kurulum ve internet gerekmez.
2. Hazır örneklerden birini açıp ekranları gezin.
3. [Excel şablonunu](sablonlar/sablon.xlsx) doldurun ya da kendi `.xlsx`, `.csv` dosyanızı pencereye bırakın. Kurallar için [verinizi hazırlayın](#verinizi-hazırlayın) bölümüne bakın.
4. Açılan ekranda sütunları ve gözlem aralığını onaylayıp **Aktar** düğmesine basın.
5. **Ölçüler** ekranından başlayın; hangi ölçünün hangi soruyu yanıtladığını [bu tabloda](#hangi-soru-için-hangi-ölçü) bulursunuz.

Veri tarayıcıda işlenir ve bilgisayarınızdan çıkmaz.

## Özellikler

| Ekran | İçerik |
|---|---|
| **Akış** | Akışın çizimi, zamanda oynatma, seçilen andaki ağ |
| **Ölçüler** | Boyut, yoğunluk, derece, kümelenme ve geçişlilik; akış, zaman, düğüm ve bağlantı düzeyinde |
| **Yapı** | En büyük klikler, bağlı bileşenler, k-çekirdekler ve k-kabuklar |
| **Yollar** | Öncü, en kısa ve en hızlı yollar ile yol ağaçları; uzaklık, gecikme, yakınlık ve aradalık |
| **Kümeler** | Zamana bağlı kümeler, küme içi ve kümeler arası yoğunluk |
| **Dönüştür** | Alt akış, izdüşüm, çizgi akışı, bölüm akışı, Δ çözümlemesi, birleşim, kesişim |

- **Yönlü ya da yönsüz, ağırlıklı ya da ağırlıksız, zamanlı ya da zamansız, tek modlu ya da iki parçalı:** bütün birleşimler açılır ve her türün kendi ölçüleri vardır.
- **İzdüşüm düğmeleri** iki parçalı ağı 15 ağırlık seçeneğiyle [tek modlu ağa](#tek-modlu-ağa-izdüşüm) çevirir.
- **Her dönüşüm yeni bir akış verir**; bütün ölçüler onun üzerinde de çalışır.
- **Dışa aktarma:** tablolar CSV, çizimler SVG, akış JSON olarak iner.
- **Arayüz** Türkçe ve İngilizcedir; açık ve koyu görünümü vardır, telefonda da çalışır.

<table>
  <tr>
    <td width="72%"><img src="docs/gorseller/tr-yollar.png" alt="Yollar ekranı: iki düğüm arasındaki öncü yol akışın üzerinde çizili"></td>
    <td width="28%" rowspan="2"><img src="docs/gorseller/tr-telefon.png" alt="Aracın telefondaki görünümü"></td>
  </tr>
  <tr>
    <td><img src="docs/gorseller/tr-zaman.png" alt="İzdüşürülmüş ağda bağlantı sayısı, derece, yoğunluk ve kümelenmenin zaman içindeki değişimi"></td>
  </tr>
</table>

<sub>Görüntülerdeki kişi ve projeler kurgusaldır.</sub>

## Yöntemi beş dakikada öğrenin

**Akış çizgesi**, her ilişkinin ne zaman başlayıp bittiğini de taşıyan bir ağdır. Örnek olarak on gün gözlenen üç kişi alalım. Dolu kareler iki kişinin bağlı olduğu süredir:

```text
gün         0  1  2  3  4  5  6  7  8  9  10
Ada–Baran   ■■■■■■■■■■■■■■■■■■·············   0–6
Baran–Cem   ············■■■■■■■■■■■■······   4–8
Ada–Cem     ···············■■■■■■·········   5–7
```

Bu veriyi [`ilk-ornek.csv`](examples/ilk-ornek.csv) dosyasıyla kendiniz de deneyebilirsiniz.

1. **Süreyi say.** Ada–Baran 6 gün, Baran–Cem 4 gün, Ada–Cem 2 gün bağlıdır; toplam 12 gün.
2. **Bağlantı sayısı.** 12 / 10 = **1,2**. Rastgele bir günde ortalama 1,2 bağ vardır. Durağan ağ yalnızca “3 bağ” derdi.
3. **Yoğunluk.** Üç çift on gün boyunca bağlı olabilirdi: 12 / 30 = **0,4**. Durağan ağ, herkes bir kez bağlandığı için 1 derdi.
4. **Derece.** Baran'ın komşulukları 6 + 4 = 10 gün sürer: 10 / 10 = **1**. Ada'nın derecesi 0,8, Cem'in 0,6'dır.
5. **Klik.** Üçü birlikte yalnız 5 ile 6 arasında bağlıdır. Grup vardır, ama bir gün sürmüştür.
6. **Yol.** Ada'dan 0. günde çıkan bir bilgi, Baran üzerinden 4. günde Cem'e varır. Doğrudan bağ daha kısadır ama 5. günü beklemek gerekir. Zamanın sırası, kimin kime ulaşabildiğini belirler.

Yöntemin özü budur: durağan ağda *saydığınız* her şeyi burada *süresiyle* ölçersiniz. Düğümler ve bağlar hiç değişmezse bütün ölçüler bilinen ağ ölçülerine eşit olur.

## Verinizi hazırlayın

Bir satır, bir ilişkinin bir dönemidir. En kolay yol [Excel şablonunu](sablonlar/sablon.xlsx) indirip örnek satırların yerine kendi verinizi yazmaktır. Araç `.xlsx`, `.csv`, `.tsv` ve `.json` dosyalarını doğrudan açar; Excel'den kopyalanan hücreler **Tablo yapıştır** ile de alınır.

### Tablo türleri

Her tablonun kısa bir kodu vardır. Yalnız bir bağlantı tablosu zorunludur; ötekiler gerektiğinde eklenir.

| Kod | Tablo | Sütunlar |
|---|---|---|
| **NT** | NodeTable: düğümler | `id` |
| **ET** | EdgeTable: bağlantılar | `kaynak`, `hedef` |
| **TT** | TimeTable: gözlem aralığı ya da adlı dönemler | `baslangic`, `bitis` |
| **WT** | WeightTable: ayrı tutulan ağırlıklar | `kaynak`, `hedef`, `agirlik` |
| **TNT**, **TET** | Zamanlı düğüm ve bağlantı tabloları | … ve `baslangic`, `bitis` |
| **WNT**, **WET** | Ağırlıklı düğüm ve bağlantı tabloları | … ve `agirlik` |
| **WTNT**, **WTET** | Ağırlıklı ve zamanlı düğüm ve bağlantı tabloları | … ve `baslangic`, `bitis`, `agirlik` |

Bağlantı tablosunun kodu yönlü ağda `D`, iki parçalı ağda `B` ile başlar: `BDWTET` iki parçalı, yönlü, ağırlıklı ve zamanlı bağlantı tablosudur. Dosya ya da sayfa adını kodla bitirirseniz (`satislar-WTET.csv`) tür kendiliğinden seçilir. Bütün birleşimler, kurallar ve örnek dosyalar [tablo sözlüğündedir](docs/tablo-sozlugu.md).

### Bağlantı tablosu (zorunlu)

| Sütun | Tür | Zorunlu | Anlamı |
|---|---|---|---|
| `kaynak`, `source` | Metin | Evet | Birinci düğümün adı. İki parçalı ağda üst düğüm |
| `hedef`, `target` | Metin | Evet | İkinci düğümün adı. İki parçalı ağda alt düğüm |
| `baslangic`, `start` | Tarih ya da sayı | Hayır | Bağın başladığı an. Boş hücre: gözlemin başından beri. Hiç zaman sütunu yoksa bağlar gözlemin tamamında var sayılır |
| `bitis`, `end` | Tarih ya da sayı | Hayır | Bağın bittiği an. Boş hücre: hâlâ sürüyor. Sütun hiç yoksa bağlar anlıktır |
| `zaman`, `time` | Tarih ya da sayı | Hayır | Başlangıç yerine: anlık olaylar için tek zaman sütunu |
| `agirlik`, `weight` | Sayı | Hayır | Bağın gücü, sıklığı ya da tutarı |

Sütun sırası önemli değildir. Adları farklıysa içe aktarma ekranında elle eşleştirirsiniz. Excel'de tablo şöyle görünür:

| | A | B | C | D |
|---|---|---|---|---|
| **1** | kaynak | hedef | baslangic | bitis |
| **2** | Aylin | Proje 1 | 15.01.2020 | 30.06.2021 |
| **3** | Bora | Proje 1 | 01.03.2020 | |
| **4** | Bora | Proje 2 | 01.09.2021 | 28.02.2022 |

Aynı tablo CSV olarak:

```csv
kaynak,hedef,baslangic,bitis
Aylin,Proje 1,2020-01-15,2021-06-30
Bora,Proje 1,2020-03-01,
Bora,Proje 2,2021-09-01,2022-02-28
```

### Düğüm tablosu (isteğe bağlı)

Düğümler gözlemin tamamında mevcut değilse (sonradan katılan, ayrılan) ya da grupları varsa eklenir. Excel'de `Düğümler` adlı ikinci bir sayfaya yazılır; CSV kullanıyorsanız iki dosyayı birlikte bırakırsınız.

| Sütun | Tür | Anlamı |
|---|---|---|
| `id` | Metin | Düğümün bağlantı tablosundaki adı, birebir aynı yazımla |
| `baslangic`, `bitis` | Tarih ya da sayı | Düğümün ağda mevcut olduğu aralık. İki ayrı dönem için iki satır |
| `agirlik` | Sayı | Düğümün o aralıktaki ağırlığı: büyüklük, bütçe, kıdem |
| `taraf` | `ust` ya da `alt` | Yalnız iki parçalı ağda |
| `grup` | Metin | Küme adı; Kümeler ekranına kendiliğinden gelir |

### Ağınızın türü

| Tür | Örnek | Nasıl seçilir |
|---|---|---|
| Yalın | Kişiler arası görüşmeler | Varsayılan |
| İki parçalı | Kişiler ve projeler, yazarlar ve yayınlar, müşteriler ve ürünler | İki sütunda ortak ad yoksa kendiliğinden seçilir |
| Yönlü | Gönderen ve alıcı, atıf yapan ve yapılan | İçe aktarırken “Yönlü” açılır |
| Ağırlıklı | Tutar, sıklık, güç | Ağırlık sütunu varsa kendiliğinden |

### Sık yapılan hatalar

- **Geniş tablo.** Kişiler satırda, yıllar sütunda olan tablo okunmaz. Her ilişki dönemi ayrı bir satır olmalıdır.
- **Kesintili ilişki.** Bitip yeniden başlayan bir bağ için iki satır yazın; tek satır aradaki boşluğu da bağlı sayar.
- **Yazım farkı.** `Bora` ile `bora` iki ayrı düğümdür.
- **Gün ve ay sırası.** `05/01/2020` 5 Ocak olarak okunur. Kuşkuya yer bırakmamak için `2020-01-05` yazın ya da hücreyi Excel'de tarih türünde tutun.
- **Yalnız yıl.** `2020` düz sayı sayılır, yıllar arası hesap için uygundur. Aynı sütunda yıl ile tam tarihi karıştırmayın.
- **Gözlem aralığı.** Oranların paydası gözlem süresidir. Gözleminiz verideki ilk ve son tarihten genişse içe aktarma ekranında elle yazın.
- **Eski biçim.** `.xls` ve parolalı dosyalar açılmaz; `.xlsx` olarak yeniden kaydedin.

JSON yapısı ve ayrık zaman için [veri biçimi](docs/veri-bicimi.md) belgesine bakın.

## Metrikler ve formüller

Ölçüler yedi sınıfa ayrılır. Araçta bir ölçünün üstüne dokunursanız tanımı açılır.

| Sınıf | Soru | Kaynak |
|---|---|---|
| 1. Boyut ve mevcudiyet | Ağ ne kadar büyük, düğümler ne kadar süre var? | [1] |
| 2. Yoğunluk | Olası bağların ne kadarı gerçekleşmiş? | [1] |
| 3. Derece | Kim ne kadar bağlantılı? | [1] |
| 4. Kümelenme | Komşular birbirine de bağlı mı? | [1] |
| 5. Yapı | Hangi gruplar, ne zaman? | [1] |
| 6. Yol ve merkezilik | Kim kime, ne kadar çabuk ulaşır? | [1] |
| 7. Uzantılar | Ağırlıklı, iki parçalı ve yönlü ağlarda karşılıkları neler? | [2] |

<sub>[1] Latapy, Viard, Magnien (2018) · [2] Latapy, Magnien, Viard (2021)</sub>

### Gösterimler

| Simge | Anlamı |
|---|---|
| $`T`$ | Gözlem aralığı |
| $`V`$ | Düğümler |
| $`W\subseteq T\times V`$ | Hangi düğümün hangi anlarda mevcut olduğu |
| $`E\subseteq T\times V\otimes V`$ | Hangi iki düğümün hangi anlarda bağlı olduğu |
| $`T_v`$, $`T_{uv}`$ | $`v`$ düğümünün mevcut, $`uv`$ çiftinin bağlı olduğu anlar |
| $`V_t`$, $`E_t`$, $`G_t`$ | $`t`$ anındaki düğümler, bağlantılar ve ağ |
| $`N(v)`$ | $`v`$ düğümünün komşulukları: $`(t,u)`$ ikilileri |
| $`\lvert X\rvert`$ | Büyüklük: anlar için süre, $`W`$ ve $`E`$ için sürelerin toplamı |

### 1. Boyut ve mevcudiyet

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| Kapsama | $`\mathrm{cov}(S)=\frac{\lvert W\rvert}{\lvert T\rvert\cdot\lvert V\rvert}`$ | 1 ise bütün düğümler hep mevcuttur |
| Düğüm sayısı | $`n=\frac{\lvert W\rvert}{\lvert T\rvert}`$ | Rastgele bir andaki beklenen düğüm sayısı; yarı zamanlı düğüm 0,5 sayılır |
| Bağlantı sayısı | $`m=\frac{\lvert E\rvert}{\lvert T\rvert}`$ | Rastgele bir andaki beklenen bağlantı sayısı |
| Düğüm süresi | $`k=\frac{\lvert W\rvert}{\lvert V\rvert}`$ | Bir düğümün ortalama mevcudiyet süresi |
| Bağlantı süresi | $`l=\frac{\lvert E\rvert}{\lvert V\otimes V\rvert}`$ | Bir düğüm çiftinin ortalama bağlı kalma süresi |
| Tekdüzelik | $`\frac{\sum_{uv}\lvert T_u\cap T_v\rvert}{\sum_{uv}\lvert T_u\cup T_v\rvert}`$ | Düğümlerin mevcut olduğu zamanlar ne kadar örtüşüyor |
| Sıkılık | $`c=\frac{\lvert W\rvert}{\lvert T'\rvert\cdot\lvert V'\rvert}`$ | 1 ise herkes aynı tek aralıkta mevcuttur. $`T'`$, $`V'`$: $`W`$ kümesini saran en küçük aralık ve düğümler |

### 2. Yoğunluk

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| Yoğunluk | $`\delta(S)=\frac{\sum_{uv}\lvert T_{uv}\rvert}{\sum_{uv}\lvert T_u\cap T_v\rvert}`$ | Aynı anda mevcut iki düğümün bağlı olma olasılığı |
| Düğüm yoğunluğu | $`\delta(v)=\frac{\sum_{u}\lvert T_{uv}\rvert}{\sum_{u\neq v}\lvert T_u\cap T_v\rvert}`$ | $`v`$ mevcutken rastgele bir başka düğüme bağlı olma olasılığı |
| Çift yoğunluğu | $`\delta(uv)=\frac{\lvert T_{uv}\rvert}{\lvert T_u\cap T_v\rvert}`$ | İki düğüm birlikte mevcutken zamanın ne kadarında bağlı |
| Anlık yoğunluk | $`\delta(t)=\frac{\lvert E_t\rvert}{\lvert V_t\otimes V_t\rvert}`$ | $`t`$ anındaki ağın alışılmış yoğunluğu |

### 3. Derece

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| Derece | $`d(v)=\frac{\lvert N(v)\rvert}{\lvert T\rvert}=\sum_{u}\frac{\lvert T_{uv}\rvert}{\lvert T\rvert}`$ | Bütün gözlem boyunca ortalama komşu sayısı |
| Beklenen derece | $`\hat d(v)=\frac{\lvert N(v)\rvert}{\lvert T_v\rvert}`$ | Yalnız mevcut olduğu sürede ortalama komşu sayısı |
| Anlık derece | $`d(t)=\frac{2\lvert E_t\rvert}{\lvert V\rvert},\quad \hat d(t)=\frac{2\lvert E_t\rvert}{\lvert V_t\rvert}`$ | $`t`$ anında bütün düğümlere ya da mevcut düğümlere göre ortalama |
| Ortalama düğüm derecesi | $`d(V)=\sum_{v}\frac{\lvert T_v\rvert}{\lvert W\rvert}\,d(v)`$ | Mevcudiyetle ağırlıklı ortalama |
| Ortalama zaman derecesi | $`d(T)=\int_T\frac{\lvert V_t\rvert}{\lvert W\rvert}\,d(t)\,dt`$ | Anların düğüm sayısıyla ağırlıklı ortalaması |
| Akışın derecesi | $`d(S)=\frac{2\lvert E\rvert}{\lvert T\rvert\cdot\lvert V\rvert},\quad \hat d(S)=\frac{2\lvert E\rvert}{\lvert W\rvert}`$ | Bütün $`T\times V`$ ya da yalnız $`W`$ üzerinden ortalama |

### 4. Kümelenme

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| Kümelenme katsayısı | $`cc(v)=\frac{\sum_{uw}\lvert T_{vu}\cap T_{vw}\cap T_{uw}\rvert}{\sum_{uw}\lvert T_{vu}\cap T_{vw}\rvert}`$ | Aynı anda $`v`$ ile bağlı iki düğümün birbirine de bağlı olma olasılığı |
| Geçişlilik oranı | $`tr(S)=\frac{\lvert\triangledown\rvert}{\lvert\vee\rvert}`$ | Bağlı üçlülerin süre olarak ne kadarı üçgen |
| Ortalama düğüm kümelenmesi | $`cc(V)=\sum_{v}\frac{\lvert T_v\rvert}{\lvert W\rvert}\,cc(v)`$ | Mevcudiyetle ağırlıklı ortalama |
| Zaman ve akış kümelenmesi | $`cc(T)=\int_T\frac{\lvert V_t\rvert}{\lvert W\rvert}\,cc(t)\,dt,\quad cc(S)=\frac{\sum_v\int_{T_v}cc_t(v)\,dt}{\lvert T\rvert\cdot\lvert V\rvert}`$ | Anlık geçişliliğin ve anlık düğüm kümelenmesinin zaman ortalamaları |

### 5. Yapı

| Ölçü | Tanım | Nasıl okunur |
|---|---|---|
| Klik | Her anda bütün üyeleri birbirine bağlı düğüm-zaman kümesi | Araç, tek bir zaman aralığı kaplayan ve büyütülemeyen klikleri listeler: “bu beş kişi şu tarihler arasında hep birlikte bağlıydı” |
| Zayıf bileşen | Zamanın yönü gözetilmeden birbirine ulaşan parçalar | Akış birbirinden kopuk kaç parçadan oluşuyor |
| Güçlü bileşen | Aynı anda birbirine ulaşan düğümler, sürdükleri aralıkla | Ağ ne zaman birleşiyor, ne zaman parçalanıyor |
| k-çekirdek | Her anda herkesin küme içinde en az $`k`$ komşusu olan en büyük küme | Ağın sıkı bağlı merkezi kimlerden, ne zaman oluşuyor |
| Küme içi ve arası yoğunluk | $`\delta(F)=\frac{\sum_{i}\sum_{uv}\lvert T^{C_i}_{uv}\rvert}{\sum_{i}\sum_{uv}\lvert T^{C_i}_u\cap T^{C_i}_v\rvert}`$ | Verdiğiniz gruplar kendi içinde dışarıya göre daha mı sık bağlı. Kümeler arası yoğunluk aynı oranın farklı kümelerdeki düğümler için olanıdır |

### 6. Yol ve merkezilik

Yol, zamanda geri gitmeyen bağlantılar dizisidir. Araçta her bağlantı geçişine $`\gamma`$ kadar gecikme verilebilir.

| Ölçü | Tanım | Nasıl okunur |
|---|---|---|
| Öncü yol | En erken varan yol | Erişme süresi (time to reach) |
| En kısa yol | En az atlamalı yol | Atlama sayısı uzaklıktır (distance) $`\partial`$ |
| En hızlı yol | Çıkış ile varış arası en kısa süren yol | Süresi gecikmedir (latency) $`\ell`$ |
| Yakınlık | $`\mathcal C_t(v)=\sum_{u}\int_{s}\frac{ds}{c_t(v,(s,u))}`$ | $`t`$ anından başlayınca diğerlerine ne kadar ucuza ulaşılır; $`c_t`$ maliyet, atlama sayısı ya da süredir |
| Aradalık | $`\mathcal B(X)=\sum_{u,w}\int_{T_u}\int_{T_w}\frac{\sigma((i,u),(j,w),X)}{\sigma((i,u),(j,w))}\,dj\,di`$ | En hızlıların en kısası olan yolların ne kadarı $`X`$ üzerinden geçiyor; köprü düğümleri ve anları bulur |

Akışın çapı en büyük sonlu uzaklıktır (*diameter*); en büyük sonlu gecikme *lapse*, en büyük sonlu erişme süresi *flood time* adını alır.

### 7. Uzantılar

**Ağırlıklı akış.** $`\omega(t,uv)`$ bağın $`t`$ anındaki ağırlığıdır.

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| Güç | $`s(v)=\frac{1}{\lvert T\rvert}\sum_{u}\int_{T_{uv}}\omega(t,uv)\,dt`$ | Derecenin ağırlıklı karşılığı |
| Derece ve güç bileşimi | $`d(v)\left(\frac{s(v)}{d(v)}\right)^{\alpha}`$ | $`\alpha=0`$ yalnız derece, $`\alpha=1`$ yalnız güçtür |
| Ağırlıklı yoğunluk | $`\frac{\sum_{uv}\int_{T_{uv}}\omega(t,uv)\,dt}{\omega_{\max}\cdot\lvert E\rvert}`$ | Var olan bağlantılar en güçlü bağlantıya ne kadar yakın. Paydası bütün olası bağlantılar olan biçimi de verilir |
| Komşuluğun ağırlıklı yoğunluğu | $`\frac{\sum_{uw}\int_{T_{vu}\cap T_{vw}\cap T_{uw}}\omega(t,uw)\,dt}{\omega_{\max}\sum_{uw}\lvert T_{vu}\cap T_{vw}\rvert}`$ | $`v`$ düğümünün komşuları birbirine ne kadar güçlü bağlı |
| Ağırlıklı kümelenme | $`\frac{\sum_{\text{closed}}\int\omega_{\text{triplet}}}{\sum_{\text{all}}\int\omega_{\text{triplet}}}`$ | Üçgenleşen üçlülerin ağırlık payı. Üçlünün değeri çarpım, ortalama, geometrik ortalama, en büyük ya da en küçük olabilir; Barrat katsayısı ayrıca hesaplanır |
| Düğüm ağırlığı | $`\omega(v)=\frac{1}{\lvert T\rvert}\int_{T_v}\omega(t,v)\,dt`$ | Düğümün kendi ağırlığının zaman ortalaması. En küçük, en büyük ve mevcutken ortalama da verilir |
| Derece ve güç ilintisi | $`r(d,s)`$ | 1'e yakınsa çok komşulu düğümlerin toplam ağırlığı da yüksektir |

**İki parçalı akış.** $`\top`$ üst, $`\bot`$ alt düğümlerdir.

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| İki parçalı yoğunluk | $`\delta(S)=\frac{\lvert E\rvert}{\sum_{u\in\top,\,v\in\bot}\lvert T_u\cap T_v\rvert}`$ | Yalnız üst ve alt düğüm çiftleri olası sayılır; bu tür veride asıl yoğunluk budur |
| Üst ve alt ortalama derece | $`d_\top=\frac{\sum_{v\in\top}\lvert T_v\rvert\,d(v)}{\sum_{v\in\top}\lvert T_v\rvert}`$ | $`d_\bot`$ aynı formülün alt düğümler için olanıdır |
| Jaccard katsayısı | $`cc(uv)=\frac{\lvert N(u)\cap N(v)\rvert}{\lvert N(u)\cup N(v)\rvert}`$ | Aynı taraftaki iki düğüm, aynı komşuları aynı anda ne ölçüde paylaşıyor |
| Artıklık | $`rc(v)=\frac{\lvert\{(t,uw):u,w\in N_t(v),\ \exists x\neq v:\ u,w\in N_t(x)\}\rvert}{\lvert\{(t,uw):u,w\in N_t(v)\}\rvert}`$ | $`v`$ çıkarılsa komşularının ne kadarı izdüşümde yine bağlı kalır |
| Geçişlilik | $`\frac{\lvert\bowtie\rvert}{\lvert\mathsf N\rvert}`$ | Dört düğümlü yolların ne kadarı kapanıyor. Beş düğümlü karşılığı $`cc^{*}`$ da vardır |

**Yönlü akış.** Bağ $`u`$ düğümünden $`v`$ düğümüne gider.

| Ölçü | Formül | Nasıl okunur |
|---|---|---|
| Yönlü yoğunluk | $`\delta(S)=\frac{\lvert E\rvert}{\sum_{(u,v)\in V\times V}\lvert T_u\cap T_v\rvert}`$ | Olası çiftler sıralıdır, düğümün kendine bağı da olasıdır |
| Çıkış ve giriş derecesi | $`d^{+}(v)=\sum_u\frac{\lvert T_{v,u}\rvert}{\lvert T\rvert},\quad d^{-}(v)=\sum_u\frac{\lvert T_{u,v}\rvert}{\lvert T\rvert}`$ | Başlattığı ve aldığı bağlantıların ortalama sayısı. Ağırlıklı karşılıkları $`s^{+}`$ ve $`s^{-}`$ olur |
| Çevrimsel ve geçişli kümelenme | $`u\to v\to w\to u,\qquad u\to v\to w,\ u\to w`$ | Yönlü üçlülerin ne kadarı çevrim, ne kadarı kestirme ile kapanıyor |

### Dönüşümler

| Dönüşüm | Sonuç | Ne işe yarar |
|---|---|---|
| Alt akış, k-çekirdek, k-kabuk | Seçtiğiniz düğüm ve zamanlar | Bir dönemi ya da grubu ayrı incelemek |
| Δ çözümlemesi | $`T^{\Delta}_{uv}=\{t:\ \exists t^{\prime}\in T_{uv},\ \lvert t-t^{\prime}\rvert\le\Delta/2\}`$ | Anlık olaylardan oluşan veriyi (ileti, işlem) sürekli bağa çevirmek |
| Ağırlık eşiği | $`\omega(t,uv)\ge\tau`$, $`\omega(t,v)\ge\tau`$ | Zayıf bağları ve düğümleri elemek. Eşik değiştikçe ağın nasıl dağıldığı ayrıca çizilir |
| İzdüşüm | Aşağıdaki bölüme bakın | İki tür düğümden tek türe geçmek |
| Çizgi akışı | Her bağlantı bir düğüm olur | Düğümler yerine ilişkileri incelemek |
| Bölüm akışı | Her küme bir düğüm olur | Gruplar arası ilişkiyi görmek |
| Birleşim, kesişim | İki akışın birinde ya da ikisinde olanlar | İki ilişki türünü ya da kaynağı karşılaştırmak |

## Hangi soru için hangi ölçü

| Sorunuz | Araçta bakılacak yer |
|---|---|
| Ağ zamanla sıkılaşıyor mu? | Ölçüler › Zaman, $`\delta(t)`$ |
| Bütün dönemde kim daha bağlantılı? | Ölçüler › Düğümler, derece |
| Geç katılan ama çok bağlantılı olan kim? | Ölçüler › Düğümler, beklenen derece |
| Hangi ilişki en kalıcı? | Ölçüler › Bağlantılar, süre ve çift yoğunluğu |
| Kimler ne zaman birlikte bir grup oluşturdu? | Yapı › Klikler |
| Bir bilgi kimden kime, ne kadar sürede ulaşabilir? | Yollar › Yol bul ve Erişim |
| Köprü rolündeki düğümler hangileri? | Yollar › Merkezilik, aradalık |
| Önceden bildiğim gruplar gerçekten ayrışıyor mu? | Kümeler |
| Hangi iki kişi en çok ortak projede buluşuyor? | Ölçüler › Uzantı, çiftlerin ortaklığı; Dönüştür › Üst izdüşüm |

## Tek modlu ağa izdüşüm

Kişiler ve projeler ya da yazarlar ve yayınlar gibi iki tür düğümden oluşan bir akış, **Üst izdüşüm** ve **Alt izdüşüm** düğmeleriyle tek türden düğümlerin akışına çevrilir. Düğmeler **Akış** ve **Dönüştür** ekranlarındadır. Sonuçta iki düğüm, ortak komşuları olduğu sürece bağlıdır ve bu bağ zamanla değişir. Bağlantı ağırlığı 15 biçimde hesaplanabilir:

| Ağırlık | Formül | Ne zaman seçilir |
|---|---|---|
| Ortak komşu sayısı [2] | $`x=\lvert N_t(u)\cap N_t(v)\rvert`$ | Varsayılan. O anda paylaşılan komşu sayısı |
| Ağırlıksız [2] | $`x\geq 1`$ | En az bir ortak komşu var |
| Jaccard, anlık [2] | $`\frac{x}{\lvert N_t(u)\cup N_t(v)\rvert}`$ | Çok komşulu düğümlerin herkese yakın görünmesini azaltır |
| Jaccard, bütün gözlem [2] | $`\frac{\lvert N(u)\cap N(v)\rvert}{\lvert N(u)\cup N(v)\rvert}`$ | Çift başına tek değer; zamanla değişmez |
| Dice | $`\frac{2x}{d_u+d_v}`$ | Jaccard’a benzer, ortaklığa daha çok değer verir |
| Kosinüs (Salton) | $`\frac{x}{\sqrt{d_u\,d_v}}`$ | Derece farkını Jaccard’dan daha az cezalandırır |
| Örtüşme (Simpson) | $`\frac{x}{\min(d_u,d_v)}`$ | Küçük düğümün bütün komşuları ortaksa 1 |
| Newman | $`\sum_w\frac{1}{d_w-1}`$ | Kalabalık ortak komşu az, iki kişilik olan tam sayılır |
| Kaynak paylaşımı | $`\sum_w\frac{1}{d_w}`$ | Her ortak komşu bir birimi komşularına eşit böler |
| Adamic-Adar | $`\sum_w\frac{1}{\ln d_w}`$ | Kalabalık ortak komşuyu daha yumuşak azaltır |
| Ağırlık ortalaması * | $`\sum_w\frac{\omega_{uw}+\omega_{vw}}{2}`$ | İki bağın ortalama gücü |
| Ağırlık çarpımı * | $`\sum_w\omega_{uw}\,\omega_{vw}`$ | İki bağ da güçlüyse yüksek |
| En küçük ağırlık * | $`\sum_w\min(\omega_{uw},\omega_{vw})`$ | Zayıf bağ belirler |
| En büyük ağırlık * | $`\sum_w\max(\omega_{uw},\omega_{vw})`$ | Güçlü bağ belirler |
| Ağırlıklı kosinüs * | $`\frac{\sum_w\omega_{uw}\,\omega_{vw}}{\lVert\omega_u\rVert\,\lVert\omega_v\rVert}`$ | Ağırlık dağılımları ne kadar benziyor |

<sub>$`w`$, $`u`$ ile $`v`$ düğümlerinin $`t`$ anındaki ortak komşusudur; $`d`$ o andaki derecedir. * yalnız ağırlıklı akışta görünür. [2] işaretli ölçüler makalededir (Jaccard orada iki düğümün benzerliğidir, bağlantı ağırlığı olarak kullanmak bu aracın eklemesidir); ötekiler ağ çözümlemesinde yaygın benzerlik ölçüleridir.</sub>

İzdüşümde yoğunluk ve kümelenme yüksek çıkar, çünkü tek bir ortak komşu onu paylaşan herkesi birbirine bağlar. Bu yüzden iki parçalı ölçülerle birlikte okuyun.

## Büyük veri

Hesaplar Rust ile yazılmıştır ve sayfanın içinde WebAssembly olarak çalışır; yine kurulum ve internet gerekmez. Uzun hesaplar işlemci çekirdeklerine bölünür. Dört çekirdekli bir makinede, Chromium'da, yapay veriyle ölçülen süreler:

| Veri | Dosyanın açılması | Ölçüler görünümünün tamamı |
|---|---|---|
| 1 milyon satır, 10.000 düğüm (25 MB) | 2,5 sn | 0,9 sn |
| 10 milyon satır, 100.000 düğüm (292 MB) | 11 sn | 12 sn |

60.000 satırın üzerinde araç büyük veri kipine geçer. Çizimler en çok bağlı 300 düğümü, tablolar ilk 2.000 satırı gösterir; bütün ölçüler verinin tamamından hesaplanır. Tam tablolar CSV olarak iner.

### Windows programı

Tarayıcı sekmesinin bellek sınırına takılan veriler için aynı arayüzün Windows programı vardır. Tek bir `.exe` dosyasıdır, kurulmaz; çekirdek yerel çalışır, bilgisayarın bütün belleğini ve işlemci çekirdeklerini kullanır. Aynı çekirdek, dört çekirdekli bir makinede 30 milyon satırı (861 MB) 18 saniyede okuyup temel ölçüleri 16 saniyede hesapladı.

Program her değişiklikte [Denetim](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml) sayfasında üretilir ve orada bir Windows makinesinde denenir: en son yeşil çalışmayı açıp **AkisCizgesi-windows-x64** dosyasını indirin (GitHub hesabı gerekir). Kendiniz derlemek için Rust kurup `masaustu` klasöründe `cargo build --release` çalıştırın.

Program imzalı olmadığı için Windows ilk açılışta uyarabilir; **Ek bilgi** ve **Yine de çalıştır** ile açılır. Windows 10 ve 11'de bulunan Microsoft Edge WebView2 bileşenini kullanır.

## Doğrulama ve sınırlar

Hesaplarda zaman örneklenmez; ölçüler, hiçbir şeyin değişmediği aralıklar üzerinde tam olarak toplanır. Zamanlar tam sayı olarak tutulur, yuvarlama yalnız son oran alınırken yapılır. Sınamalar makalelerdeki sayısal örnekleri yeniden üretir ve her ölçüyü, rastgele akışlarda, birbirinden ayrı yazılmış iki uygulamada karşılaştırır: Rust çekirdeği ve JavaScript kütüphanesi. Kütüphane de doğrudan tanımlardan yazılmış bir hesapla sınanır. Arayüz, her değişiklikte gerçek bir tarayıcıda denenir.

Bilinen sınırlar:

- Klik ve güçlü bileşen listelerinde yalnız tek bir zaman aralığı kaplayanlar vardır.
- Bir düğüme giden bütün en hızlı yollar bazen tek bir ağaca sığmaz. Araç, ağaca giremeyen düğümlerin sayısını yazar.
- Δ çözümlemesinde Δ bütün akış için aynıdır.
- Bütün düğüm çiftlerini gezen yol ölçüleri ve aradalık, düğüm ve bağlantı sayısıyla hızla uzar. Araç kalan süreyi gösterir ve hesabı durdurabilirsiniz; kesin sonucun yerine yaklaşık sonuç koymaz.
- Bir tarayıcı sekmesi yaklaşık 4 GB bellek kullanabilir; 10 milyon satır yaklaşık 3,2 GB tutar. En hızlı yol ağacı çok büyük akışlar için uygun değildir.
- Büyük veride ayrı ağırlık tablosu okunamaz; ağırlığı bağlantı tablosuna sütun olarak ekleyin.
- Makalelerdeki iki sayı kendi tanımlarıyla tam uyuşmaz. Bunlar ve yoruma açık yerlerde verilen kararlar [tanımlar](docs/tanimlar.md) belgesindedir.

## Kod olarak kullanmak

Kütüphane bağımlılığı olmayan bir JavaScript modülüdür; tarayıcıda ve Node.js 20 ve üzerinde çalışır ve arayüzün kullandığı Rust çekirdeğiyle aynı sonuçları verir.

```js
import { createStream, metrics, projection } from './src/core/index.js';

const S = createStream({
  T: [0, 10], bipartite: true,
  nodes: [{ id: 'A', side: 'top' }, { id: 'B', side: 'top' }, { id: 'x', side: 'bottom' }],
  links: [{ u: 'A', v: 'x', times: [[1, 6]] }, { u: 'B', v: 'x', times: [[4, 9]] }],
});

metrics(projection(S, 'top')).density; // 0.2
```

Geliştirmek için:

```bash
git clone https://github.com/goktugonen/akis-cizgesi.git
cd akis-cizgesi
npm ci
npm test
npm run rust    # yalnız cekirdek/ değişince; Rust ve wasm32-unknown-unknown hedefi ister
npm run build
```

## Belgeler

| Belge | İçerik |
|---|---|
| [Tablo sözlüğü](docs/tablo-sozlugu.md) | NT, ET, TT, WT ve bütün birleşimleri |
| [Veri biçimi](docs/veri-bicimi.md) | Excel, CSV ve JSON yapısı, zaman türleri |
| [Tanımlar ve yorum kararları](docs/tanimlar.md) | Hesaplanan kavramlar, makalelerden ayrılan yerler |
| [İşlev listesi](docs/api.md) | Hesap çekirdeğinin arabirimi |
| [Katkı](CONTRIBUTING.md) | Geliştirme adımları ve kurallar |
| [Değişiklik günlüğü](CHANGELOG.md) | Sürümler |

## Kaynak gösterme

Aracı kullanırsanız lütfen aracı ([CITATION.cff](CITATION.cff)) ve dayandığı makaleleri kaynak gösterin:

> Latapy, M., Viard, T., & Magnien, C. (2018). Stream graphs and link streams for the modeling of interactions over time. *Social Network Analysis and Mining*, *8*, 61. https://doi.org/10.1007/s13278-018-0537-7

> Latapy, M., Magnien, C., & Viard, T. (2021). Weighted, bipartite, or directed stream graphs for the modeling of temporal networks. arXiv. https://arxiv.org/abs/1906.04840

Bu proje bağımsızdır; makalelerin yazarlarıyla ya da ekipleriyle bir bağı yoktur.

## Benzer yazılımlar

- [Complex Networks ekibinin programları](https://www.complexnetworks.fr/programs/): kavramı geliştiren ekip
- [stream_graph](https://github.com/ysig/stream_graph) ve [Straph](https://github.com/StraphX/Straph): Python
- [StreamGraphs.jl](https://github.com/juliastreamgraphs/StreamGraphs.jl): Julia

[GraphStream](https://github.com/graphstream) (Java) adı benzese de başka bir iş yapar: olaylarla değişen bir ağı yürütür ve ölçüleri ağın o anki durumunda hesaplar.

## Lisans

[MIT](LICENSE)
