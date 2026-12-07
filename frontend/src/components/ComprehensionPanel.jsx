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

export default function ComprehensionPanel({
    selectedText,
    texts = [],
    onSelectText,
    studentProfile,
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

    useEffect(() => {
        setAttempt(null);
        setAnswers({});
        setResult(null);
        setError('');
        setCelebration(null);
        inFlightKey.current = null;
    }, [selectedText.id, studentId]);

    const answeredCount = useMemo(() => attempt?.questions.filter((question) => {
        const answer = answers[question.id];
        return Number.isInteger(answer?.selectedOptionIndex);
    }).length ?? 0, [answers, attempt]);

    const feedback = useMemo(
        () => Object.fromEntries((result?.answers ?? []).map((item) => [item.questionId, item])),
        [result],
    );

    const startAttempt = async () => {
        if (loading) return;
        const idempotencyKey = newKey();
        inFlightKey.current = idempotencyKey;
        setLoading(true);
        setError('');
        setAttempt(null);
        setResult(null);
        setAnswers({});
        setCelebration(null);
        try {
            const generated = await createComprehensionAttempt({ selectedText, studentId, idempotencyKey });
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

    const score = result ? result.totalScore : answeredCount;
    const displayedScore = result && score == null ? '—' : Number(score).toLocaleString('tr-TR');
    const scoreWidth = score == null ? 0 : (Number(score) / 7) * 100;

    return (
        <>
            <CelebrationOverlay celebration={celebration} onClose={closeCelebration} />
            <div className="izgara iki anlama-izgara">
                <div className="kart">
                    <h3 className="kart-baslik">Okuduğunu anlama</h3>
                    <p className="kart-alt">{selectedText.title} metnine göre 7 çoktan seçmeli anlama sorusu.</p>

                    {texts.length > 1 && (
                        <div style={{ marginBottom: '14px' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.9rem' }}>
                                <span>Test çözmek istediğin okuma metni</span>
                                <select
                                    value={String(selectedText.id)}
                                    disabled={loading || submitting}
                                    onChange={(event) => {
                                        const chosen = texts.find((t) => String(t.id) === event.target.value);
                                        if (chosen) onSelectText?.(chosen.id);
                                    }}
                                >
                                    {texts.map((text) => (
                                        <option key={text.id} value={String(text.id)}>
                                            {text.title} ({text.level} · {text.grade})
                                        </option>
                                    ))}
                                </select>
                            </label>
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