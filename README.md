# Müşavir Masası v2.0 — Tek Proje · Faz 1 + Faz 2 Tam Sürüm

Ayrı backend sunucusu gerektirmeyen, **%100 tarayıcıda çalışan** (sıfır `Sunucuya bağlanılamadı` hatası!) tam kapsamlı Türk Mali Müşavir Çalışma Masası.

- **Tek Proje (React + TypeScript + Vite):** Sadece `npm install && npm run dev` ile tüm özellikler anında çalışır; Vercel, Netlify veya GitHub Pages'e tek tıkla dağıtılabilir.
- **Kalıcı Yerel Veri:** Tüm firmalar, mizanlar, Kronos eşleşmeleri, Büro Panosu işaretlemeleri, aidatlar, sabit kıymetler ve mükellef mesajları cihazınızda (`localStorage`) otomatik saklanır; `buro.json` tam yedekleme/geri yükleme destekler.
- **Gerçek Dosya İşleme:** SheetJS (`xlsx`) ile gerçek `.xlsx`/`.csv` okuma ve Luca fiş ihracı, `DOMParser` ile UBL-TR e-Fatura XML okuma, `jsPDF` ile Mükellef PDF raporu ve `pdf-lib` ile gerçek PDF birleştirme/bölme/sayfa silme/filigran.

## Modüller (Faz 1 + Faz 2)
1. **Kronos (Muhasebe Ajanı):** e-Fatura/e-Arşiv/UTTS XML & Excel işleme, öğrenen VKN kuralları, çoklu banka ekstresi ve otomatik virman (`102.01 ⇄ 102.02`), Luca Fiş Excel ihracı.
2. **Dönem Sonu Sihirbazı:** `391/191/190/360` KDV Mahsup (çift tıklama ile hariç tutma), `7/A` Gider Yansıtma, Kontroller, Mükellef PDF Raporu ve Luca Fiş Excel.
3. **Büro Yönetimi Panosu:** 5 adımlı mükellef takibi, 3 gün sarı uyarı, Vergi Kontrol, Mükellefler, Aidat, WhatsApp/Mükellef mesajlaşma, `buro.json` yedek & geri yükleme.
4. **Analiz & Denetim:** Kredi Karnesi (Altman `Z'`/`Z''`, DuPont ROE, 12 kriter, Excel raporu), **E-Müfettiş VDK Simülatörü** ve **KURGAN Alış Risk Taraması** (kara liste + `.doc` izah taslağı).
5. **Hızlı Fiş / Fatura:** Binek Oto `70/30` gider/KDV kısıtlaması, Araç Satışı (`254/257/391/679-689-549`), Genel Gider, Ticari Mal, Serbest Mahsup + Luca Excel.
6. **Maliyet Hesaplama:** 4 fişli Üretim Maliyeti (`710–730 → 151 → 152 → 620`), Ticari Mal SMM (`153 → 621`), Ağaç/Kereste İmalatı.
7. **Amortisman (VUK 313–321):** Normal, Azalan Bakiyeler, Binek Oto Kıst amortisman tablosu + otomatik `257/268` Luca fişi.
8. **Cari Virman:** Aynı cari (`120↔320`) ve ters bakiye (`120→340`, `320→159`) otomatik tarayıcı + Luca Excel.
9. **Teşvik & İşçilik:** 2026 SGK 5510/6111 simülatörü, İşe Giriş-Çıkış İPC süre kontrolü, İndirimli Kurumlar Vergisi (KVK 32).
10. **PDF Araçları:** Tarayıcıda PDF birleştirme, bölme/sayfa silme ve filigran ekleme.
11. **8 Hesaplama Aracı (2026):** KDV (+Tevkifat), Net↔Brüt Maaş (12 ay + asgari ücret istisnası), İşveren Maliyeti, Kıdem & İhbar (`73.729,87 TL` tavan), Gecikme Zammı (`%3,2`) & Adat, Reeskont (`%39,75`), Amortisman, Damga Vergisi.
12. **Mükellef Mobil Uygulaması:** 390px mobil ekran + Büro Panosu ile iki yönlü canlı senkronizasyon.

## Kurulum ve Çalıştırma
```bash
npm install
npm run dev
```
Üretim derlemesi için:
```bash
npm run build
npm run preview
```
