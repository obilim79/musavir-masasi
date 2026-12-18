# Müşavir Masası — Mali Müşavir Çalışma Masası (Faz 1)

Türk muhasebe mevzuatı ve Tek Düzen Hesap Planı (TDHP) odaklı, **React + TypeScript** ön yüzlü ve **Python FastAPI + SQLite** arka uçlu tam kapsamlı mali müşavir çalışma masası.

## Faz 1 Modülleri

- **Kronos (Muhasebe Ajanı)**: UBL-TR XML e-Fatura/e-Arşiv ve Excel fatura işleme, öğrenen VKN/anahtar kelime eşleştirme kuralları, çoklu banka ekstresi yükleme, otomatik hesaplar arası virman (`102.01 ⇄ 102.02`) eşleştirme ve **Luca Fiş Aktarım Excel'i** üretimi.
- **Dönem Sonu Sihirbazı (KDV & Beyanname)**: `391 / 191 / 190 / 360` KDV mahsubu (satıra çift tıklayarak hariç tutma), `7/A` gider yansıtma ve kapatma fişleri (`710–780 → 711–781`), dönem sonu kontrolleri, **Mükellef PDF Raporu** ve **Luca Fiş Excel'i**.
- **Büro Yönetimi Panosu**: Dönem bazlı 5 adımlı mükellef takip matrisi, 3 gün kalan beyannameler için sarı uyarı vurgusu, Vergi Kontrol, Mükellef kartları, Aidat takibi, WhatsApp/Mükellef hazır mesaj şablonları ve `buro.json` yedekleme.
- **Kredi Karnesi (Altman · DuPont)**: `backend/core/kredi.py` içindeki `KRİTERLER` listesiyle 12 kriterli ağırlıklı puanlama, Altman `Z'` / `Z''`, DuPont ROE ayrıştırması, nakit döngüsü, kısmi dönem yıllıklandırma ve çok sekmeli **Excel Raporu**.
- **Mükellef Mobil Uygulaması**: 390px mobil arayüz önizlemesi (belge talepleri, dosya/fotoğraf yükleme, aylık vergi/SGK/aidat ödeme özeti ve anlık mesajlaşma) ile Büro Panosu arasında iki yönlü canlı SQLite senkronizasyonu.
- **Firma Merkezi & Mizan**: Firma ekleme/seçme, `.xlsx` / `.csv` / `.pdf` mizan yükleme, manuel hesap bakiye düzenleme ve üst çubukta anlık VKN/TCKN doğrulama.

## Kurulum ve Çalıştırma

### 1. Arka Uç (FastAPI + SQLite)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

### 2. Ön Yüz (React + Vite)
```bash
cd frontend
npm install
npm run build   # FastAPI üzerinden tek portta (http://localhost:8000) sunmak için
# veya geliştirme modu:
npm run dev     # http://localhost:5173 (/api -> :8000 proxy)
```
