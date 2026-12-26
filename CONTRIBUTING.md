# Katkı

Hata ve önerileri issue olarak açabilirsiniz. Bir ölçünün yanlış olduğunu düşünüyorsanız en küçük örnek veriyi, beklediğiniz değeri ve makaledeki tanımın yerini yazmanız yeterlidir.

```bash
npm ci
npm test            # hesap çekirdeği
npm run build       # index.html dosyasını yeniden üretir
npm run test:ui     # arayüz; kurulu Chrome ister, başka yoldaysa CHROMIUM=/yol/chrome
node scripts/readme-shots.mjs   # README ekran görüntülerini iki dilde yeniler
```

- README iki dildedir: `README.md` ve `README.en.md` birlikte güncellenir.
- `index.html` derlenmiş dosyadır, elle düzenlenmez. `src/` altını değiştirince `npm run build` çalıştırıp sonucu da gönderin; `npm run check` ikisinin aynı olduğunu denetler.
- Yeni ya da değişen her ölçü için tanımdan hesaplanan bir sınama ekleyin. `test/reference.js` çekirdekten bağımsız, doğrudan tanımdan yazılmıştır; çekirdekten kod almaması gerekir.
- Çalışma zamanı bağımlılığı eklenmez; araç internet olmadan tek dosya olarak açılmalıdır.
