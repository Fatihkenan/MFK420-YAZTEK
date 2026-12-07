# YAZTEK — Yapay Zekâ Destekli Okuma Akıcılığı ve Anlama Platformu

YAZTEK, ilkokul düzeyindeki öğrencilerin sesli okuma akıcılığını, kelime düzeyinde okuma hatalarını ve okuduğunu anlama becerilerini yerel yapay zekâ servisleriyle analiz eden, öğretmen (mentör) ve öğrenci odaklı bir eğitim platformudur.

Tüm ses analizi ve fotoğraftan metin aktarma (OCR) işlemleri yerel sunucuda çalışır; harici ücretli API veya bulut bağımlılığı yoktur.

---

## Temel Özellikler

### Öğrenci Paneli
- **Görevlerim:** Atanan metinler ve her metnin okuma / anlama testi tamamlama rozetleri (`✓ Okundu`, `✓ Tamamlandı`).
- **Sesli Okuma & AI Analizi:** Tarayıcıdan gerçek mikrofon kaydı, canlı ses dalgası, kayıt sonrası kelime bazlı hata işaretleme (yanlış, eksik, fazladan, tekrar, duraksama, belirsiz) ve **Web Speech API (tr-TR)** ile zorlanılan kelimelerin doğru telaffuzunu dinleme.
- **Okuduğunu Anlama Testi:** Her okuma metnine özel 7 becerili (ana fikir, önemli bilgi, neden-sonuç, çıkarım, karakter/olay ilişkisi, bağlamdan anlam, genel değerlendirme) değerlendirme ve metin içi kanıt gösterimi.
- **Gelişim Karnesi & PDF Çıktı:** Okuma hızı (kelime/dk) trend grafiği, hata dökümü, tekrar kelime listesi, başarı rozetleri ve üstbilgisiz A4 PDF/yazdırılabilir karne.

### Öğretmen (Mentör) Paneli
- **Fotoğraftan Akıllı Metin Aktarma (OCR):** Kitap veya hikâye sayfası fotoğrafı yüklendiğinde **EasyOCR** ile metni çıkarır; satır sonu tirelemelerini ve sayfa numaralarını temizler, başlık, düzey, sınıf ve dikkat kelimelerini otomatik önerir.
- **Hazır Metin Havuzu:** Kolay, Orta ve Zor seviyelerinde toplam 18 özgün Türkçe metin şablonu (her tıklamada yeni öneri).
- **Öğrenci Takibi & Kişiselleştirme:** Akyol (2011) ölçütlerine göre otomatik düzey sınıflandırması (**%96–100 Bağımsız**, **%90–95 Öğretimsel**, **%90 altı Destek**), geçmiş okuma/test inceleme, hız ve beceri gelişim grafiği, öğrenciye özel metin atama, tekrar kelimesi ekleme, mentör notu ve A4 PDF karne.
- **Sınıf Güvenliği:** Öğretmenler için şifreli (hash'li) hesap ve **JWT** oturumu; ilkokul öğrencileri için öğretmenin yönetip yenileyebildiği **4 haneli giriş kodu (PIN)**.

---

## Mimari ve Portlar

| Servis | Teknoloji | Varsayılan Adres | Görev |
| --- | --- | --- | --- |
| **Ön Yüz (`frontend`)** | React + Vite | `http://localhost:5173` | Öğrenci ve mentör arayüzü, ses kaydı, PDF karne |
| **Arka Yüz (`YAZTEK.API`)** | ASP.NET Core 10 + EF Core | `http://localhost:5020` | REST API, JWT güvenlik, anlama motoru, PostgreSQL |
| **Yapay Zekâ (`inference`)** | Python FastAPI + PyTorch | `http://127.0.0.1:8000` | Faster-Whisper ses analizi (`/analyze`) ve EasyOCR (`/ocr`) |
| **Veritabanı** | PostgreSQL | `localhost:5432` | Öğrenci, öğretmen, metin, okuma analizi ve test kayıtları |

---

## Kurulum

### Gereksinimler
- **Node.js** (18+) ve `npm`
- **.NET 10 SDK**
- **Python 3.11 / 3.12**
- **PostgreSQL** (çalışır durumda yerel veritabanı)

### 1. Python Yapay Zekâ Servisi (`inference`)
```powershell
cd inference
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
