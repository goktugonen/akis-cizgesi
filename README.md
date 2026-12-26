# Akış Çizgesi Analizi

[![Denetim](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml/badge.svg)](https://github.com/goktugonen/akis-cizgesi/actions/workflows/denetim.yml) [![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-blue.svg)](LICENSE)

Zaman içinde değişen ilişkileri **akış çizgesi** (stream graph) olarak çözümleyen, tarayıcıda çalışan araç. [English below.](#english)

![İki parçalı bir akıştan izdüşürülmüş akış](docs/gorseller/izdusum.png)

Boylamsal ağ verisi genellikle ya tek bir durağan ağa sıkıştırılır ya da zaman dilimlerine bölünür. İlki sırayı ve süreyi siler, ikincisinin sonucu dilim boyuna bağlıdır. Akış çizgesinde zaman, ağın bir boyutudur: yoğunluk, derece, klik ya da yol doğrudan düğümler ve zaman üzerinde tanımlanır.

Araç, bu yaklaşımı kuran iki makaledeki kavramları hesaplar:

1. Latapy, M., Viard, T., & Magnien, C. (2018). Stream graphs and link streams for the modeling of interactions over time. *Social Network Analysis and Mining*, *8*, 61. [doi:10.1007/s13278-018-0537-7](https://doi.org/10.1007/s13278-018-0537-7)
2. Latapy, M., Magnien, C., & Viard, T. (2021). Weighted, bipartite, or directed stream graphs for the modeling of temporal networks. [arXiv:1906.04840](https://arxiv.org/abs/1906.04840)

## Başlamak

Kurulum yok. [`index.html`](index.html) dosyasını indirip çift tıklayın, sonra CSV ya da JSON dosyanızı pencereye bırakın. İnternet gerekmez; veri bilgisayarınızdan çıkmaz.

```csv
kaynak,hedef,baslangic,bitis
Ada,Baran,2020-01-05,2020-03-01
Baran,Cem,2020-02-10,
```

Tarih yerine sayı kullanılabilir, boş bitiş "hâlâ sürüyor" demektir. Ayrıntı: [veri biçimi](docs/veri-bicimi.md). Denemek için araçta altı hazır örnek vardır.

## Neler yapar

| Ekran | İçerik |
|---|---|
| **Akış** | Akışın çizimi, zamanda oynatma, seçilen andaki çizge |
| **Ölçüler** | Boyut, yoğunluk, derece, kümelenme, geçişlilik; zaman, düğüm ve bağlantı düzeyinde; ağırlıklı, iki parçalı ve yönlü karşılıkları |
| **Yapı** | En büyük klikler, bağlı bileşenler, k-çekirdekler |
| **Yollar** | Öncü, en kısa ve en hızlı yollar; uzaklık, gecikme, yakınlık, aradalık |
| **Kümeler** | Zamana bağlı kümeler, küme içi ve kümeler arası yoğunluk |
| **Dönüştür** | Alt akış, izdüşüm, çizgi akışı, bölüm akışı, Δ çözümlemesi, birleşim, kesişim |

Dönüşümün sonucu yeni bir akıştır; bütün ölçüler onun üzerinde de çalışır. Örneğin ülke ve örgütlerden oluşan iki parçalı bir akış ülkeler arası akışa izdüşürülüp o ağın metrikleri okunabilir. Bağlantı ağırlığı ortak komşu sayısı ya da Jaccard katsayısı olabilir. Tablolar CSV, çizimler SVG, akış JSON olarak indirilir.

| Zaman içinde ölçüler | Telefonda |
|---|---|
| ![Zaman içinde yoğunluk, derece ve kümelenme](docs/gorseller/zaman.png) | ![Telefon görünümü](docs/gorseller/telefon.png) |

## Sonuçlara ne kadar güvenilir

Ölçüler zaman örneklenmeden, tam hesaplanır. Makalelerdeki sayısal örnekler sınamalarda yeniden üretilir ve çekirdek, rastgele akışlarda tanımlardan ayrı yazılmış ikinci bir hesapla karşılaştırılır. Makaledeki iki sayının tanımla uyuşmadığı ve tanımın yoruma açık kaldığı yerler, henüz olmayan özelliklerle birlikte [tanımlar ve yorum kararları](docs/tanimlar.md) belgesindedir.

Aradalık hesabı büyük akışlarda yavaştır; diğer ölçüler binlerce bağlantıda bir saniyenin altında çalışır.

## Kod olarak kullanmak

```js
import { createStream, metrics, projection } from './src/core/index.js';

const S = createStream({
  T: [0, 10], bipartite: true,
  nodes: [{ id: 'A', side: 'top' }, { id: 'B', side: 'top' }, { id: 'x', side: 'bottom' }],
  links: [{ u: 'A', v: 'x', times: [[1, 6]] }, { u: 'B', v: 'x', times: [[4, 9]] }],
});
metrics(projection(S, 'top')).density; // 0.2
```

Çekirdeğin bağımlılığı yoktur, tarayıcıda ve Node 20+ üzerinde çalışır. İşlev listesi: [docs/api.md](docs/api.md). Geliştirme adımları: [CONTRIBUTING.md](CONTRIBUTING.md).

## Benzer yazılımlar

- [Complex Networks ekibinin programları](https://www.complexnetworks.fr/programs/) (kavramı geliştiren ekip)
- [ysig/stream_graph](https://github.com/ysig/stream_graph) (Python)
- [StraphX/Straph](https://github.com/StraphX/Straph) (Python)
- [StreamGraphs.jl](https://github.com/juliastreamgraphs/StreamGraphs.jl) (Julia)

[GraphStream](https://github.com/graphstream) (Java) adı benzese de başka bir iştir: olaylarla değişen bir çizgeyi yürütür ve çizer, ölçüleri çizgenin o anki durumunda hesaplar; yukarıdaki makalelerin ölçülerini içermez.

Bu araç onlardan kod almaz. Makalelerin yazarlarıyla ya da ekipleriyle bir bağı yoktur.

## English

A browser tool for analysing **stream graphs** and link streams: networks in which nodes and links exist over time. It implements the concepts of the two papers listed above, including the weighted, bipartite and directed extensions.

Download [`index.html`](index.html), open it, and drop a CSV with source, target, start and end columns (numbers or ISO dates; an empty end means ongoing). Nothing is uploaded. The interface switches to English from the sidebar.

Measures are computed exactly, without time slicing or sampling. Tests reproduce the numerical examples in the papers and compare the core with a separately written reference on random streams. Interpretation choices, two values in the papers that differ from their definitions, and missing features are listed (in Turkish) in [docs/tanimlar.md](docs/tanimlar.md).

## Lisans

[MIT](LICENSE). Kaynak göstermek için: [CITATION.cff](CITATION.cff).
