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
                         ┌───────────────────────────┐                     ┌──────────────────────────┐
                         │  Python FastAPI (8000)    │                     │    PostgreSQL (5432)     │
                         │  • Faster-Whisper (/analyze)                    │  • Students & Mentors    │
                         │  • EasyOCR (/ocr)         │                     │  • ReadingTexts          │
                         └───────────────────────────┘                     │  • Analyses & Attempts   │
                                                                           └──────────────────────────┘
