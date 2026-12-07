const pipeline = [
    {
        no: '01',
        title: 'Ses kaydı ve ön işleme',
        text: 'Tarayıcı üzerinden mikrofon kaydı alınır; ses dalgası gerçek zamanlı görselleştirilir ve kayıt FFmpeg ile 16 kHz mono formata dönüştürülür.',
        tags: ['MediaRecorder', 'Web Audio API', 'FFmpeg · 16 kHz'],
    },
    {
        no: '02',
        title: 'Yerel yapay zekâ çözümleme (ASR)',
        text: 'Python FastAPI servisi (port 8000) sesi yerel Faster-Whisper modeliyle işleyerek kelime bazlı zaman damgaları ve güven skorları üretir.',
        tags: ['Python FastAPI', 'Faster-Whisper', 'PyTorch'],
    },
    {
        no: '03',
        title: 'Referans metin hizalama ve hata tespiti',
        text: 'Algılanan kelimeler beklenen metinle hizalanır; yanlış okuma, atlanan kelime, fazladan ekleme, tekrar, başa dönme ve uzun duraksamalar tespit edilir.',
        tags: ['Kelime hizalama', 'Süre & sessizlik analizi'],
    },
    {
        no: '04',
        title: 'Okuma düzeyi ve hız hesaplama',
        text: 'Akyol (2011) ölçütlerine göre doğruluk yüzdesi (%96+ bağımsız, %90–95 öğretimsel, %90 altı destek) ve dakikadaki doğru kelime hızı hesaplanır.',
        tags: ['Akyol (2011)', 'Doğruluk %', 'Kelime/dk'],
    },
    {
        no: '05',
        title: 'Okuduğunu anlama test motoru',
        text: '.NET 8 backend her okuma metnine özel 7 çoktan seçmeli soru üretir; ana fikir, önemli bilgi, neden-sonuç, çıkarım ve bağlam becerilerini kanıt cümleleriyle değerlendirir.',
        tags: ['.NET 8 Web API', '7 beceri analizi', 'Metin kanıtı'],
    },
    {
        no: '06',
        title: 'Kalıcı takip ve kişiselleştirme',
        text: 'Tüm okumalar, hata dökümleri, test sonuçları, özel metin atamaları ve tekrar kelimeleri PostgreSQL’de saklanır; öğrenci ve mentör panelleri anlık güncellenir.',
        tags: ['PostgreSQL', 'EF Core', 'Web Speech API'],
    },
];

const technologies = [
    ['Ön yüz', <><code>React + Vite</code> · Port 5173, bileşen tabanlı arayüz</>],
    ['Arka yüz', <><code>.NET 8 Web API + EF Core</code> · Port 5020, REST mimarisi</>],
    ['Yapay zekâ servisi', <><code>Python FastAPI + Faster-Whisper</code> · Port 8000, yerel ASR</>],
    ['Veritabanı', <><code>PostgreSQL</code> · Port 5432, ilişkisel kalıcı depolama</>],
    ['Sesli telaffuz', <><code>Web Speech API (tr-TR)</code> · zorlanılan kelimeleri dinleme</>],
    ['Başlatma otomasyonu', <><code>YAZTEK-BASLAT / DURDUR</code> · tek tıkla 3 servis yönetimi</>],
];

export default function TechnicalPanel() {
    return (
        <section className="izgara iki" aria-label="Teknik mimari paneli">
            <div className="kart">
                <h3 className="kart-baslik">Ses → hata raporu ve anlama hattı</h3>
                <p className="kart-alt">YAZTEK’te aktif olarak çalışan uçtan uca yerel yapay zekâ mimarisi</p>
                <div className="hat">
                    {pipeline.map((step, index) => (
                        <div className="hat-grup" key={step.no}>
                            <div className="hat-adim">
                                <div className="hat-no">{step.no}</div>
                                <div>
                                    <h4>{step.title}</h4>
                                    <p>{step.text}</p>
                                    {step.tags.map((tag) => <span className="tek" key={tag}>{tag}</span>)}
                                </div>
                            </div>
                            {index < pipeline.length - 1 && <div className="ok-isaret" aria-hidden="true">▼</div>}
                        </div>
                    ))}
                </div>
            </div>

            <div className="izgara yan-kolon">
                <div className="kart">
                    <h3 className="kart-baslik">Aktif teknoloji yığını</h3>
                    <table>
                        <thead>
                            <tr>
                                <th>Katman</th>
                                <th>Seçim</th>
                            </tr>
                        </thead>
                        <tbody>
                            {technologies.map(([layer, choice]) => (
                                <tr key={layer}>
                                    <td>{layer}</td>
                                    <td>{choice}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Değerlendirme ölçütleri</h3>
                    <p className="kart-alt">Platformda uygulanan pedagojik eşikler</p>
                    <table>
                        <tbody>
                            <tr><td>Bağımsız okuma düzeyi</td><td className="kpi">%96 – %100</td></tr>
                            <tr><td>Öğretimsel okuma düzeyi</td><td className="kpi">%90 – %95</td></tr>
                            <tr><td>Destek gerektiren düzey</td><td className="kpi">&lt; %90</td></tr>
                            <tr><td>3. sınıf hız hedefi</td><td className="kpi">80 – 140 kel/dk</td></tr>
                            <tr><td>Anlama değerlendirmesi</td><td className="kpi">7 beceri / 7 puan</td></tr>
                        </tbody>
                    </table>
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Gizlilik ve veri ilkeleri</h3>
                    <p className="kart-alt">Ses verisi işleme ve yerel çalışma güvenliği</p>
                    <div className="cip-sira">
                        {[
                            'Açık ses işleme onayı',
                            'Ham ses kaydı saklanmaz',
                            'Tamamen yerel ASR işleme',
                            'Dış buluta ses gönderilmez',
                            'Rol ayrımı (Öğrenci / Mentör)',
                            'Veri minimizasyonu',
                        ].map((item) => <span className="cip" key={item}>{item}</span>)}
                    </div>
                    <p className="aciklama">
                        Öğrenci kayda başlamadan önce ses işleme onayını verir; ses kaydı yalnızca yerel yapay zekâ servisinde analiz edilir ve işlem tamamlandığında geçici ses dosyası silinir.
                    </p>
                </div>
            </div>
        </section>
    );
}