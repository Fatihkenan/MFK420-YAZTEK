import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createComprehensionAttempt, submitComprehensionAttempt } from '../services/comprehensionApi';
import CelebrationOverlay from './CelebrationOverlay';

const skills = {
    main_idea: 'Ana fikir',
    key_detail: 'Önemli bilgi',
    cause_effect: 'Neden-sonuç',
    inference: 'Çıkarım',
    character_event_relationship: 'Karakter / olay ilişkisi',
    context_meaning: 'Bağlamdan anlam',
    general_evaluation: 'Genel değerlendirme',
};
const statuses = { Correct: 'Doğru', Partial: 'Kısmen doğru', Incorrect: 'Yanlış', ReviewRequired: 'Değerlendirilemedi' };
const newKey = () => window.crypto?.randomUUID?.() ?? `00000000-0000-4000-8000-${String(Date.now()).padStart(12, '0').slice(-12)}`;

const matchesText = (record, text) => (
    (record.readingTextId != null && String(record.readingTextId) === String(text.id))
    || String(record.textKey) === String(text.id)
    || (record.textTitle && record.textTitle.trim().toLocaleLowerCase('tr-TR') === text.title.trim().toLocaleLowerCase('tr-TR'))
);

export default function ComprehensionPanel({
    selectedText,
    texts = [],
    onSelectText,
    onNavigate,
    studentProfile,
    analyses = [],
    comprehensionAttempts = [],
    onAttemptSubmitted,
}) {
    const studentId = studentProfile.id;
    const firstName = studentProfile?.name?.trim().split(/\s+/)[0] || '';
    const [attempt, setAttempt] = useState(null);
    const [answers, setAnswers] = useState({});
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [celebration, setCelebration] = useState(null);
    const inFlightKey = useRef(null);

    const closeCelebration = useCallback(() => setCelebration(null), []);

    // Yalnızca öğrencinin en az bir kez okuduğu metinler
    const readTexts = useMemo(
        () => texts.filter((text) => analyses.some((item) => matchesText(item, text))),
        [analyses, texts],
    );

    const activeText = useMemo(() => {
        if (readTexts.length === 0) return null;
        return readTexts.find((text) => String(text.id) === String(selectedText?.id)) ?? readTexts[0];
    }, [readTexts, selectedText?.id]);

    useEffect(() => {
        if (activeText && String(activeText.id) !== String(selectedText?.id)) {
            onSelectText?.(activeText.id);
        }
    }, [activeText, onSelectText, selectedText?.id]);

    useEffect(() => {
        setAttempt(null);
        setAnswers({});
        setResult(null);
        setError('');
        setCelebration(null);
        inFlightKey.current = null;
    }, [activeText?.id, studentId]);

    const answeredCount = useMemo(() => attempt?.questions.filter((question) => {
        const answer = answers[question.id];
        return Number.isInteger(answer?.selectedOptionIndex);
    }).length ?? 0, [answers, attempt]);

    const feedback = useMemo(
        () => Object.fromEntries((result?.answers ?? []).map((item) => [item.questionId, item])),
        [result],
    );

    const bestScoreByTextId = useMemo(() => {
        const map = new Map();
        for (const text of readTexts) {
            const attemptsForText = comprehensionAttempts.filter((item) => matchesText(item, text));
            if (attemptsForText.length === 0) continue;
            const best = attemptsForText.reduce(
                (max, curr) => ((curr.totalScore ?? 0) > (max?.totalScore ?? -1) ? curr : max),
                null,
            );
            if (best) {
                map.set(String(text.id), {
                    score: Number(best.totalScore ?? 0),
                    maxScore: best.maxScore ?? 7,
                });
            }
        }
        return map;
    }, [comprehensionAttempts, readTexts]);

    const startAttempt = async () => {
        if (loading || !activeText) return;
        const idempotencyKey = newKey();
        inFlightKey.current = idempotencyKey;
        setLoading(true);
        setError('');
        setAttempt(null);
        setResult(null);
        setAnswers({});
        setCelebration(null);
        try {
            const generated = await createComprehensionAttempt({ selectedText: activeText, studentId, idempotencyKey });
            if (generated.status !== 'Ready' || generated.questions?.length !== 7) {
                throw new Error(generated.error ?? 'Soru seti henüz hazır değil. Biraz sonra yeniden deneyin.');
            }
            if (inFlightKey.current === idempotencyKey) setAttempt(generated);
        } catch (requestError) {
            if (inFlightKey.current === idempotencyKey) setError(requestError.message);
        } finally {
            if (inFlightKey.current === idempotencyKey) {
                inFlightKey.current = null;
                setLoading(false);
            }
        }
    };

    const choose = (questionId, selectedOptionIndex) => {
        if (!result) setAnswers((current) => ({ ...current, [questionId]: { questionId, selectedOptionIndex, textAnswer: null } }));
    };

    const submit = async () => {
        if (!attempt || answeredCount !== 7 || submitting) return;
        setSubmitting(true);
        setError('');
        try {
            const submitted = await submitComprehensionAttempt({
                attemptId: attempt.id,
                studentId,
                answers: attempt.questions.map((question) => answers[question.id]),
            });
            setResult(submitted);

            if (submitted?.totalScore != null) {
                const total = Number(submitted.totalScore);
                const formatted = total.toLocaleString('tr-TR');
                if (total >= 7) {
                    setCelebration({
                        tier: 'gold',
                        emoji: '🏆',
                        title: firstName ? `Tam İsabet ${firstName}!` : 'Tam İsabet!',
                        subtitle: 'Bütün soruları doğru bildin, metni harika anlamışsın!',
                        badge: '7 / 7 Tam Puan',
                    });
                } else if (total >= 5) {
                    setCelebration({
                        tier: 'silver',
                        emoji: '🎉',
                        title: firstName ? `Harika İş ${firstName}!` : 'Çok İyi İş Çıkardın!',
                        subtitle: 'Anlama testinde yüksek puan aldın, tebrikler!',
                        badge: `${formatted} / 7 Puan`,
                    });
                }
            }

            onAttemptSubmitted?.();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    };

    if (!activeText) {
        return (
            <div className="kart">
                <h3 className="kart-baslik">Okuduğunu anlama</h3>
                <p className="kart-alt">Anlama soruları yalnızca okuduğun metinler için açılır.</p>
                <div className="anlama-baslangic">
                    <p>Henüz tamamladığın bir okuma yok. Önce bir metni sesli oku, ardından bu metnin 7 soruluk anlama testi burada açılacak.</p>
                    <button className="buton birincil" type="button" onClick={() => onNavigate?.('gorevler')}>
                        Görevlerime git
                    </button>
                </div>
            </div>
        );
    }

    const score = result ? result.totalScore : answeredCount;
    const displayedScore = result && score == null ? '—' : Number(score).toLocaleString('tr-TR');
    const scoreWidth = score == null ? 0 : (Number(score) / 7) * 100;

    return (
        <>
            <CelebrationOverlay celebration={celebration} onClose={closeCelebration} />
            <div className="izgara iki anlama-izgara">
                <div className="kart">
                    <h3 className="kart-baslik">Okuduğunu anlama</h3>
                    <p className="kart-alt">{activeText.title} metnine göre 7 çoktan seçmeli anlama sorusu.</p>

                    {readTexts.length > 1 && (
                        <div className="anlama-metin-secim">
                            <div className="anlama-metin-baslik">
                                <span>Okuduğun metinlerden birini seç</span>
                                <small>{readTexts.length} okunmuş metin</small>
                            </div>
                            <div className="anlama-metin-listesi" role="radiogroup" aria-label="Okuduğun metinlerden birini seç">
                                {readTexts.map((text) => {
                                    const isSelected = String(text.id) === String(activeText.id);
                                    const levelLabel = text.level || 'Orta';
                                    const levelClass = levelLabel.toLocaleLowerCase('tr-TR');
                                    const best = bestScoreByTextId.get(String(text.id));

                                    return (
                                        <button
                                            key={text.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={isSelected}
                                            disabled={loading || submitting}
                                            className={`anlama-metin-satir ${isSelected ? 'secili' : ''}`}
                                            onClick={() => {
                                                if (!isSelected) onSelectText?.(text.id);
                                            }}
                                        >
                                            <span className="anlama-metin-nokta" aria-hidden="true" />
                                            <span className="anlama-metin-bilgi">
                                                <strong>{text.title}</strong>
                                                <small>{text.grade}</small>
                                            </span>
                                            <span className="anlama-metin-etiketler">
                                                {best && (
                                                    <span className="analiz-durum okundu">
                                                        ✓ {best.score.toLocaleString('tr-TR')}/{best.maxScore}
                                                    </span>
                                                )}
                                                <span className={`etiket ${levelClass}`}>{levelLabel}</span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {!attempt && !loading && (
                        <div className="anlama-baslangic">
                            <p>Her okuma metni için 7 çoktan seçmeli soru bu metne özel olarak hazırlanır.</p>
                            <button className="buton birincil" type="button" onClick={startAttempt}>7 soruluk testi başlat</button>
                        </div>
                    )}
                    {loading && <p className="anlama-durum" role="status">Metne dayalı test hazırlanıyor…</p>}
                    {error && <p className="anlama-hata" role="alert">{error}</p>}

                    {attempt?.questions.map((question) => {
                        const answer = answers[question.id];
                        const itemFeedback = feedback[question.id];
                        return (
                            <div className="soru" key={question.id}>
                                <div className="soru-ust">
                                    <span className="etiket">{question.order} / 7</span>
                                    <span className="soru-beceri">{skills[question.skill] ?? question.skill}</span>
                                </div>
                                <p>{question.prompt}</p>
                                <div className="secenekler">
                                    {(question.options ?? []).map((option, optionIndex) => {
                                        const chosen = answer?.selectedOptionIndex === optionIndex;
                                        const isCorrect = result && optionIndex === itemFeedback?.correctOptionIndex;
                                        const isWrong = result && chosen && !isCorrect;
                                        return (
                                            <button
                                                className={`secenek ${chosen ? 'secili' : ''} ${isCorrect ? 'dogru' : ''} ${isWrong ? 'yanlis' : ''}`}
                                                type="button"
                                                disabled={Boolean(result)}
                                                aria-pressed={chosen}
                                                onClick={() => choose(question.id, optionIndex)}
                                                key={`${question.id}-${optionIndex}`}
                                            >
                                                {option}
                                            </button>
                                        );
                                    })}
                                </div>
                                {itemFeedback && (
                                    <div className={`soru-geribildirim ${itemFeedback.status}`}>
                                        <strong>{statuses[itemFeedback.status] ?? itemFeedback.status} · {itemFeedback.score} puan</strong>
                                        <span>{itemFeedback.feedback}</span>
                                        <span>{itemFeedback.explanation}</span>
                                        {itemFeedback.evidenceVerified && itemFeedback.evidence && (
                                            <small>Metinden kanıt: “{itemFeedback.evidence}”</small>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}

                    {attempt?.questions.length === 7 && !result && (
                        <div className="buton-sira">
                            <button className="buton birincil" type="button" disabled={answeredCount !== 7 || submitting} onClick={submit}>
                                {submitting ? 'Yanıtlar değerlendiriliyor…' : 'Cevapları gönder'}
                            </button>
                        </div>
                    )}
                    {result && (
                        <div className="buton-sira">
                            <button className="buton ikincil" type="button" onClick={startAttempt}>Yeni test başlat</button>
                        </div>
                    )}
                </div>

                <div className="kart kart-yukari">
                    <h3 className="kart-baslik">Anlama puanın</h3>
                    <p className="kart-alt">{result ? 'Yedi soru üzerinden sonuç' : 'Sorular yanıtlandıkça güncellenir'}</p>
                    <dl className="metrik metrik-ciplak">
                        <dt>{result ? 'Toplam puan' : 'Yanıtlanan soru'}</dt>
                        <dd id="anlamaSkor">{displayedScore}<small> / 7</small></dd>
                        <div className="olcek"><i id="anlamaOlcek" style={{ width: `${scoreWidth}%` }} /></div>
                    </dl>
                    {result?.skills?.length > 0 && (
                        <div className="beceri-ozeti">
                            <h4 className="mini-baslik">Beceri analizi</h4>
                            {result.skills.map((skill) => (
                                <div className="beceri-satir" key={skill.skill}>
                                    <span>{skills[skill.skill] ?? skill.skill}</span>
                                    <b>{skill.score} / {skill.maximum}</b>
                                </div>
                            ))}
                        </div>
                    )}
                    <p className="aciklama">Anlama puanı, okuma hızı ve doğruluğuyla birlikte değerlendirilir. Üçü birden bir sonraki metnin zorluk seviyesini belirler.</p>
                </div>
            </div>
        </>
    );
}