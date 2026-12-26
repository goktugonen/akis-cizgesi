# Katkı

Hata ve önerileri issue olarak açabilirsiniz. Bir ölçünün yanlış olduğunu düşünüyorsanız en küçük örnek veriyi, beklediğiniz değeri ve makaledeki tanımın yerini yazmanız yeterlidir.

```bash
npm ci
npm test            # hesap çekirdeği
npm run rust        # Rust çekirdeğini (cekirdek/) WebAssembly'ye derler; `rustup target add wasm32-unknown-unknown` ister
npm run build       # index.html dosyasını yeniden üretir
npm run test:ui     # arayüz; kurulu Chrome ister, başka yoldaysa CHROMIUM=/yol/chrome
node scripts/readme-shots.mjs   # README ekran görüntülerini iki dilde yeniler
```

- Windows programı `masaustu/` altındadır ve `npm run build` ile üretilen `masaustu/sayfa.html` dosyasını gösterir. `AkisCizgesi --sina sonuc.txt` arayüzü kendi kendine dener.
- README iki dildedir: `README.md` ve `README.en.md` birlikte güncellenir.
- `index.html` derlenmiş dosyadır, elle düzenlenmez. `src/` altını değiştirince `npm run build` çalıştırıp sonucu da gönderin; `npm run check` ikisinin aynı olduğunu denetler.
- Yeni ya da değişen her ölçü için tanımdan hesaplanan bir sınama ekleyin. Ölçü hem `src/core` hem `cekirdek/` içinde bulunmalıdır; `test/engine.test.js` ikisini rastgele akışlarda karşılaştırır (`SEEDS=1500` ile daha uzun). `test/reference.js` çekirdekten bağımsız, doğrudan tanımdan yazılmıştır; çekirdekten kod almaması gerekir.
- Çalışma zamanı bağımlılığı eklenmez; araç internet olmadan tek dosya olarak açılmalıdır.
