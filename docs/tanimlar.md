# Tanımlar ve yorum kararları

[1] Latapy, Viard, Magnien (2018), [doi:10.1007/s13278-018-0537-7](https://doi.org/10.1007/s13278-018-0537-7)
[2] Latapy, Magnien, Viard (2021), [arXiv:1906.04840](https://arxiv.org/abs/1906.04840)

Akış çizgesi S = (T, V, W, E): T zaman aralığı, V düğümler, W ⊆ T×V düğümlerin mevcut olduğu anlar, E ⊆ T×V⊗V bağlı oldukları anlar.

## Hesap yöntemi

Zaman dilimlenmez ve örneklenmez. Çekirdek, hiçbir bağlantının ya da düğümün değişmediği en büyük aralıkları bulur ve ölçüleri bu aralıklar üzerinde tam olarak toplar. Yalnız doğrusal değişen ağırlıkların kök ve oran içeren integrallerinde sayısal integral (Gauss-Legendre) kullanılır. Kayan nokta yuvarlaması dışında başka yaklaşıklık yoktur.

## Kapsam

| Kavram | Kaynak | Arayüzdeki yeri |
|---|---|---|
| Boyut, süre, kapsama, tekdüzelik, sıkılık, yoğunluk | [1] | Ölçüler |
| Derece, beklenen derece, ortalama dereceler | [1] | Ölçüler |
| Kümelenme katsayısı, geçişlilik oranı | [1] | Ölçüler |
| Alt akış, birleşim, kesişim | [1] | Dönüştür |
| Klikler, bağlı bileşenler, k-çekirdek | [1] | Yapı |
| Kümeler, küme içi ve arası yoğunluk, bölüm akışı | [1] | Kümeler, Dönüştür |
| Çizgi akışı, Δ çözümlemesi, üretilen çizge | [1] | Dönüştür |
| Yollar, uzaklık, gecikme, yakınlık, aradalık | [1] | Yollar |
| Ağırlıklı yoğunluk, güç, ağırlıklı kümelenme, eşikleme | [2] | Ölçüler › Uzantı, Dönüştür |
| İki parçalı yoğunluk, derece, izdüşüm, Jaccard, artıklık, cc* | [2] | Ölçüler › Uzantı, Dönüştür |
| Yönlü yoğunluk, giriş ve çıkış derecesi, döngüsel ve geçişli kümelenme | [2] | Ölçüler › Uzantı |

## İzdüşüm

Üst izdüşümde iki üst düğüm, o anda en az bir ortak alt komşuları varsa bağlıdır. Üç ağırlık seçeneği vardır:

- **Ağırlıksız.** [2]'deki izdüşüm.
- **Ortak komşu sayısı.** ω(t,uv) = |Nₜ(u) ∩ Nₜ(v)|. [2]'deki ağırlıklı izdüşüm.
- **Jaccard katsayısı.** ω(t,uv) = |Nₜ(u) ∩ Nₜ(v)| / |Nₜ(u) ∪ Nₜ(v)|. [2]'deki anlık Jaccard katsayısının bağlantı ağırlığı olarak kullanılmasıdır; bu kullanım bu aracın eklemesidir. Komşusu çok olan bir düğümün herkesle ortak görünmesini azaltır.

İzdüşümdeki kümelenme ve yoğunluk yüksek çıkar, çünkü tek bir ortak komşu onu paylaşan herkesi birbirine bağlar. Bu yüzden iki parçalı ölçülerle birlikte okunmalıdır.

## Makaleden farklı ya da yoruma açık yerler

- **[1] Şekil 1, tekdüzelik.** Makale 22/55 = 0,4 yazar. Tanımdan hesaplanan payda 56'dır (|T_b ∪ T_d| = 9), değer 22/56 ≈ 0,393 olur.
- **[1] Şekil 20, yoğunluk.** Makaledeki 0,5 yuvarlanmış görünür; tanımdan 17/33 ≈ 0,515 çıkar.
- **[2] Barrat kümelenmesi.** Çizge durumuyla aynı değeri vermesi için 1/|T| ile çarpılır ve sıralı ikililer üzerinden toplanır. Payda sıfırsa değer 0'dır.
- **[2] üst ve alt ortalama derece.** W'nin tamamına değil, ilgili taraftaki kısmına bölünür.
- **[2] Jaccard kümelenmesi.** Düğümün kendisi komşularının komşuları arasında sayılmaz.
- **[2] yönlü geçişli kümelenme.** Üçlünün kapanışı (t,u,w) bağlantısıyla sınanır; makaledeki yazım hatası sayılmıştır.
- **Uçta değen aralıklar.** Sürekli zamanda aynı bağlantının [1,3] ve [3,5] aralıkları birleşir, ağırlıkları 3 anında toplanmaz.
- **Yakınlık.** Maliyeti sıfır olan terimler toplama girmez.
- **Sel süresi (flood time).** Sürekli zamanda en küçük üst sınırdır (supremum).
- **Klikler.** Tek düğümlü klikler listelenmez.
- **Yollar** aralıkları kapalı sayar: bağlantı bitiş anında da kullanılabilir.

## Henüz olmayanlar

- Düğüm ağırlıkları ([2]); yalnız bağlantı ağırlıkları vardır.
- En kısa ve en hızlı yol ağaçları; yalnız öncü yol yayılımı vardır.
- Büyük veride aradalık: 25 düğüm ve 200 bağlantıda bütün düğümler için yaklaşık 13 saniye sürer, bağlantı sayısıyla hızla artar.

## Doğrulama

- `test/paper.test.js` makalelerdeki sayısal örnekleri yeniden üretir.
- `test/random.test.js` rastgele akışlarda çekirdeği, tanımlardan ayrı yazılmış ikinci bir hesapla (`test/reference.js`) karşılaştırır.
- `test/io.test.js` içe ve dışa aktarmayı sınar.
- `scripts/ui-test.mjs` derlenmiş dosyayı gerçek tarayıcıda, masaüstü ve telefon boyutunda gezer.
