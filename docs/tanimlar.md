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
| Klikler, bağlı bileşenler, k-çekirdek, k-kabuk | [1] | Yapı |
| Kümeler, komşuluk N(C), küme içi ve arası yoğunluk, bölüm akışı | [1] | Kümeler, Dönüştür |
| Çizgi akışı, Δ çözümlemesi, üretilen çizge | [1] | Dönüştür |
| Yollar, uzaklık, gecikme, yakınlık, aradalık (düğüm, an ve düğüm-an için) | [1] | Yollar |
| Erişilebilir küme, öncü, en kısa ve en hızlı yol ağaçları | [1] | Yollar › Erişim |
| Bağlantı ve düğüm ağırlıkları, ağırlıklı yoğunluk, güç, ağırlıklı kümelenme, ilintiler, eşikleme ve eşik eğrisi | [2] | Ölçüler › Uzantı, Dönüştür |
| İki parçalı yoğunluk, derece, izdüşüm, Jaccard, artıklık, cc* | [2] | Ölçüler › Uzantı, Dönüştür |
| Yönlü yoğunluk, giriş ve çıkış derecesi, döngüsel ve geçişli kümelenme | [2] | Ölçüler › Uzantı |

## İzdüşüm

Üst izdüşümde iki üst düğüm, o anda en az bir ortak alt komşuları varsa bağlıdır. On beş ağırlık seçeneğinin formülleri [README](../README.md#tek-modlu-ağa-izdüşüm) içindedir.

- **[2]'de tanımlı olanlar:** ağırlıksız izdüşüm ve ω(t,uv) = |Nₜ(u) ∩ Nₜ(v)| ağırlıklı izdüşüm.
- **[2]'deki ölçünün ağırlık olarak kullanılması:** anlık ve bütün gözlem üzerinden Jaccard. Bu kullanım bu aracın eklemesidir.
- **Bu aracın eklemesi:** Dice, kosinüs, örtüşme, Newman, kaynak paylaşımı, Adamic-Adar ve bağlantı ağırlıklarını kullanan beş seçenek. Hepsi her t anında Gₜ üzerinde hesaplanır.
- Ağırlıklı akışta ağırlık zamanla doğrusal değişiyorsa çarpım, en küçük, en büyük ve kosinüs doğrusal kalmaz; bu durumda yalnız ortalama kullanılabilir.

İzdüşümdeki kümelenme ve yoğunluk yüksek çıkar, çünkü tek bir ortak komşu onu paylaşan herkesi birbirine bağlar. Bu yüzden iki parçalı ölçülerle birlikte okunmalıdır.

## Yol ağaçları

Kök (α, u) için üç ağaç verilir: öncü (en erken varış), en kısa (en az atlama) ve en hızlı (en kısa süre). Her ağaç kendisi de bir akıştır.

- Aynı düğüme eşit değerde birden çok yol varsa biri seçilir.
- En hızlı yolların hepsi tek bir ağaca sığmayabilir: iki düğümün en hızlı yolları ortak bir düğümden farklı zamanlarda geçebilir. Araç olabildiğince çok düğümü yerleştirir ve kaç düğümün kaldığını yazar. Rastgele akışlardaki sınamada 305 düğümden 4'ü dışarıda kalmıştır.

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

## Sınırlar

- **Klikler ve güçlü bileşenler.** Tanım, zamanda dağınık kümelere de izin verir. Araç yalnız kompakt olanları, yani tek bir zaman aralığı kaplayanları listeler. Verilen bir kümenin klik olup olmadığı ise her durumda sınanır.
- **Δ çözümlemesi.** Δ bütün akış için sabittir. [1], Δ'nın düğüme ya da zamana göre değişebileceğinden söz eder; bu yoktur.
- Büyük veride aradalık: 25 düğüm ve 200 bağlantıda bütün düğümler için yaklaşık 13 saniye sürer, bağlantı sayısıyla hızla artar.

## Doğrulama

- `test/paper.test.js` makalelerdeki sayısal örnekleri yeniden üretir.
- `test/random.test.js` rastgele akışlarda çekirdeği, tanımlardan ayrı yazılmış ikinci bir hesapla (`test/reference.js`) karşılaştırır.
- `test/extended.test.js` düğüm ağırlıklarını, izdüşüm seçeneklerini ve yol ağaçlarını tanımlardan ayrı yazılmış hesaplarla karşılaştırır.
- `test/tables.test.js` tablo türlerinin birleşimlerini dener.
- `test/io.test.js` içe ve dışa aktarmayı sınar.
- `scripts/ui-test.mjs` derlenmiş dosyayı gerçek tarayıcıda, masaüstü ve telefon boyutunda gezer.
