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
    comprehensionAttempts = [],
}) {
    const openTask = (textId, screen) => {
        onSelectText(textId);
        onNavigate(screen);
    };

    const completedReadings = texts.filter((text) => analyses.some((item) => matchesText(item, text))).length;
    const completedTests = texts.filter((text) => comprehensionAttempts.some((item) => matchesText(item, text))).length;

    return (
        <div className="izgara">
            <div className="kart">
                <h3 className="kart-baslik">Merhaba {studentProfile.name} 👋</h3>
                <p className="kart-alt">
                    {texts.length} okuma metnin var · {completedReadings}/{texts.length} okuma ve {completedTests}/{texts.length} anlama testi tamamlandı.
                </p>
                <div className="izgara" style={{ gap: '10px' }}>
                    {texts.flatMap((text) => {
                        const textAnalyses = analyses.filter((item) => matchesText(item, text));
                        const latestReading = textAnalyses[0] ?? null;
                        const textTests = comprehensionAttempts.filter((item) => matchesText(item, text));
                        const bestTest = textTests.reduce(
                            (best, curr) => ((curr.totalScore ?? 0) > (best?.totalScore ?? -1) ? curr : best),
                            null,
                        );

                        return [
                            <button
                                className="gorev gorev-buton"
                                type="button"
                                onClick={() => openTask(text.id, 'okuma')}
                                key={`${text.id}-okuma`}
                            >
                                <span className="gorev-ikon">{latestReading ? '✅' : '📖'}</span>
                                <span style={{ flex: 1 }}>
                                    <h4>{text.title} metnini oku</h4>
                                    <p style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                                        <span className={`etiket ${text.level.toLocaleLowerCase('tr-TR')}`}>{text.level}</span>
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
                            </button>,

                            <button
                                className="gorev gorev-buton"
                                type="button"
                                onClick={() => openTask(text.id, 'anlama')}
                                key={`${text.id}-anlama`}
                            >
                                <span className="gorev-ikon">{bestTest ? '✅' : '❓'}</span>
                                <span style={{ flex: 1 }}>
                                    <h4>{text.title} anlama testini çöz</h4>
                                    <p style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                                        {bestTest ? (
                                            <span className="analiz-durum okundu">
                                                ✓ Tamamlandı · En iyi {Number(bestTest.totalScore ?? 0).toLocaleString('tr-TR')} / {bestTest.maxScore ?? 7}
                                                {textTests.length > 1 ? ` (${textTests.length} deneme)` : ''}
                                            </span>
                                        ) : (
                                            <span>Bu metne özel 7 çoktan seçmeli anlama sorusu</span>
                                        )}
                                    </p>
                                </span>
                            </button>,
                        ];
                    })}
                </div>
            </div>
        </div>
    );
}