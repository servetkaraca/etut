# Etüt — Cepte Zaman Etüdü ve Hat Dengeleme

**Canlı uygulama:** https://servetkaraca.github.io/etut/ · **Örnek verilerle aç:** https://servetkaraca.github.io/etut/?ornek

Zaman etüdü sahada hâlâ çoğunlukla kronometre, kâğıt ve akşam Excel'e geçirme ile yapılıyor. Etüt bu işi telefona taşıyor: iş öğelerini tanımla, hattın başında dokunarak ölç; standart süre, gerekli gözlem sayısı ve hat dengeleme sonuçlarını anında gör.

Kurulum yok, üyelik yok, ücret yok. Veriler yalnızca cihazınızda kalır, uygulama internet olmadan da çalışır.

| Kronometre | Sonuç | Hat dengeleme |
|---|---|---|
| ![Kronometre](docs/kronometre.png) | ![Sonuç](docs/sonuc.png) | ![Hat dengeleme](docs/hat-dengeleme.png) |

## Telefona / bilgisayara yükleme

Etüt bir uygulama mağazasından değil, doğrudan tarayıcıdan yüklenir (PWA). Yüklendikten sonra ana ekrandan açılır ve internetsiz çalışır.

- **Android (Chrome):** https://servetkaraca.github.io/etut/ adresini açın → ana sayfadaki **Uygulamayı yükle** düğmesine dokunun (ya da ⋮ menüsü → *Uygulamayı yükle / Ana ekrana ekle*).
- **iPhone / iPad (Safari):** Adresi Safari'de açın → **Paylaş** düğmesi → **Ana Ekrana Ekle**.
- **Bilgisayar (Chrome / Edge):** Adres çubuğunun sağındaki yükle simgesine tıklayın.

## Ne yapar?

- **Kronometre (sürekli okuma yöntemi):** Her öğe bittiğinde dev düğmeye dokunun; son öğeden sonra yeni döngü kendiliğinden başlar. Duraklatma, yanlış dokunuşu geri alma, ölçüm sırasında ekranın kararmaması.
- **Standart süre:** Ortalama, standart sapma, performans değerlendirmesi, tolerans payı, birim başına tekrar → normal ve standart süre, saatlik kapasite.
- **Gerekli gözlem sayısı:** %95 güven, ±%5 hata için her öğede kaç gözlem gerektiği ve eksikse uyarı.
- **Aykırı okumalar:** Ortalamadan 2 standart sapmadan uzak okumalar işaretlenir; dokunarak hesaptan çıkarılır.
- **Hat dengeleme:** Takt süresi, darboğaz istasyon, hat verimliliği, denge kaybı, teorik en az istasyon sayısı, vardiya çıktısı ve grafik. Etüt sonuçları tek tuşla hatta aktarılır, görevler takt süresine göre otomatik dağıtılır.
- **Rapor:** Türkçe Excel ile uyumlu CSV dışa aktarma ve yazdır / PDF.

## Formüller

| Büyüklük | Formül |
|---|---|
| Normal süre | ortalama gözlenen süre × performans / 100 |
| Standart süre | normal süre × (1 + tolerans / 100) × tekrar/adet |
| Gerekli gözlem | n' = (40 · √(nΣx² − (Σx)²) / Σx)² — %95 güven, ±%5 hata |
| Takt süresi | net çalışma süresi / talep |
| Hat verimliliği | Σ görev süresi / (istasyon sayısı × çevrim süresi) |

## Fabrika Lite ile ilişkisi

[Fabrika Lite](https://github.com/servetkaraca/fabrika-lite) üretimi OEE ile ölçüyor. OEE'nin performans bileşeni için **ideal çevrim süresi** gerekir; Etüt bu süreyi sahada ölçmek için geliştirildi. İlk proje verimliliği ölçüyor, bu proje o ölçümün temelini kuruyor.

## Nasıl geliştirildi?

Problemi, iş akışını ve hesap yöntemlerini endüstri mühendisliği saha deneyimime dayanarak ben tanımladım; kodlama, test ve iyileştirme adımlarında **Claude Code** ile yapay zekâ destekli geliştirme yaklaşımını kullandım. Hesaplar ayrı bir modülde (`calc.js`) tutulur ve otomatik testlerle doğrulanır.

- Sunucusuz, tek sayfa web uygulaması (HTML, CSS, JavaScript — derleme adımı yok)
- PWA: ana ekrana eklenebilir, çevrimdışı çalışır (service worker)
- Veriler tarayıcının yerel deposunda; JSON yedek indir / yükle
- GitHub Pages üzerinde ücretsiz yayın

## Çalıştırma ve test

```bash
npm test        # hesap modülünün birim testleri (Node 20+)
npm start       # http://localhost:5173
```

## Durum

İlk sürüm; geri bildirime açık. Öneri ve hata bildirimleri için GitHub Issues kullanılabilir.

Geliştiren: Servet Karaca — Endüstri Mühendisi
