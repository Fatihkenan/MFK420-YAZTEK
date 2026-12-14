const matchesText = (record, text) => (
    (record.readingTextId != null && String(record.readingTextId) === String(text.id))
    || String(record.textKey) === String(text.id)
    || (record.textTitle && record.textTitle.trim().toLocaleLowerCase('tr-TR') === text.title.trim().toLocaleLowerCase('tr-TR'))
);

export default function TaskPanel({
    onNavigate,
    texts = [],
    onSelectText,
    studentProfile,
    analyses = [],
}) {
    const openReading = (textId) => {
        onSelectText(textId);
        onNavigate('okuma');
    };

    const completedReadings = texts.filter((text) => analyses.some((item) => matchesText(item, text))).length;

    return (
        <div className="izgara">
            <div className="kart">
                <h3 className="kart-baslik">Merhaba {studentProfile.name} 👋</h3>

                {texts.length === 0 ? (
                    <>
                        <p className="kart-alt">Henüz atanmış bir okuma metnin yok.</p>
                        <div className="bos-durum">
                            Öğretmenin sana veya sınıfına bir okuma metni atadığında görevlerin burada görünecek.
                        </div>
                    </>
                ) : (
                    <>
                        <p className="kart-alt">
                            {texts.length} okuma metnin var · {completedReadings}/{texts.length} okuma tamamlandı.
                        </p>
                        <div className="izgara" style={{ gap: '10px' }}>
                            {texts.map((text) => {
                                const textAnalyses = analyses.filter((item) => matchesText(item, text));
                                const latestReading = textAnalyses[0] ?? null;
                                const levelLabel = text.level || 'Orta';

                                return (
                                    <button
                                        className="gorev gorev-buton"
                                        type="button"
                                        onClick={() => openReading(text.id)}
                                        key={text.id}
                                    >
                                        <span className="gorev-ikon">{latestReading ? '✅' : '📖'}</span>
                                        <span style={{ flex: 1 }}>
                                            <h4>{text.title} metnini oku</h4>
                                            <p style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                                                <span className={`etiket ${levelLabel.toLocaleLowerCase('tr-TR')}`}>{levelLabel}</span>
                                                {latestReading ? (
                                                    <span className="analiz-durum okundu">
                                                        ✓ Okundu · %{Math.round(latestReading.accuracyPercent ?? 0)} · {Math.round(latestReading.correctWordsPerMinute ?? 0)} kel/dk
                                                        {textAnalyses.length > 1 ? ` (${textAnalyses.length} okuma)` : ''}
                                                    </span>
                                                ) : (
                                                    <span>Henüz okunmadı</span>
                                                )}
                                            </p>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}