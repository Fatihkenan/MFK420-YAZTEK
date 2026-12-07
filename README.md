# YAZTEK — Yapay Zekâ Destekli Okuma Akıcılığı ve Anlama Platformu

![.NET 10](https://img.shields.io/badge/.NET-10.0-512BD4?logo=dotnet)
![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/Python-FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?logo=postgresql&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT%20%2B%20PIN-16A34A)

**YAZTEK**, ilkokul düzeyindeki öğrencilerin sesli okuma akıcılığını, kelime düzeyinde okuma hatalarını ve okuduğunu anlama becerilerini tamamen **yerel yapay zekâ servisleriyle** ölçen ve takip eden bütünleşik bir eğitim platformudur.

Platform; dış bulut servislerine veya ücretli API anahtarlarına bağımlı olmadan çalışır. Ses analizi, fotoğraftan metin aktarma (OCR), anlama değerlendirmesi, gelişim raporlama ve sınıf güvenliği uçtan uca tek çatı altında sunulur.

---

## İçindekiler

1. [Öne Çıkan Özellikler](#öne-çıkan-özellikler)
2. [Sistem Mimarisi](#sistem-mimarisi)
3. [Teknoloji Yığını](#teknoloji-yığını)
4. [Proje Dizin Yapısı](#proje-dizin-yapısı)
5. [Kurulum](#kurulum)
6. [Çalıştırma](#çalıştırma)
7. [Kimlik Doğrulama ve Sınıf Güvenliği](#kimlik-doğrulama-ve-sınıf-güvenliği)
8. [API Uç Noktaları](#api-uç-noktaları)
9. [Pedagojik Ölçütler ve Gizlilik](#pedagojik-ölçütler-ve-gizlilik)

---

## Öne Çıkan Özellikler

### Öğrenci Paneli
- **Görevlerim:** Öğretmenin atadığı metinleri listeler; her metin için okuma (`✓ Okundu · %92 · 88 kel/dk`) ve anlama testi (`✓ Tamamlandı · 6 / 7`) tamamlanma rozetlerini gösterir.
- **Gerçek Zamanlı Sesli Okuma ve AI Analizi:** Tarayıcı mikrofonuyla ses kaydı alır, canlı ses dalgası gösterir. Kayıt tamamlandığında metindeki her kelimeyi **doğru, yanlış, eksik, fazladan, tekrar, duraksama ve belirsiz** olarak sınıflandırır.
- **Sesli Telaffuz Desteği:** Öğrenci hata yaptığı veya mentörün atadığı tekrar kelimelerinin doğru okunuşunu **Web Speech API (`tr-TR`)** üzerinden tek tıkla dinleyebilir.
- **7 Becerili Okuduğunu Anlama Testi:** Her okuma metnine özel anlama soruları üretir; ana fikir, önemli bilgi, neden-sonuç, çıkarım, karakter/olay ilişkisi, bağlamdan anlam ve genel değerlendirme becerilerini puanlar.
- **Gelişim Karnesi ve PDF Çıktı:** Okuma hızı trend grafiği, hata dökümü, geçmiş okumalar/testler, tekrar kelimeleri, başarı rozetleri ve tarayıcı üstbilgisi olmadan temiz A4 **PDF / Yazdırılabilir Karne** sunar.

### Öğretmen (Mentör) Paneli
- **Fotoğraftan Akıllı Metin Aktarma (EasyOCR):** Ders kitabı veya hikâye sayfası fotoğrafı yüklendiğinde görüntüyü iyileştirir (EXIF yön düzeltme, otomatik kontrast ve netleştirme), satır sonu tirelemelerini ve sayfa numaralarını temizler; **başlık, düzey, sınıf ve dikkat kelimelerini** otomatik tahmin ederek öğretmen onayına sunar.
- **Dinamik Hazır Metin Havuzu:** **Kolay, Orta ve Zor** düzeylerinde toplam **18 özgün Türkçe metin şablonu** içerir; her tıklamada henüz eklenmemiş yeni bir metin önerir.
- **Öğrenci Yönetimi ve Kişiselleştirme:** Akyol (2011) ölçütlerine göre otomatik okuma düzeyi takibi, geçmiş okuma/test kayıtlarının incelenmesi, hız ve beceri gelişim grafiği, öğrenciye özel metin atama, özel tekrar kelimesi ekleme, mentör notu ve A4 PDF karne üretimi.
- **Öğrenci Giriş Kodu (PIN) Yönetimi:** Yeni eklenen her öğrenci için otomatik 4 haneli PIN üretir; öğretmen kodu görüntüleyebilir ve gerektiğinde tek tıkla yenileyebilir.

---

## Sistem Mimarisi

```text
┌─────────────────────────┐      HTTP / JWT      ┌─────────────────────────────┐
│   React + Vite (5173)   │ ◄──────────────────► │  ASP.NET Core 10 API (5020) │
│  Öğrenci & Mentör UI    │                      │  Auth · CRUD · Anlama · DB  │
└─────────────────────────┘                      └──────────────┬──────────────┘
                                                                │
                                       ┌────────────────────────┴────────────────────────┐
                                       ▼                                                 ▼
                         ┌──────────────────────────────┐                  ┌──────────────────────────┐
                         │   Python FastAPI (8000)      │                  │    PostgreSQL (5432)     │
                         │  • Wav2Vec2 ASR (/analyze)   │                  │  • Students & Mentors    │
                         │  • EasyOCR (/ocr)            │                  │  • ReadingTexts          │
                         └──────────────────────────────┘                  │  • Analyses & Attempts   │
                                                                           └──────────────────────────┘
```

| Servis | Teknoloji | Varsayılan Adres | Sorumluluk |
| --- | --- | --- | --- |
| **Frontend** | React + Vite | `http://localhost:5173` | Öğrenci ve mentör ekranları, ses kaydı, PDF karne |
| **Backend API** | ASP.NET Core 10 + EF Core | `http://localhost:5020` | REST API, JWT yetkilendirme, anlama motoru, veritabanı |
| **AI Servisi** | Python FastAPI + PyTorch | `http://127.0.0.1:8000` | Yerel ses çözümleme (`Wav2Vec2 / Transformers`) ve OCR (`EasyOCR`) |
| **Veritabanı** | PostgreSQL | `localhost:5432` | Kalıcı ilişkisel veri depolama |

---

## Teknoloji Yığını

- **Ön Yüz:** React, Vite, Web Audio API, MediaRecorder API, Web Speech API (`tr-TR`), SVG grafikler, A4 Print/PDF motoru.
- **Arka Yüz:** ASP.NET Core 10 Web API, Entity Framework Core 10, Npgsql, FluentValidation, ASP.NET Core Identity `PasswordHasher`, JWT Bearer Authentication, Swagger/OpenAPI.
- **Yapay Zekâ Servisi:** Python 3.11+, FastAPI, Uvicorn, PyTorch, Hugging Face `transformers` (`tgrhn/wav2vec2-turkish-300m-8`), `easyocr`, `Pillow`, `imageio-ffmpeg`.
- **Veritabanı & Otomasyon:** PostgreSQL, PowerShell / Batch tek tıkla başlatma ve durdurma betikleri.

---

## Proje Dizin Yapısı

```text
MFK420-YAZTEK/
├── Backend/                # ASP.NET Core 10 Web API (Controllers, DTOs, Entities, Services, Persistence, Migrations)
├── frontend/
│   └── src/
│       ├── components/     # PortalLogin, Header, TaskPanel, ReadingPanel, ComprehensionPanel, ReportPanel, MentorPanel
│       ├── data/           # Varsayılan metinler ve 18 metinlik dinamik şablon havuzu
│       ├── services/       # yaztekApi, readingAnalysisApi, comprehensionApi, ocrApi
│       └── utils/          # printReport.js (A4 PDF karne oluşturucu)
├── inference/
│   ├── app/
│   │   ├── main.py         # FastAPI uçları (/health, /analyze, /ocr)
│   │   ├── model.py        # Wav2Vec2 Türkçe ses çözümleme ve hizalama motoru
│   │   ├── ocr.py          # EasyOCR ön işleme, satır birleştirme ve Türkçe temizlik
│   │   └── config.py       # Ortam değişkenleri ve model ayarları
│   └── requirements.txt    # Python bağımlılıkları
├── YAZTEK-BASLAT.bat       # Tüm servisleri tek tıkla başlatma
├── YAZTEK-BASLAT.ps1       # Sağlık kontrollü başlatma betiği
├── YAZTEK-DURDUR.bat       # Tüm servisleri tek tıkla durdurma
└── YAZTEK-DURDUR.ps1       # Servis sonlandırma betiği
```

---

## Kurulum

### Ön Gereksinimler
- **Node.js 18+** ve `npm`
- **.NET 10 SDK**
- **Python 3.11 veya 3.12**
- **PostgreSQL 15+**

### 1. Depoyu Klonlama
```powershell
git clone [https://github.com/Fatihkenan/MFK420-YAZTEK.git](https://github.com/Fatihkenan/MFK420-YAZTEK.git)
cd MFK420-YAZTEK
```

### 2. Python Yapay Zekâ Servisi (`inference`)
```powershell
cd inference
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
cd ..
```
> **Not:** İlk çalıştırmada Türkçe Wav2Vec2 modeli, ilk fotoğraf aktarımında ise EasyOCR Türkçe modeli yerel önbelleğe bir kez indirilir. Sonraki çalıştırmalar çevrimdışı yapılabilir.

### 3. Veritabanı ve .NET Backend
`appsettings.json` (veya `appsettings.Development.json`) dosyasındaki `ConnectionStrings:DefaultConnection` alanını kendi PostgreSQL bilgilerinize göre düzenleyin, ardından migration'ları uygulayın:

```powershell
dotnet ef database update
```
*(Visual Studio Package Manager Console kullanıyorsanız `YAZTEK.slnx` çözümünü açıp `Update-Database` komutunu çalıştırabilirsiniz.)*

### 4. React Ön Yüz (`frontend`)
```powershell
cd frontend
npm install
cd ..
```

---

## Çalıştırma

### Seçenek A — Tek Tıkla Başlatma / Durdurma (Önerilen)
Proje ana klasöründeki betikler Python AI (`8000`), .NET Backend (`5020`) ve React Frontend (`5173`) servislerini sırasıyla başlatır ve sağlık uçlarını kontrol eder:
- **Başlatmak için:** `YAZTEK-BASLAT.bat` dosyasına çift tıklayın.
- **Durdurmak için:** `YAZTEK-DURDUR.bat` dosyasına çift tıklayın.

### Seçenek B — Manuel Çalıştırma
Üç ayrı PowerShell penceresinde sırayla çalıştırın:

```powershell
# 1. Python AI Servisi (Port 8000)
cd inference
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# 2. .NET Backend API (Port 5020)
dotnet run --launch-profile http
```

```powershell
# 3. React Ön Yüz (Port 5173)
cd frontend
npm run dev
```

### Kontrol Adresleri
- **Uygulama Arayüzü:** `http://localhost:5173`
- **Backend Sağlık Kontrolü:** `http://localhost:5020/api/health`
- **Backend Swagger Dokümantasyonu:** `http://localhost:5020/swagger`
- **Python AI Sağlık Kontrolü:** `http://127.0.0.1:8000/health`

---

## Kimlik Doğrulama ve Sınıf Güvenliği

YAZTEK, ilkokul sınıf kullanımına uygun **rol tabanlı JWT kimlik doğrulama** uygular:

1. **Öğretmen (Mentör) Hesabı:**
   - Giriş ekranında **Öğretmen → Yeni kayıt** sekmesinden ad soyad ve en az 4 karakterli şifre ile hesap oluşturulur.
   - Şifreler veritabanında ASP.NET Core `PasswordHasher` ile hash'lenerek saklanır; düz metin tutulmaz.
   - Öğrenci ekleme/silme, metin oluşturma/silme, OCR fotoğraf okuma, not ve atama işlemleri yalnızca `Mentor` rolündeki JWT token'ı ile kabul edilir.
2. **Öğrenci Hesabı (4 Haneli PIN):**
   - Öğretmen yeni bir öğrenci oluşturduğunda sistem otomatik olarak 4 haneli giriş kodu (PIN) üretir ve mentör panelinde gösterir.
   - Öğrenci kendi adı ve bu 4 haneli kodla giriş yaparak yalnızca kendi görevlerine, okumalarına ve karnesine erişir.
   - Öğretmen unutulan veya paylaşılan öğrenci kodunu tek tıkla (**Kodu yenile**) değiştirebilir.

---

## API Uç Noktaları

| Grup | Yöntem & Yol | Yetki | Açıklama |
| --- | --- | --- | --- |
| **Sağlık** | `GET /api/health` | Açık | Backend çalışma durumu |
| **Auth** | `POST /api/auth/mentor/register` | Açık | Yeni şifreli öğretmen kaydı ve JWT üretimi |
| **Auth** | `POST /api/auth/mentor/login` | Açık | Öğretmen girişi ve JWT üretimi |
| **Auth** | `POST /api/auth/student/login` | Açık | Öğrenci ad soyad + 4 haneli PIN girişi |
| **Öğrenciler** | `GET / POST /api/Students` | `Mentor` | Öğrenci listeleme ve yeni öğrenci oluşturma |
| **Öğrenciler** | `GET /api/Students/me` | `Student` | Giriş yapan öğrencinin kendi profili |
| **Öğrenciler** | `POST /api/Students/{id}/reset-pin` | `Mentor` | Öğrenci PIN kodunu yenileme |
| **Öğrenciler** | `PUT /api/Students/{id}/mentor-note` | `Mentor` | Mentör geri bildirim notunu güncelleme |
| **Öğrenciler** | `PUT /api/Students/{id}/assigned-texts` | `Mentor` | Öğrenciye özel okuma metinleri atama |
| **Öğrenciler** | `PUT /api/Students/{id}/practice-words` | `Mentor` | Özel tekrar kelimeleri tanımlama |
| **Metinler** | `GET /api/ReadingTexts` | `Auth` | Okuma metinlerini listeleme |
| **Metinler** | `POST / DELETE /api/ReadingTexts` | `Mentor` | Metin ekleme ve silme |
| **OCR** | `POST /api/ReadingTexts/extract-from-image` | `Mentor` | Fotoğraftan EasyOCR ile metin ve alan çıkarma |
| **Ses Analizi** | `POST / GET /api/reading-analysis` | `Auth` | Sesli okuma analizi başlatma ve geçmişi getirme |
| **Anlama** | `POST / GET /api/comprehension/attempts` | `Auth` | 7 soruluk anlama testi oluşturma, gönderme ve geçmiş |

---

## Pedagojik Ölçütler ve Gizlilik

### Akyol (2011) Okuma Düzeyi Eşikleri
| Doğruluk Oranı | Okuma Düzeyi | Pedagojik Yorum |
| --- | --- | --- |
| **%96 – %100** | Bağımsız Düzey | Öğrenci metni yardım almadan akıcı biçimde okuyabilir. |
| **%90 – %95** | Öğretimsel Düzey | Öğretmen rehberliği ve kelime pratiği için ideal düzeydir. |
| **%90 altı** | Destek Gerektirir | Kelime tekrarı veya bir alt zorluk düzeyinde metin önerilir. |

### Veri Gizliliği
- **Açık Kayıt Onayı:** Öğrenci mikrofon kaydını başlatmadan önce ses işleme onay kutusunu işaretlemek zorundadır.
- **Ham Ses Saklanmaz:** Yüklenen ses kaydı yalnızca analiz süresince geçici dosya olarak tutulur ve işlem tamamlandığında diskten silinir; veritabanında yalnızca analiz metrikleri ve metin çıktısı saklanır.
- **Tamamen Yerel İşleme:** Hem ses çözümleme (`Wav2Vec2 / PyTorch`) hem görsel okuma (`EasyOCR`) yerel makinede çalışır; üçüncü taraf bulut servislerine öğrenci verisi gönderilmez.