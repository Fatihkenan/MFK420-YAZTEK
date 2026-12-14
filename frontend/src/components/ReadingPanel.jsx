import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useAudioRecorder from '../hooks/useAudioRecorder';
import { analyzeReading } from '../services/readingAnalysisApi';
import ReadingMetrics from './ReadingMetrics';
import CelebrationOverlay from './CelebrationOverlay';

const emptyStats = (mentorNote) => ({
    hasAnalysis: false,
    accuracy: null,
    speed: null,
    pause: null,
    repeat: null,
    error: null,
    restart: null,
    uncertain: null,
    mentorNote,
});

const splitText = (content) => {
    const parts = content.match(/[^.!?]+[.!?]?/g) ?? [content];
    return parts.map((part) => part.trim().split(/\s+/).filter(Boolean)).filter((part) => part.length);
};

const statusClass = {
    correct: 'okundu',
    error: 'hata',
    missing: 'hata',
    repeat: 'tekrar',
    pause: 'duraksama',
    uncertain: 'belirsiz',
};

const statusLabel = {
    correct: 'Doğru',
    error: 'Yanlış',
    missing: 'Atlandı',
    repeat: 'Tekrar',
    pause: 'Uzun duraksama',
    uncertain: 'Emin değil',
};

const speakWord = (word) => {
    if (!window.speechSynthesis || !word) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = 'tr-TR';
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
};

function MicrophoneIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
        </svg>
    );
}

export default function ReadingPanel({
    selectedText,
    studentProfile,
    studentMentorNote,
    studentPracticeWords = [],
    onAnalysisComplete,
    onNavigate,
}) {
    const activeMentorNote = studentMentorNote || selectedText.mentorNote;
    const firstName = studentProfile?.name?.trim().split(/\s+/)[0] || '';
    const sentences = useMemo(() => splitText(selectedText.content), [selectedText]);
    const flatWords = useMemo(() => sentences.flat(), [sentences]);
    const offsets = useMemo(
        () => sentences.map((_, index) => sentences.slice(0, index).reduce((sum, sentence) => sum + sentence.length, 0)),
        [sentences],
    );
    const combinedFocusWords = useMemo(() => {
        const seen = new Set();
        const list = [];
        for (const rawWord of [...(studentPracticeWords ?? []), ...(selectedText.focusWords ?? [])]) {
            const clean = String(rawWord ?? '').trim();
            if (!clean) continue;
            const key = clean.toLocaleLowerCase('tr-TR');
            if (seen.has(key)) continue;
            seen.add(key);
            list.push(clean);
        }
        return list;
    }, [selectedText.focusWords, studentPracticeWords]);

    const [phase, setPhase] = useState('idle');
    const [message, setMessage] = useState('');
    const [consent, setConsent] = useState(false);
    const [wordResults, setWordResults] = useState(() => Array(flatWords.length).fill(null));
    const [stats, setStats] = useState(() => emptyStats(activeMentorNote));
    const [analysisWarnings, setAnalysisWarnings] = useState([]);
    const [analysisDetails, setAnalysisDetails] = useState(null);
    const [celebration, setCelebration] = useState(null);
    const requestControllerRef = useRef(null);

    const closeCelebration = useCallback(() => setCelebration(null), []);

    const submitRecording = useCallback(async (blob) => {
        if (!blob.size) {
            setPhase('error');
            setMessage('Tarayıcı boş bir kayıt üretti; analiz yapılmadı.');
            return;
        }
        setPhase('analyzing');
        setMessage('');
        const controller = new AbortController();
        requestControllerRef.current = controller;
        try {
            const analysis = await analyzeReading({
                blob,
                referenceText: selectedText.content,
                textId: selectedText.id,
                studentId: studentProfile?.id,
                consent,
                signal: controller.signal,
            });
            const results = Array(flatWords.length).fill(null);
            analysis.words.forEach((word) => {
                if (Number.isInteger(word.index) && word.index >= 0 && word.index < results.length) results[word.index] = word;
            });
            setWordResults(results);
            setStats({
                hasAnalysis: true,
                accuracy: analysis.accuracyPercent,
                speed: analysis.correctWordsPerMinute,
                pause: analysis.counts.pauses,
                repeat: analysis.counts.repeats,
                error: analysis.counts.errors + analysis.counts.missing + (analysis.counts.extra ?? 0),
                restart: analysis.counts.wordLevelReturns == null && analysis.counts.sentenceLevelReturns == null
                    ? null
                    : (analysis.counts.wordLevelReturns ?? 0) + (analysis.counts.sentenceLevelReturns ?? 0),
                uncertain: analysis.counts.uncertain,
                mentorNote: activeMentorNote,
            });
            setAnalysisWarnings(analysis.warnings ?? []);
            setAnalysisDetails({
                transcript: analysis.transcript,
                referenceLanguage: analysis.referenceLanguage,
                recordingBoundary: analysis.recordingBoundary,
                extraWords: analysis.extraWords ?? [],
                words: analysis.words,
            });
            setPhase('done');

            if (typeof analysis.accuracyPercent === 'number') {
                const roundedAcc = Math.round(analysis.accuracyPercent);
                const speedText = analysis.correctWordsPerMinute != null
                    ? ` · ${Math.round(analysis.correctWordsPerMinute)} kel/dk`
                    : '';

                if (analysis.accuracyPercent >= 96) {
                    setCelebration({
                        tier: 'gold',
                        emoji: '🏆',
                        title: firstName ? `Süpersin ${firstName}!` : 'Süper Okuyucu!',
                        subtitle: 'Metni bağımsız düzeyde, neredeyse hiç hata yapmadan okudun!',
                        badge: `Doğruluk %${roundedAcc}${speedText}`,
                    });
                } else if (analysis.accuracyPercent >= 90) {
                    setCelebration({
                        tier: 'silver',
                        emoji: '🌟',
                        title: firstName ? `Harika Gidiyorsun ${firstName}!` : 'Harika Okuma!',
                        subtitle: 'Okuma akıcılığın çok iyi, böyle devam et!',
                        badge: `Doğruluk %${roundedAcc}${speedText}`,
                    });
                }
            }

            onAnalysisComplete?.();
        } catch (error) {
            if (error.name === 'AbortError') return;
            setPhase('error');
            setMessage(error.message || 'Ses analizi tamamlanamadı.');
            setWordResults(Array(flatWords.length).fill(null));
            setStats(emptyStats(activeMentorNote));
            setAnalysisDetails(null);
        } finally {
            requestControllerRef.current = null;
        }
    }, [activeMentorNote, consent, firstName, flatWords.length, onAnalysisComplete, selectedText, studentProfile?.id]);

    const {
        isRecording,
        waveHeights,
        recorderError,
        startRecording,
        stopRecording,
    } = useAudioRecorder(submitRecording);

    useEffect(() => {
        requestControllerRef.current?.abort();
        setPhase('idle');
        setMessage('');
        setWordResults(Array(flatWords.length).fill(null));
        setStats(emptyStats(activeMentorNote));
        setAnalysisWarnings([]);
        setAnalysisDetails(null);
        setCelebration(null);
    }, [activeMentorNote, flatWords.length, selectedText.id]);

    useEffect(() => {
        if (recorderError) {
            setPhase('error');
            setMessage(recorderError);
        }
    }, [recorderError]);

    useEffect(() => () => requestControllerRef.current?.abort(), []);

    const start = async () => {
        if (!consent) {
            setPhase('error');
            setMessage('Kayda başlamadan önce ses işleme iznini onayla.');
            return;
        }
        setCelebration(null);
        setWordResults(Array(flatWords.length).fill(null));
        setStats(emptyStats(activeMentorNote));
        setAnalysisWarnings([]);
        setAnalysisDetails(null);
        try {
            await startRecording();
            setPhase('recording');
            setMessage('');
        } catch {
            // Hook exposes the user-facing error without fabricating analysis.
        }
    };

    const stop = () => {
        setPhase('analyzing');
        stopRecording();
    };

    const info = phase === 'error'
        ? ['Analiz tamamlanamadı', message]
        : phase === 'done'
            ? ['Analiz tamamlandı', stats.uncertain ? `${stats.uncertain} kelime düşük güven nedeniyle tekrar dinlenmeli.` : 'Sonuçlar gerçek kayıt ve ASR kanıtından üretildi.']
            : phase === 'analyzing'
                ? ['Kayıt çözümleniyor…', 'Kelime sonuçları model tamamlandıktan sonra gösterilecek.']
                : isRecording
                    ? ['Dinliyorum…', 'Metni kendi hızında oku. Bitirdiğinde analiz için mikrofona yeniden dokun.']
                    : ['Hazır olduğunda başla', 'İzni onayla, mikrofona dokun ve metni yüksek sesle oku. Analiz kayıt bitince yapılır.'];

    return (
        <>
            <CelebrationOverlay celebration={celebration} onClose={closeCelebration} />
            <div className="izgara iki okuma-izgara">
                <div>
                    <div className="okuma-sahne">
                        <div className="metin-ust">
                            <h2>{selectedText.title}</h2>
                            <span className={`etiket ${selectedText.level.toLocaleLowerCase('tr-TR')}`}>{selectedText.level} · {selectedText.grade}</span>
                            <span className="cumle-sayac"><b>{sentences.length}</b> cümle</span>
                        </div>
                        <div className="serit" id="serit" aria-live="polite">
                            {sentences.map((sentence, sentenceIndex) => (
                                <div className="cumle" key={`${selectedText.id}-${sentenceIndex}`}>
                                    {sentence.map((word, wordIndex) => {
                                        const globalIndex = offsets[sentenceIndex] + wordIndex;
                                        const result = wordResults[globalIndex];
                                        const confidence = result?.confidence == null ? '' : ` Güven: %${Math.round(result.confidence * 100)}.`;
                                        const comparison = result
                                            ? `Beklenen: ${result.reference}. Algılanan: ${result.recognized ?? 'kanıt yok'}.`
                                            : '';
                                        return (
                                            <Fragment key={`${word}-${wordIndex}`}>
                                                <span
                                                    className={`kelime ${result ? statusClass[result.status] ?? 'belirsiz' : ''}`}
                                                    data-c={sentenceIndex}
                                                    data-k={wordIndex}
                                                    data-status={result?.status ?? 'pending'}
                                                    title={result ? `${comparison} ${result.evidence}${confidence}` : undefined}
                                                >
                                                    {word}
                                                </span>{' '}
                                            </Fragment>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                        <div>
                            <div className="sure-serit" id="sureSerit" aria-label="Kelime okuma süreleri">
                                {flatWords.map((word, index) => {
                                    const result = wordResults[index];
                                    const barClass = result?.status === 'error' || result?.status === 'missing'
                                        ? 'kotu'
                                        : result?.status === 'repeat'
                                            ? 'tekrar'
                                            : result?.status === 'pause'
                                                ? 'uzun'
                                                : result?.status === 'correct'
                                                    ? 'ok'
                                                    : '';
                                    const duration = result?.effectiveDurationSeconds ?? result?.durationSeconds;
                                    return <div className={`sure-cubuk ${barClass}`} style={{ height: duration == null ? '6px' : `${Math.min(42, Math.max(7, Math.round(duration * 15)))}px` }} title={result?.evidence ?? word} key={`${word}-${index}`} />;
                                })}
                            </div>
                            <div className="sure-aciklama">
                                <span>Her çubuk gerçek kelime/sessizlik süresidir</span>
                                <span><b className="renk-dogru">■</b> doğrulandı</span>
                                <span><b className="renk-duraksama">■</b> uzun duraksama</span>
                                <span><b className="renk-tekrar">■</b> tekrar</span>
                                <span><b className="renk-hata">■</b> hata/eksik</span>
                            </div>
                        </div>
                        <div className="kayit-alani">
                            <button
                                className={`mikrofon ${isRecording ? 'kayitta' : ''}`}
                                id="mikBtn"
                                type="button"
                                disabled={phase === 'analyzing'}
                                aria-label={isRecording ? 'Okumayı bitir ve analiz et' : 'Okumayı kaydet'}
                                onClick={isRecording ? stop : start}
                            >
                                <MicrophoneIcon />
                            </button>
                            <div className="dalga" id="dalga" aria-hidden="true">
                                {waveHeights.map((height, index) => <i style={{ height: `${height}px`, background: isRecording ? 'var(--indigo)' : 'var(--cizgi)' }} key={index} />)}
                            </div>
                            <div className="kayit-bilgi" id="kayitBilgi" aria-live="polite"><strong>{info[0]}</strong>{info[1]}</div>
                        </div>
                        {phase === 'done' && (
                            <div className="buton-sira" style={{ marginTop: '12px' }}>
                                <button className="buton birincil" type="button" onClick={() => onNavigate?.('anlama')}>
                                    Bu metnin anlama testini çöz
                                </button>
                                <button className="buton ikincil" type="button" onClick={() => onNavigate?.('karne')}>
                                    Karnemi gör
                                </button>
                            </div>
                        )}
                        <label className="kayit-izin">
                            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                            <span>Sesimin yalnızca bu okuma analizi için işlenmesine izin veriyorum. Ham kayıt analizden sonra silinir.</span>
                        </label>
                        {analysisWarnings.length > 0 && <p className="analiz-uyari">{analysisWarnings.join(' ')}</p>}
                        {analysisDetails && (
                            <details className="analiz-ayrinti">
                                <summary>Beklenen ve algılanan kelimeleri incele</summary>
                                <p><strong>Model transkripti:</strong> {analysisDetails.transcript || 'Kelime algılanmadı'}</p>
                                <p>
                                    <strong>Kayıt sınırları:</strong>{' '}
                                    başlangıç sessizliği {analysisDetails.recordingBoundary?.leadingSilenceSeconds ?? '—'} sn ·
                                    {' '}bitiş sessizliği {analysisDetails.recordingBoundary?.trailingSilenceSeconds ?? '—'} sn
                                </p>
                                <div className="analiz-tablo-kabuk">
                                    <table className="analiz-tablo">
                                        <thead><tr><th>Beklenen</th><th>Modelin algıladığı</th><th>Durum</th><th>Güven / zaman</th></tr></thead>
                                        <tbody>
                                            {analysisDetails.words.map((word) => (
                                                <tr key={word.index}>
                                                    <td>{word.reference}</td>
                                                    <td>{word.recognized ?? '—'}</td>
                                                    <td><span className={`analiz-durum ${statusClass[word.status] ?? 'belirsiz'}`}>{statusLabel[word.status] ?? word.status}</span></td>
                                                    <td>{word.confidence == null ? '—' : `%${Math.round(word.confidence * 100)} · ${word.startSeconds}–${word.endSeconds} sn`}</td>
                                                </tr>
                                            ))}
                                            {analysisDetails.extraWords.map((word, index) => (
                                                <tr key={`extra-${index}`}>
                                                    <td>—</td>
                                                    <td>{word.recognized}</td>
                                                    <td><span className="analiz-durum hata">{word.status === 'uncertain' ? 'Emin değil' : 'Fazladan'}</span></td>
                                                    <td>%{Math.round(word.confidence * 100)} · {word.startSeconds}–{word.endSeconds} sn</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </details>
                        )}
                    </div>
                    <div className="blok-ara" />
                    <div className="kart">
                        <h3 className="kart-baslik">Bu metinde dikkat edeceğin kelimeler</h3>
                        <p className="kart-alt">Öğretmenin ekledi · Doğru okunuşunu dinlemek için ▶ butonuna dokun</p>
                        {combinedFocusWords.length === 0 ? (
                            <p className="bos-durum">Bu metin için henüz özel dikkat kelimesi eklenmedi.</p>
                        ) : (
                            <div className="cip-sira">
                                {combinedFocusWords.map((word, index) => (
                                    <span className={`cip ${index < 2 ? 'duraksama' : ''}`} key={word}>
                                        <span className="cip-metin">{word}</span>{' '}
                                        <button
                                            type="button"
                                            title="Doğru okunuşunu dinle"
                                            aria-label={`${word} kelimesinin doğru okunuşunu dinle`}
                                            onClick={() => speakWord(word)}
                                        >▶</button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                <ReadingMetrics stats={stats} />
            </div>
        </>
    );
}
