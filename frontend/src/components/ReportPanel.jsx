import { useEffect, useMemo, useState } from 'react';
import { printStudentReport } from '../utils/printReport';

const skillLabels = {
    main_idea: 'Ana fikir',
    key_detail: 'Önemli bilgi',
    cause_effect: 'Neden-sonuç',
    inference: 'Çıkarım',
    character_event_relationship: 'Karakter / olay',
    context_meaning: 'Bağlamdan anlam',
    general_evaluation: 'Genel değerlendirme',
};

const parseRawAnalysis = (rawJson) => {
    if (!rawJson) return null;
    try {
        return typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    } catch {
        return null;
    }
};

const formatDate = (isoDate) => {
    if (!isoDate) return '—';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const formatDuration = (seconds) => {
    const total = Math.max(0, Math.round(seconds ?? 0));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return mins > 0 ? `${mins} dk ${secs} sn` : `${secs} sn`;
};

const levelNoteFor = (accuracy) => {
    if (accuracy >= 96) return 'Bağımsız düzey';
    if (accuracy >= 90) return 'Öğretimsel düzey';
    return 'Destek gerektirir';
};

const speedNoteFor = (speed) => {
    if (speed >= 80) return 'Norm içinde';
    if (speed >= 50) return 'Gelişiyor';
    return 'Başlangıç hızı';
};

const speakWord = (word) => {
    if (!window.speechSynthesis || !word) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = 'tr-TR';
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
};

const resolveTextTitle = (analysis, texts) => {
    const matched = texts.find(
        (t) => (analysis.readingTextId != null && String(t.id) === String(analysis.readingTextId))
            || String(t.id) === String(analysis.textKey),
    );
    if (matched) return matched.title;
    const snippet = (analysis.referenceText || '').split(/\s+/).slice(0, 4).join(' ');
    return snippet ? `${snippet}…` : 'Okuma metni';
};

function ComprehensionHistoryCard({ attempts }) {
    return (
        <div className="kart">
            <h3 className="kart-baslik">Geçmiş anlama testlerin ({attempts.length})</h3>
            <p className="kart-alt">Her testte hangi becerilerde doğru (✓) veya yanlış (✗) yaptığının özeti.</p>
            {attempts.length === 0 ? (
                <p className="bos-durum">Henüz tamamlanmış bir anlama testin bulunmuyor.</p>
            ) : (
                <div className="metin-yonetim-listesi">
                    {attempts.slice(0, 8).map((attempt) => (
                        <div
                            className="metin-yonetim-satiri"
                            key={attempt.id}
                            style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}
                        >
                            <span style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                                <strong>{attempt.textTitle || 'Okuma metni'}</strong>
                                <small>
                                    {formatDate(attempt.submittedAt || attempt.createdAt)} ·{' '}
                                    <b>{Number(attempt.totalScore ?? 0).toLocaleString('tr-TR')} / {attempt.maxScore ?? 7}</b>
                                </small>
                            </span>
                            {attempt.skills?.length > 0 && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                    {attempt.skills.map((skill) => {
                                        const label = skillLabels[skill.skill] ?? skill.skill;
                                        const max = skill.maximum || 1;
                                        const isCorrect = Number(skill.score) >= max;
                                        const isPartial = !isCorrect && Number(skill.score) > 0;
                                        const statusCss = isCorrect ? 'okundu' : isPartial ? 'duraksama' : 'hata';
                                        const mark = isCorrect ? '✓' : isPartial ? '≈' : '✗';
                                        return (
                                            <span
                                                className={`analiz-durum ${statusCss}`}
                                                key={`${attempt.id}-${skill.skill}`}
                                                title={`${label}: ${isCorrect ? 'Doğru' : isPartial ? 'Kısmen doğru' : 'Yanlış'}`}
                                            >
                                                {label} {mark}
                                            </span>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export default function ReportPanel({
    studentProfile,
    studentMentorNote,
    analyses = [],
    comprehensionAttempts = [],
    texts = [],
    onSelectText,
    onNavigate,
}) {
    const [selectedId, setSelectedId] = useState(analyses[0]?.id ?? null);

    useEffect(() => {
        if (!analyses.some((item) => item.id === selectedId)) {
            setSelectedId(analyses[0]?.id ?? null);
        }
    }, [analyses, selectedId]);

    const activeAnalysis = analyses.find((item) => item.id === selectedId) ?? analyses[0] ?? null;
    const parsedRaw = useMemo(() => parseRawAnalysis(activeAnalysis?.rawResultJson), [activeAnalysis?.rawResultJson]);

    const errorItems = useMemo(() => {
        if (!parsedRaw) return [];
        const items = [];
        for (const word of parsedRaw.words ?? []) {
            if (word.status === 'correct') continue;
            if (word.status === 'error') {
                items.push({
                    key: `w-${word.index}`,
                    type: 'Yanlış',
                    word: word.reference,
                    detail: (
                        <>
                            <code>{word.reference}</code> → <code>{word.recognized ?? 'algılanmadı'}</code>
                        </>
                    ),
                });
            } else if (word.status === 'missing') {
                items.push({
                    key: `w-${word.index}`,
                    type: 'Eksik',
                    word: word.reference,
                    detail: (
                        <>
                            <code>{word.reference}</code> kelimesi atlandı
                        </>
                    ),
                });
            } else if (word.status === 'repeat') {
                items.push({
                    key: `w-${word.index}`,
                    type: 'Tekrar',
                    word: word.reference,
                    detail: (
                        <>
                            <code>{word.reference}</code> kelimesi tekrar edildi
                        </>
                    ),
                });
            } else if (word.status === 'pause') {
                const ms = Math.round((word.effectiveDurationSeconds ?? word.durationSeconds ?? 0) * 1000);
                items.push({
                    key: `w-${word.index}`,
                    type: 'Süre',
                    word: word.reference,
                    detail: (
                        <>
                            <code>{word.reference}</code> {ms > 0 ? `${ms} ms ile uzun sürdü` : 'uzun duraksamayla okundu'}
                        </>
                    ),
                });
            } else if (word.status === 'uncertain') {
                items.push({
                    key: `w-${word.index}`,
                    type: 'Belirsiz',
                    word: word.reference,
                    detail: (
                        <>
                            <code>{word.reference}</code> düşük güvenle algılandı ({word.recognized ?? 'belirsiz'})
                        </>
                    ),
                });
            }
        }
        for (const [idx, extra] of (parsedRaw.extraWords ?? []).entries()) {
            items.push({
                key: `extra-${idx}`,
                type: 'Fazladan',
                word: extra.recognized,
                detail: (
                    <>
                        <code>{extra.recognized}</code> fazladan okundu
                    </>
                ),
            });
        }
        return items.slice(0, 12);
    }, [parsedRaw]);

    const repeatWords = useMemo(() => {
        const map = new Map();
        for (const analysis of analyses.slice(0, 5)) {
            const raw = parseRawAnalysis(analysis.rawResultJson);
            for (const word of raw?.words ?? []) {
                if (!['error', 'missing', 'pause', 'repeat'].includes(word.status)) continue;
                const clean = String(word.reference ?? '').replace(/[.,!?;:"'()]/g, '').trim();
                if (!clean) continue;
                const key = clean.toLocaleLowerCase('tr-TR');
                if (!map.has(key)) {
                    map.set(key, {
                        word: clean,
                        chipClass: word.status === 'error' || word.status === 'missing' ? 'hata' : 'duraksama',
                    });
                }
            }
        }
        return Array.from(map.values()).slice(0, 10);
    }, [analyses]);

    const chartData = useMemo(() => {
        const recent = [...analyses].slice(0, 8).reverse();
        const speeds = recent.map((item) => Math.round(item.correctWordsPerMinute ?? 0));
        const maxVal = Math.max(100, ...speeds);
        const toY = (val) => Math.round(148 - ((val / maxVal) * 120));
        const points = speeds.map((speed, index) => {
            const x = speeds.length === 1 ? 150 : Math.round(18 + (index * (264 / (speeds.length - 1))));
            return { x, y: toY(speed), speed };
        });
        return {
            points,
            polyline: points.map((p) => `${p.x},${p.y}`).join(' '),
            targetY: toY(95),
            firstSpeed: speeds[0] ?? 0,
            lastSpeed: speeds[speeds.length - 1] ?? 0,
        };
    }, [analyses]);

    const hasFirstReading = analyses.length >= 1;
    const hasHighAccuracy = analyses.some((item) => (item.accuracyPercent ?? 0) >= 90);
    const hasMastery = analyses.length >= 3 || analyses.some((item) => (item.accuracyPercent ?? 0) >= 96);

    if (!activeAnalysis) {
        return (
            <div className="izgara" style={{ gap: '16px' }}>
                <div className="kart">
                    <h3 className="kart-baslik">Henüz kayıtlı okuma raporun yok</h3>
                    <p className="kart-alt">
                        İlk okumanı tamamladığında doğruluk oranın, okuma hızın, hata dökümün ve gelişim grafiğin burada otomatik olarak oluşacak.
                    </p>
                    <button className="buton birincil" type="button" onClick={() => onNavigate?.('okuma')}>
                        Okuma ekranına git
                    </button>
                </div>
                {comprehensionAttempts.length > 0 && <ComprehensionHistoryCard attempts={comprehensionAttempts} />}
            </div>
        );
    }

    const accuracy = Math.round(activeAnalysis.accuracyPercent ?? 0);
    const speed = Math.round(activeAnalysis.correctWordsPerMinute ?? 0);
    const totalWords = (activeAnalysis.correctCount ?? 0)
        + (activeAnalysis.errorCount ?? 0)
        + (activeAnalysis.missingCount ?? 0)
        + (activeAnalysis.uncertainCount ?? 0);

    const latestComprehension = comprehensionAttempts[0];
    const comprehensionValue = latestComprehension?.totalScore != null
        ? Number(latestComprehension.totalScore).toLocaleString('tr-TR')
        : '—';
    const comprehensionNote = latestComprehension?.totalScore != null
        ? `${comprehensionAttempts.length} anlama testi · ${latestComprehension.textTitle}`
        : 'Henüz anlama testi çözülmedi';

    const reportMetrics = [
        ['Doğruluk', String(accuracy), ' %', levelNoteFor(accuracy)],
        ['Hız', String(speed), ' k/dk', speedNoteFor(speed)],
        ['Anlama', comprehensionValue, latestComprehension ? ' / 7' : '', comprehensionNote],
        ['Doğru kelime', String(activeAnalysis.correctCount ?? 0), totalWords ? ` / ${totalWords}` : '', `Duraksama: ${activeAnalysis.pauseCount ?? 0} · Tekrar: ${activeAnalysis.repeatCount ?? 0}`],
    ];

    const openTextForReading = (textId) => {
        onSelectText?.(textId);
        onNavigate?.('okuma');
    };

    return (
        <div className="izgara iki">
            <div className="izgara yan-kolon">
                <div className="kart">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                        <h3 className="kart-baslik" style={{ margin: 0 }}>Okuma raporun</h3>
                        <button
                            className="buton ikincil"
                            type="button"
                            style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                            onClick={() => printStudentReport({
                                student: { ...studentProfile, note: studentMentorNote },
                                analyses,
                                comprehensionAttempts,
                                texts,
                            })}
                        >
                            🖨️ PDF / Yazdır
                        </button>
                    </div>
                    <p className="kart-alt">
                        {resolveTextTitle(activeAnalysis, texts)} · {formatDate(activeAnalysis.createdAt)} · {formatDuration(activeAnalysis.durationSeconds)}
                    </p>
                    <div className="izgara dort mini-aralik">
                        {reportMetrics.map(([title, value, suffix, note]) => (
                            <dl className="metrik" key={title}>
                                <dt>{title}</dt>
                                <dd>{value}<small>{suffix}</small></dd>
                                <p className="norm">{note}</p>
                            </dl>
                        ))}
                    </div>
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Hata dökümü</h3>
                    <p className="kart-alt">Seçili okumada kelime seviyesinde otomatik tespit ({errorItems.length} bulgu)</p>
                    {errorItems.length === 0 ? (
                        <p className="bos-durum">Bu okumada belirgin bir hata tespit edilmedi. Harika bir okuma!</p>
                    ) : (
                        errorItems.map((item) => (
                            <div className="hata-satir" key={item.key}>
                                <span className="hata-tur">{item.type}</span>
                                <span>{item.detail}</span>
                                <button className="ses-btn" type="button" onClick={() => speakWord(item.word)}>
                                    ▶ Doğru okunuşu dinle
                                </button>
                            </div>
                        ))
                    )}
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Geçmiş okumaların ({analyses.length})</h3>
                    <p className="kart-alt">İncelemek istediğin okumaya tıkla; üstteki rapor ve hata dökümü güncellensin.</p>
                    <div className="metin-yonetim-listesi">
                        {analyses.slice(0, 10).map((item) => (
                            <div className="metin-yonetim-satiri" key={item.id}>
                                <span>
                                    <strong>{resolveTextTitle(item, texts)}</strong>
                                    <small>
                                        {formatDate(item.createdAt)} · %{Math.round(item.accuracyPercent ?? 0)} · {Math.round(item.correctWordsPerMinute ?? 0)} kel/dk
                                    </small>
                                </span>
                                <button
                                    className={item.id === activeAnalysis.id ? 'buton birincil' : 'buton ikincil'}
                                    type="button"
                                    onClick={() => setSelectedId(item.id)}
                                >
                                    {item.id === activeAnalysis.id ? 'Seçili' : 'İncele'}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>

                <ComprehensionHistoryCard attempts={comprehensionAttempts} />
            </div>

            <div className="izgara yan-kolon">
                <div className="kart">
                    <h3 className="kart-baslik">Gelişimin</h3>
                    <p className="kart-alt">Son {chartData.points.length} okuma · kelime/dk</p>
                    <svg
                        className="grafik"
                        viewBox="0 0 300 170"
                        role="img"
                        aria-label={`Son ${chartData.points.length} okumada okuma hızı ${chartData.firstSpeed} ile ${chartData.lastSpeed} kelime/dk aralığında`}
                    >
                        <line x1="0" y1={chartData.targetY} x2="300" y2={chartData.targetY} stroke="#D7E0F0" strokeDasharray="4 4" />
                        <text x="4" y={Math.max(12, chartData.targetY - 6)} fontSize="9" fill="#5A6788" fontFamily="Figtree">hedef 95</text>
                        {chartData.points.length > 1 && (
                            <polyline
                                points={chartData.polyline}
                                fill="none"
                                stroke="#3B36D9"
                                strokeWidth="3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        )}
                        {chartData.points.map((point, index) => (
                            <circle
                                key={index}
                                cx={point.x}
                                cy={point.y}
                                r={index === chartData.points.length - 1 ? 5 : 3.5}
                                fill="#3B36D9"
                            />
                        ))}
                        {chartData.points.length > 0 && (
                            <text
                                x={Math.min(250, Math.max(10, chartData.points[chartData.points.length - 1].x - 16))}
                                y={Math.max(14, chartData.points[chartData.points.length - 1].y - 10)}
                                fontSize="11"
                                fill="#131F45"
                                fontFamily="JetBrains Mono"
                                fontWeight="600"
                            >
                                {chartData.lastSpeed}
                            </text>
                        )}
                        <text x="4" y="164" fontSize="9" fill="#5A6788" fontFamily="Figtree">
                            İlk: {chartData.firstSpeed} kel/dk
                        </text>
                    </svg>
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Tekrar listen</h3>
                    <p className="kart-alt">Son okumalarında zorlandığın kelimeler (dinlemek için tıkla)</p>
                    {repeatWords.length === 0 ? (
                        <p className="bos-durum">Şu an tekrar etmen gereken bir kelime bulunmuyor.</p>
                    ) : (
                        <div className="cip-sira">
                            {repeatWords.map((item) => (
                                <button
                                    type="button"
                                    className={`cip ${item.chipClass}`}
                                    key={item.word}
                                    onClick={() => speakWord(item.word)}
                                    title="Doğru okunuşunu dinle"
                                >
                                    {item.word} ▶
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Sıradaki metinlerin</h3>
                    <p className="kart-alt">Kayıtlı okuma metinlerinden birini seçip hemen pratik yap</p>
                    <div className="izgara kompakt">
                        {texts.slice(0, 3).map((text) => (
                            <button
                                type="button"
                                className="gorev"
                                key={text.id}
                                onClick={() => openTextForReading(text.id)}
                            >
                                <div className="gorev-ikon">📖</div>
                                <div>
                                    <h4>{text.title}</h4>
                                    <p>
                                        <span className={`etiket ${text.level.toLocaleLowerCase('tr-TR')}`}>{text.level}</span> · {text.grade}
                                    </p>
                                </div>
                            </button>
                        ))}
                    </div>
                </div>

                <div className="kart">
                    <h3 className="kart-baslik">Aferin {studentProfile.name}!</h3>
                    <p className="kart-alt">Toplam {analyses.length} okuma oturumu tamamladın</p>
                    <div className="rozet-sira">
                        <div className={`rozet ${hasFirstReading ? 'kazanildi' : 'kilitli'}`} title="İlk okumanı tamamladın">⭐</div>
                        <div className={`rozet ${hasHighAccuracy ? 'kazanildi' : 'kilitli'}`} title="%90 ve üzeri doğruluk">🏅</div>
                        <div className={`rozet ${hasMastery ? 'kazanildi' : 'kilitli'}`} title="3 oturum veya %96+ bağımsız düzey">🎖️</div>
                    </div>
                </div>
            </div>
        </div>
    );
}