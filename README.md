<div align="center">

<a href="README.md"><img src="docs/gorseller/tr.svg" height="20" alt="Türkiye bayrağı"> <b>Türkçe</b></a>
&nbsp;&nbsp;|&nbsp;&nbsp;
<a href="README.en.md"><img src="docs/gorseller/en.svg" height="20" alt="Birleşik Krallık bayrağı"> English</a>

# Akış Çizgesi Analizi

**Zaman içinde değişen ağları, zamanı dilimlere bölmeden çözümleyen tarayıcı aracı**

[![Denetim](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml/badge.svg)](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml)
[![Sürüm](https://img.shields.io/badge/s%C3%BCr%C3%BCm-0.1.0-0066d6)](CHANGELOG.md)
[![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-0066d6)](LICENSE)

[Hızlı başlangıç](#hızlı-başlangıç) · [Özellikler](#özellikler) · [İki parçalı ağlar](#iki-parçalı-ağdan-tek-modlu-ağa) · [Doğrulama](#doğrulama-ve-sınırlar) · [Belgeler](#belgeler) · [Kaynak gösterme](#kaynak-gösterme)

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
2. Hazır örneklerden birini seçin ya da CSV, TSV veya JSON dosyanızı pencereye bırakın.
3. Sütun eşleşmesini ve gözlem aralığını onaylayın.

```csv
kaynak,hedef,baslangic,bitis
Ada,Baran,2020-01-05,2020-03-01
Baran,Cem,2020-02-10,
```

Zaman, tarih ya da sayı olabilir. Boş bitiş, bağlantının gözlem sonuna kadar sürdüğü anlamına gelir. Veri tarayıcıda işlenir ve bilgisayarınızdan çıkmaz. Ayrıntılar [veri biçimi](docs/veri-bicimi.md) belgesindedir.

## Özellikler

| Ekran | İçerik |
|---|---|
| **Akış** | Akışın çizimi, zamanda oynatma, seçilen andaki ağ |
| **Ölçüler** | Boyut, yoğunluk, derece, kümelenme ve geçişlilik; akış, zaman, düğüm ve bağlantı düzeyinde |
| **Yapı** | En büyük klikler, bağlı bileşenler, k-çekirdekler |
| **Yollar** | Öncü, en kısa ve en hızlı yollar; uzaklık, gecikme, yakınlık ve aradalık |
| **Kümeler** | Zamana bağlı kümeler, küme içi ve kümeler arası yoğunluk |
| **Dönüştür** | Alt akış, izdüşüm, çizgi akışı, bölüm akışı, Δ çözümlemesi, birleşim, kesişim |

- **Ağırlıklı, iki parçalı ve yönlü** akışların kendi ölçüleri vardır.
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

<sub>Görüntülerdeki kişi, ülke ve örgütler kurgusaldır.</sub>

## İki parçalı ağdan tek modlu ağa

Ülkeler ve örgütler ya da yazarlar ve makaleler gibi iki tür düğümden oluşan bir akış, **Dönüştür › Üst izdüşüm** ile tek türden düğümlerin akışına çevrilir. Sonuçta iki düğüm, ortak komşuları olduğu sürece bağlıdır ve bu bağ zamanla değişir. Bağlantı ağırlığı üç biçimde seçilir:

| Ağırlık | Anlamı |
|---|---|
| Ağırlıksız | O anda en az bir ortak komşu var |
| Ortak komşu sayısı | O andaki ortak komşu sayısı |
| Jaccard katsayısı | Ortak komşuların, iki düğümün o andaki bütün komşularına oranı |

Jaccard, çok komşulu düğümlerin herkese yakın görünmesini azaltır.

## Doğrulama ve sınırlar

Hesaplarda zaman örneklenmez; ölçüler, hiçbir şeyin değişmediği aralıklar üzerinde tam olarak toplanır. Sınamalar makalelerdeki sayısal örnekleri yeniden üretir ve çekirdeği, rastgele akışlarda tanımlardan ayrı yazılmış ikinci bir hesapla karşılaştırır. Arayüz, her değişiklikte gerçek bir tarayıcıda denenir.

Bilinen sınırlar:

- Düğüm ağırlıkları ile en kısa ve en hızlı yol ağaçları henüz yoktur.
- Aradalık büyük akışlarda yavaştır: 25 düğüm ve 200 bağlantıda yaklaşık 13 saniye sürer.
- Makalelerdeki iki sayı kendi tanımlarıyla tam uyuşmaz. Bunlar ve yoruma açık yerlerde verilen kararlar [tanımlar](docs/tanimlar.md) belgesindedir.

## Kod olarak kullanmak

Hesap çekirdeği bağımlılığı olmayan bir JavaScript modülüdür; tarayıcıda ve Node.js 20 ve üzerinde çalışır.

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
npm run build
```

## Belgeler

| Belge | İçerik |
|---|---|
| [Veri biçimi](docs/veri-bicimi.md) | CSV ve JSON yapısı, düğüm tablosu, zaman türleri |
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
