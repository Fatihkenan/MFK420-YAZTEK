import { useEffect, useMemo, useRef, useState } from 'react';
import { extractReadingTextFromImage } from '../services/ocrApi';
import { printStudentReport } from '../utils/printReport';
import { pickNextTemplate, textTemplateLibrary } from '../data/textTemplates';

const emptyStudent = { name: '', className: '3-B', age: '9' };
const emptyText = { title: '', level: 'Orta', grade: '3. sınıf', content: '', focusWords: '', mentorNote: '' };
const emptyList = [];
const templateLevels = ['Kolay', 'Orta', 'Zor'];

const skillLabels = {
    main_idea: 'Ana fikir',
    key_detail: 'Önemli bilgi',
    cause_effect: 'Neden-sonuç',
    inference: 'Çıkarım',
    character_event_relationship: 'Karakter / olay',
    context_meaning: 'Bağlamdan anlam',
    general_evaluation: 'Genel değerlendirme',
};

const formatDate = (isoDate) => {
    if (!isoDate) return '—';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'short',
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

const classifyLevel = (accuracy) => {
    if (accuracy >= 96) return { label: 'Bağımsız', className: 'bagimsiz' };
    if (accuracy >= 90) return { label: 'Öğretimsel', className: 'ogretimsel' };
    return { label: 'Destek', className: 'destek' };
};

const parseRawAnalysis = (rawJson) => {
    if (!rawJson) return null;
    try {
        return typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    } catch {
        return null;
    }
};

const extractErrorItems = (parsedRaw) => {
    if (!parsedRaw) return [];
    const items = [];
    for (const word of parsedRaw.words ?? []) {
        if (word.status === 'correct') continue;
        if (word.status === 'error') {
            items.push({
                key: `w-${word.index}`,
                type: 'Yanlış',
                detail: <><code>{word.reference}</code> → <code>{word.recognized ?? 'algılanmadı'}</code></>,
            });
        } else if (word.status === 'missing') {
            items.push({
                key: `w-${word.index}`,
                type: 'Eksik',
                detail: <><code>{word.reference}</code> atlandı</>,
            });
        } else if (word.status === 'repeat') {
            items.push({
                key: `w-${word.index}`,
                type: 'Tekrar',
                detail: <><code>{word.reference}</code> tekrar edildi</>,
            });
        } else if (word.status === 'pause') {
            const ms = Math.round((word.effectiveDurationSeconds ?? word.durationSeconds ?? 0) * 1000);
            items.push({
                key: `w-${word.index}`,
                type: 'Süre',
                detail: <><code>{word.reference}</code> {ms > 0 ? `${ms} ms sürdü` : 'uzun duraksama'}</>,
            });
        } else if (word.status === 'uncertain') {
            items.push({
                key: `w-${word.index}`,
                type: 'Belirsiz',
                detail: <><code>{word.reference}</code> düşük güven ({word.recognized ?? 'belirsiz'})</>,
            });
        }
    }
    for (const [idx, extra] of (parsedRaw.extraWords ?? []).entries()) {
        items.push({
            key: `extra-${idx}`,
            type: 'Fazladan',
            detail: <><code>{extra.recognized}</code> fazladan okundu</>,
        });
    }
    return items.slice(0, 10);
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

export default function MentorPanel({
    texts,
    students,
    onAddText,
    onDeleteText,
    onAddStudent,
    onDeleteStudent,
    onResetStudentPin,
    onUpdateStudentNote,
    onUpdateAssignedTexts,
    onAssignText,
    onUpdatePracticeWords,
}) {
    const [selectedId, setSelectedId] = useState(students[0]?.id ?? '');
    const [selectedAnalysisId, setSelectedAnalysisId] = useState(null);
    const [detailTab, setDetailTab] = useState('okuma');
    const [studentForm, setStudentForm] = useState(emptyStudent);
    const [textForm, setTextForm] = useState(emptyText);
    const [templateCursors, setTemplateCursors] = useState({ Kolay: 0, Orta: 0, Zor: 0 });
    const [noteDraft, setNoteDraft] = useState('');
    const [activeTool, setActiveTool] = useState(null);
    const [assignedDraft, setAssignedDraft] = useState([]);
    const [assignmentMode, setAssignmentMode] = useState('students');
    const [assignmentTextId, setAssignmentTextId] = useState('');
    const [assignmentStudentIds, setAssignmentStudentIds] = useState([]);
    const [assignmentClass, setAssignmentClass] = useState('');
    const [assignmentFeedback, setAssignmentFeedback] = useState(null);
    const [wordInput, setWordInput] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);

    // OCR durumları
    const [ocrLoading, setOcrLoading] = useState(false);
    const [ocrResult, setOcrResult] = useState(null);
    const [ocrError, setOcrError] = useState('');
    const [ocrPreviewUrl, setOcrPreviewUrl] = useState('');
    const ocrInputRef = useRef(null);

    const selected = students.find((student) => student.id === selectedId);
    const studentAnalyses = selected?.analyses ?? emptyList;
    const studentTests = selected?.comprehensionAttempts ?? emptyList;
    const assignmentClasses = [...new Set(students.map((student) => student.className))].sort();
    const selectedAssignmentStudents = students.filter((student) => assignmentStudentIds.includes(student.id));
    const assignmentClassSize = students.filter((student) => student.className === assignmentClass).length;
    const assignmentTargetCount = assignmentMode === 'students'
        ? selectedAssignmentStudents.length
        : assignmentClassSize;
    const canAssignText = assignmentTargetCount > 0 && texts.some((text) => String(text.id) === assignmentTextId);

    useEffect(() => {
        if (!selected && students[0]) setSelectedId(students[0].id);
    }, [selected, students]);

    useEffect(() => {
        setNoteDraft(selected?.note ?? '');
        setWordInput('');
        setActiveTool(null);
        setDetailTab('okuma');
    }, [selected?.id, selected?.note]);

    useEffect(() => {
        setAssignedDraft(selected?.assignedTextIds ?? []);
    }, [selected?.id, selected?.assignedTextIds]);

    useEffect(() => {
        if (!studentAnalyses.some((item) => item.id === selectedAnalysisId)) {
            setSelectedAnalysisId(studentAnalyses[0]?.id ?? null);
        }
    }, [selected?.id, studentAnalyses, selectedAnalysisId]);

    useEffect(() => () => {
        if (ocrPreviewUrl) URL.revokeObjectURL(ocrPreviewUrl);
    }, [ocrPreviewUrl]);

    const activeAnalysisIndex = useMemo(() => {
        const idx = studentAnalyses.findIndex((item) => item.id === selectedAnalysisId);
        return idx >= 0 ? idx : 0;
    }, [studentAnalyses, selectedAnalysisId]);

    const activeAnalysis = studentAnalyses[activeAnalysisIndex] ?? null;

    const activeErrorItems = useMemo(
        () => extractErrorItems(parseRawAnalysis(activeAnalysis?.rawResultJson)),
        [activeAnalysis?.rawResultJson],
    );

    const progressStats = useMemo(() => {
        const recent = [...studentAnalyses].slice(0, 8).reverse();
        const speeds = recent.map((item) => Math.round(item.correctWordsPerMinute ?? 0));
        const accuracies = recent.map((item) => Math.round(item.accuracyPercent ?? 0));
        const maxSpeed = Math.max(100, ...speeds);
        const toY = (val) => Math.round(138 - ((val / maxSpeed) * 110));
        const points = speeds.map((speed, index) => {
            const x = speeds.length === 1 ? 150 : Math.round(18 + (index * (264 / (speeds.length - 1))));
            return { x, y: toY(speed), speed, accuracy: accuracies[index] };
        });

        const avgAccuracy = studentAnalyses.length
            ? Math.round(studentAnalyses.reduce((s, a) => s + (a.accuracyPercent ?? 0), 0) / studentAnalyses.length)
            : 0;
        const avgSpeed = studentAnalyses.length
            ? Math.round(studentAnalyses.reduce((s, a) => s + (a.correctWordsPerMinute ?? 0), 0) / studentAnalyses.length)
            : 0;
        const bestSpeed = speeds.length ? Math.max(...speeds) : 0;

        const skillTotals = new Map();
        for (const attempt of studentTests) {
            for (const skill of attempt.skills ?? []) {
                const entry = skillTotals.get(skill.skill) ?? { score: 0, max: 0 };
                entry.score += Number(skill.score ?? 0);
                entry.max += Number(skill.maximum ?? 1);
                skillTotals.set(skill.skill, entry);
            }
        }
        const skillMastery = Array.from(skillTotals.entries()).map(([skill, data]) => ({
            skill,
            label: skillLabels[skill] ?? skill,
            score: data.score,
            max: data.max,
            percent: data.max > 0 ? Math.round((data.score / data.max) * 100) : 0,
        }));

        return {
            points,
            polyline: points.map((p) => `${p.x},${p.y}`).join(' '),
            targetY: toY(95),
            firstSpeed: speeds[0] ?? 0,
            lastSpeed: speeds[speeds.length - 1] ?? 0,
            avgAccuracy,
            avgSpeed,
            bestSpeed,
            skillMastery,
        };
    }, [studentAnalyses, studentTests]);

    const displayedAccuracy = activeAnalysis
        ? Math.round(activeAnalysis.accuracyPercent ?? 0)
        : (selected?.accuracy ?? 0);
    const displayedSpeed = activeAnalysis
        ? Math.round(activeAnalysis.correctWordsPerMinute ?? 0)
        : (selected?.speed ?? 0);
    const activeLevel = activeAnalysis ? classifyLevel(displayedAccuracy) : null;

    const goOlderAnalysis = () => {
        if (activeAnalysisIndex < studentAnalyses.length - 1) {
            setSelectedAnalysisId(studentAnalyses[activeAnalysisIndex + 1].id);
        }
    };

    const goNewerAnalysis = () => {
        if (activeAnalysisIndex > 0) {
            setSelectedAnalysisId(studentAnalyses[activeAnalysisIndex - 1].id);
        }
    };

    const clearOcrPreview = () => {
        if (ocrPreviewUrl) URL.revokeObjectURL(ocrPreviewUrl);
        setOcrPreviewUrl('');
        setOcrResult(null);
        setOcrError('');
        if (ocrInputRef.current) ocrInputRef.current.value = '';
    };

    const handleOcrFileChange = async (event) => {
        const file = event.target.files?.[0];
        if (!file) return;

        if (ocrPreviewUrl) URL.revokeObjectURL(ocrPreviewUrl);
        setOcrPreviewUrl(URL.createObjectURL(file));
        setOcrLoading(true);
        setOcrError('');
        setOcrResult(null);

        try {
            const extracted = await extractReadingTextFromImage(file);
            setOcrResult(extracted);
            setTextForm((current) => ({
                ...current,
                title: extracted.title || current.title,
                level: extracted.level || current.level,
                grade: extracted.grade || current.grade,
                content: extracted.content || current.content,
                focusWords: Array.isArray(extracted.focusWords)
                    ? extracted.focusWords.join(', ')
                    : current.focusWords,
            }));
            setNotice('Fotoğraftaki metin okundu ve forma aktarıldı. Kontrol edip "Metni kaydet" butonuna basabilirsin.');
        } catch (error) {
            setOcrError(error.message || 'Fotoğraftan metin çıkarılamadı.');
        } finally {
            setOcrLoading(false);
        }
    };

    const generateTemplateForLevel = (level) => {
        clearOcrPreview();
        const cursor = templateCursors[level] ?? 0;
        const chosen = pickNextTemplate(level, textForm.title, texts, cursor);
        setTemplateCursors((prev) => ({ ...prev, [level]: cursor + 1 }));
        setTextForm({
            title: chosen.title,
            level: chosen.level,
            grade: chosen.grade,
            content: chosen.content,
            focusWords: chosen.focusWords,
            mentorNote: chosen.mentorNote,
        });
        setNotice(`“${chosen.title}” (${chosen.level}) metni önerildi. Farklı bir metin için tekrar tıklayabilir veya düzenleyip kaydedebilirsin.`);
    };

    const addStudent = async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
            const created = await onAddStudent({ ...studentForm, age: Number(studentForm.age) });
            setSelectedId(created.id);
            setStudentForm(emptyStudent);
            setNotice(`“${created.name}” kaydedildi. Öğrencinin giriş kodu (PIN): ${created.loginPin}`);
        } catch (error) {
            setNotice(`Öğrenci eklenemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const handleResetPin = async () => {
        if (!selected || !onResetStudentPin) return;
        setBusy(true);
        try {
            const updated = await onResetStudentPin(selected.id);
            setNotice(`${selected.name} için yeni giriş kodu (PIN): ${updated.loginPin}`);
        } catch (error) {
            setNotice(`Giriş kodu yenilenemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const removeStudent = async (student) => {
        if (!onDeleteStudent) return;
        if (!window.confirm(`“${student.name}” öğrencisini silmek istediğine emin misin?`)) return;
        setBusy(true);
        try {
            await onDeleteStudent(student.id);
            setNotice(`“${student.name}” öğrencisi silindi.`);
        } catch (error) {
            setNotice(`Öğrenci silinemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const saveMentorNote = async () => {
        if (!selected || !onUpdateStudentNote) return;
        setBusy(true);
        try {
            await onUpdateStudentNote(selected.id, noteDraft.trim());
            setNotice(`${selected.name} için mentör notu kaydedildi.`);
        } catch (error) {
            setNotice(`Not kaydedilemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const toggleAssignedId = (textId) => {
        const numericId = Number(textId);
        setAssignedDraft((current) => (
            current.includes(numericId)
                ? current.filter((id) => id !== numericId)
                : [...current, numericId]
        ));
    };

    const saveAssignedTexts = async (idsToSave = assignedDraft) => {
        if (!selected || !onUpdateAssignedTexts) return;
        setBusy(true);
        try {
            await onUpdateAssignedTexts(selected.id, idsToSave);
            setNotice(
                idsToSave.length > 0
                    ? `${selected.name} için ${idsToSave.length} metin atandı.`
                    : `${selected.name} için tüm metinler görünür yapıldı.`,
            );
            setActiveTool(null);
        } catch (error) {
            setNotice(`Metin ataması kaydedilemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const toggleAssignmentStudent = (studentId) => {
        setAssignmentStudentIds((current) => (
            current.includes(studentId)
                ? current.filter((id) => id !== studentId)
                : [...current, studentId]
        ));
    };

    const submitAssignment = async () => {
        if (!canAssignText || busy) return;
        setBusy(true);
        setAssignmentFeedback(null);
        const targets = assignmentMode === 'students'
            ? { studentIds: selectedAssignmentStudents.map((student) => student.id) }
            : { className: assignmentClass };

        try {
            const count = await onAssignText({ textId: Number(assignmentTextId), ...targets });
            setAssignmentFeedback({ message: `Metin ${count} öğrenciye atandı.` });
        } catch (error) {
            setAssignmentFeedback({
                error: true,
                message: error instanceof TypeError
                    ? 'Sunucuya ulaşılamadı. Lütfen tekrar deneyin.'
                    : `Metin ataması kaydedilemedi. ${error.message}`,
            });
        } finally {
            setBusy(false);
        }
    };

    const addPracticeWords = async () => {
        if (!selected || !onUpdatePracticeWords) return;
        const incoming = wordInput.split(',').map((w) => w.trim()).filter(Boolean);
        if (incoming.length === 0) return;
        const merged = Array.from(new Set([...(selected.practiceWords ?? []), ...incoming]));
        setBusy(true);
        try {
            await onUpdatePracticeWords(selected.id, merged);
            setWordInput('');
            setNotice(`${selected.name} için tekrar kelimeleri kaydedildi.`);
        } catch (error) {
            setNotice(`Kelimeler kaydedilemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const removePracticeWord = async (wordToRemove) => {
        if (!selected || !onUpdatePracticeWords) return;
        const remaining = (selected.practiceWords ?? []).filter(
            (w) => w.toLocaleLowerCase('tr-TR') !== wordToRemove.toLocaleLowerCase('tr-TR'),
        );
        setBusy(true);
        try {
            await onUpdatePracticeWords(selected.id, remaining);
            setNotice(`“${wordToRemove}” tekrar listesinden kaldırıldı.`);
        } catch (error) {
            setNotice(`Kelime kaldırılamadı: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const addText = async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
            await onAddText({
                ...textForm,
                focusWords: textForm.focusWords.split(',').map((word) => word.trim()).filter(Boolean),
                mentorNote: textForm.mentorNote || 'Acele etme, nokta gördüğünde bir nefes al.',
            });
            setTextForm(emptyText);
            clearOcrPreview();
            setNotice('Metin veritabanına kaydedildi ve öğrencinin Görevlerim ekranına eklendi.');
        } catch (error) {
            setNotice(`Metin kaydedilemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    const deleteText = async (text) => {
        if (texts.length <= 1) {
            setNotice('Okuma ekranının çalışması için en az bir metin kalmalıdır.');
            return;
        }
        if (!window.confirm(`“${text.title}” metnini silmek istediğine emin misin?`)) return;
        setBusy(true);
        try {
            if (await onDeleteText(text.id)) setNotice(`“${text.title}” metni veritabanından silindi.`);
        } catch (error) {
            setNotice(`Metin silinemedi: ${error.message}`);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="izgara iki" aria-label="Mentör paneli">
            {/* SOL SÜTUN: Öğrenci Listesi + Öğrenci Oluştur + Metin Yönetimi (OCR + Metin Önerici) */}
            <div className="izgara yan-kolon">
                <div className="kart">
                    <h3 className="kart-baslik">Öğrenciler · {students.length} kayıt</h3>
                    <p className="kart-alt">Bir öğrenci seç, sağdaki panel güncellensin.</p>
                    {students.length > 0 && (
                        <div className="ogrenci-baslik gizle-mobil">
                            <span className="mini-etiket">Öğrenci</span>
                            <span className="mini-etiket">Doğruluk</span>
                            <span className="mini-etiket">Hız</span>
                            <span className="mini-etiket">Düzey</span>
                        </div>
                    )}
                    {students.map((student) => (
                        <button
                            className="ogrenci-satir"
                            type="button"
                            aria-current={selectedId === student.id}
                            onClick={() => setSelectedId(student.id)}
                            key={student.id}
                        >
                            <span className="ogrenci-ad">
                                {student.name}
                                <small>{student.className} · Son okuma: {student.last}</small>
                            </span>
                            <span className="gizle-mobil">
                                <span className="mini-olcek">
                                    <i style={{ width: `${student.accuracy}%`, background: student.accuracyColor }} />
                                </span>
                            </span>
                            <span className="gizle-mobil">
                                <span className="mini-olcek">
                                    <i style={{ width: `${Math.min(100, (student.speed / 140) * 100)}%`, background: 'var(--indigo)' }} />
                                </span>
                            </span>
                            <span className={`durum ${student.levelClass}`}>{student.level}</span>
                        </button>
                    ))}
                    {students.length === 0 && (
                        <p className="bos-durum">Henüz öğrenci yok. Aşağıdaki formdan ilk öğrencini oluştur.</p>
                    )}
                    <p className="aciklama">
                        Düzey eşikleri Akyol (2011) ölçütlerine göre hesaplanır: %96–100 bağımsız, %90–95 öğretimsel, %90 altı destek gerektirir.
                    </p>
                </div>

                <form className="kart yonetim-formu" onSubmit={addStudent}>
                    <h3 className="kart-baslik">Öğrenci oluştur</h3>
                    <p className="kart-alt">Listeye yalnızca senin eklediğin öğrenciler gelir.</p>
                    <label>
                        Ad soyad
                        <input required value={studentForm.name} onChange={(event) => setStudentForm({ ...studentForm, name: event.target.value })} />
                    </label>
                    <div className="form-satir">
                        <label>
                            Sınıf
                            <input required value={studentForm.className} onChange={(event) => setStudentForm({ ...studentForm, className: event.target.value })} />
                        </label>
                        <label>
                            Yaş
                            <input required min="5" max="18" type="number" value={studentForm.age} onChange={(event) => setStudentForm({ ...studentForm, age: event.target.value })} />
                        </label>
                    </div>
                    <button className="buton birincil" type="submit" disabled={busy}>Öğrenciyi ekle</button>
                </form>

                <form className="kart yonetim-formu" onSubmit={addText}>
                    <h3 className="kart-baslik">Okuma metni oluştur</h3>
                    <p className="kart-alt">
                        Metni elle yazabilir, aşağıdan seviyeye göre farklı metin önerebilir veya fotoğraf yükleyebilirsin. Toplam {texts.length} metin var.
                    </p>

                    {/* OCR Fotoğraf Yükleme Alanı */}
                    <div
                        style={{
                            padding: '12px',
                            borderRadius: '12px',
                            border: '1.5px dashed var(--cizgi, #C8D6EE)',
                            background: 'var(--yuzey-2, #F6F8FD)',
                            display: 'grid',
                            gap: '8px',
                        }}
                    >
                        <input
                            ref={ocrInputRef}
                            type="file"
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={handleOcrFileChange}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                            <button
                                className="buton ikincil"
                                type="button"
                                disabled={ocrLoading || busy}
                                onClick={() => ocrInputRef.current?.click()}
                            >
                                {ocrLoading ? 'Fotoğraf okunuyor…' : '📷 Fotoğraftan Metin Aktar'}
                            </button>
                            {ocrPreviewUrl && !ocrLoading && (
                                <button className="metin-sil" type="button" onClick={clearOcrPreview}>
                                    Görseli temizle
                                </button>
                            )}
                        </div>

                        {ocrLoading && (
                            <p className="kart-alt" style={{ margin: 0 }} role="status">
                                EasyOCR metni çıkarıyor… İlk kullanımda model yüklendiği için 15–30 saniye sürebilir.
                            </p>
                        )}

                        {ocrError && (
                            <p className="anlama-hata" style={{ margin: 0 }} role="alert">{ocrError}</p>
                        )}

                        {ocrPreviewUrl && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <img
                                    src={ocrPreviewUrl}
                                    alt="Yüklenen metin fotoğrafı önizlemesi"
                                    style={{
                                        width: '72px',
                                        height: '72px',
                                        objectFit: 'cover',
                                        borderRadius: '8px',
                                        border: '1px solid var(--cizgi, #D7E0F0)',
                                    }}
                                />
                                {ocrResult && (
                                    <div style={{ fontSize: '0.84rem', display: 'grid', gap: '4px' }}>
                                        <span className="analiz-durum okundu">
                                            ✓ {ocrResult.wordCount} kelime okundu · Güven %{Math.round((ocrResult.confidence ?? 0) * 100)}
                                        </span>
                                        <small style={{ color: 'var(--soluk)' }}>
                                            Form alanları dolduruldu; aşağıdan kontrol edip kaydedebilirsin.
                                        </small>
                                    </div>
                                )}
                            </div>
                        )}

                        {ocrResult?.warnings?.length > 0 && (
                            <p className="analiz-uyari" style={{ margin: 0 }}>
                                {ocrResult.warnings.join(' ')}
                            </p>
                        )}
                    </div>

                    {/* Her Tıklamada Yeni Metin Öneren Seviye Butonları */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                        <small style={{ color: 'var(--murekkep-2)', fontWeight: 700 }}>Hazır metin öner:</small>
                        {templateLevels.map((level) => (
                            <button
                                key={level}
                                type="button"
                                className="buton ikincil"
                                disabled={busy || ocrLoading}
                                style={{ padding: '5px 12px', fontSize: '0.8rem' }}
                                title={`${level} düzeyde yeni bir metin getir (${textTemplateLibrary[level].length} metin havuzu)`}
                                onClick={() => generateTemplateForLevel(level)}
                            >
                                🎲 {level}
                            </button>
                        ))}
                    </div>

                    <label>
                        Başlık
                        <input required value={textForm.title} onChange={(event) => setTextForm({ ...textForm, title: event.target.value })} />
                    </label>
                    <div className="form-satir">
                        <label>
                            Düzey
                            <select value={textForm.level} onChange={(event) => setTextForm({ ...textForm, level: event.target.value })}>
                                <option>Kolay</option>
                                <option>Orta</option>
                                <option>Zor</option>
                            </select>
                        </label>
                        <label>
                            Sınıf
                            <input required value={textForm.grade} onChange={(event) => setTextForm({ ...textForm, grade: event.target.value })} />
                        </label>
                    </div>
                    <label>
                        Metin
                        <textarea
                            required
                            className="not-alani"
                            value={textForm.content}
                            onChange={(event) => setTextForm({ ...textForm, content: event.target.value })}
                            placeholder="Cümleleri nokta ile ayırarak yaz, şablon öner veya fotoğraf yükle…"
                        />
                    </label>
                    <label>
                        Dikkat edilecek kelimeler
                        <input
                            value={textForm.focusWords}
                            onChange={(event) => setTextForm({ ...textForm, focusWords: event.target.value })}
                            placeholder="virgülle, ayır"
                        />
                    </label>
                    <label>
                        Mentör notu
                        <textarea
                            className="not-alani kisa"
                            value={textForm.mentorNote}
                            onChange={(event) => setTextForm({ ...textForm, mentorNote: event.target.value })}
                        />
                    </label>
                    <button className="buton birincil" type="submit" disabled={busy || ocrLoading}>Metni kaydet</button>

                    <div className="metin-yonetim-listesi" aria-label="Kayıtlı okuma metinleri">
                        <h4>Kayıtlı metinler ({texts.length})</h4>
                        <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'grid', gap: '8px', paddingRight: '4px' }}>
                            {texts.map((text) => (
                                <div className="metin-yonetim-satiri" key={text.id}>
                                    <span>
                                        <strong>{text.title}</strong>
                                        <small>{text.level} · {text.grade}</small>
                                    </span>
                                    <button
                                        className="metin-sil"
                                        type="button"
                                        disabled={busy || texts.length <= 1}
                                        aria-label={`${text.title} metnini sil`}
                                        title={texts.length <= 1 ? 'En az bir okuma metni kalmalıdır' : 'Metni sil'}
                                        onClick={() => deleteText(text)}
                                    >
                                        Sil
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                </form>
            </div>

            {/* SAĞ SÜTUN: Seçili Öğrenci Performansı (3 Sekmeli) + PDF Karne + Geri Bildirim */}
            <div className="izgara yan-kolon">
                {notice && (
                    <div className="kart" style={{ padding: '12px 16px' }} role="status">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <span className="form-bildirim" style={{ margin: 0 }}>{notice}</span>
                            <button
                                type="button"
                                className="metin-sil"
                                aria-label="Bildirimi kapat"
                                onClick={() => setNotice('')}
                            >
                                ×
                            </button>
                        </div>
                    </div>
                )}

                {selected ? (
                    <>
                        <div className="kart">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                                <h3 className="kart-baslik" style={{ margin: 0 }}>{selected.name}</h3>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <button
                                        className="buton ikincil"
                                        type="button"
                                        style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                                        onClick={() => printStudentReport({
                                            student: selected,
                                            analyses: studentAnalyses,
                                            comprehensionAttempts: studentTests,
                                            texts,
                                        })}
                                    >
                                        🖨️ PDF / Yazdır
                                    </button>
                                    <button
                                        className="metin-sil"
                                        type="button"
                                        disabled={busy}
                                        onClick={() => removeStudent(selected)}
                                    >
                                        Öğrenciyi sil
                                    </button>
                                </div>
                            </div>

                            <p className="kart-alt">
                                {selected.className} · {selected.age} yaş · {selected.sessionCount ?? 0} oturum ·{' '}
                                {selected.assignedTextIds?.length ? `${selected.assignedTextIds.length} özel metin` : 'Tüm metinler açık'}
                            </p>

                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    flexWrap: 'wrap',
                                    gap: '8px',
                                    marginBottom: '12px',
                                    padding: '7px 10px',
                                    borderRadius: '10px',
                                    background: 'var(--yuzey-2, #F4F7FC)',
                                    fontSize: '0.84rem',
                                }}
                            >
                                <span>
                                    🔑 Öğrenci giriş kodu (PIN): <strong style={{ letterSpacing: '0.12em' }}>{selected.loginPin || '1234'}</strong>
                                </span>
                                <button
                                    type="button"
                                    className="buton ikincil"
                                    disabled={busy}
                                    style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                                    onClick={handleResetPin}
                                >
                                    Kodu yenile
                                </button>
                            </div>

                            <div className="izgara dort mini-aralik">
                                <dl className="metrik"><dt>Doğruluk</dt><dd>{displayedAccuracy}<small>%</small></dd></dl>
                                <dl className="metrik"><dt>Hız</dt><dd>{displayedSpeed}</dd></dl>
                                <dl className="metrik"><dt>Anlama</dt><dd>{selected.comprehension ?? 0}<small>/7</small></dd></dl>
                                <dl className="metrik"><dt>Oturum</dt><dd>{selected.sessionCount ?? 0}</dd></dl>
                            </div>

                            <p className="ogrenci-notu">{selected.note}</p>

                            {/* 3 Sekmeli Geçiş Çubuğu */}
                            <div
                                role="tablist"
                                aria-label="Öğrenci performans sekmeleri"
                                style={{
                                    display: 'flex',
                                    gap: '6px',
                                    marginTop: '14px',
                                    paddingTop: '12px',
                                    borderTop: '1px solid var(--cizgi, #E3EAF6)',
                                }}
                            >
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={detailTab === 'okuma'}
                                    className={detailTab === 'okuma' ? 'buton birincil' : 'buton ikincil'}
                                    style={{ flex: 1, padding: '8px 10px', fontSize: '0.84rem' }}
                                    onClick={() => setDetailTab('okuma')}
                                >
                                    Okuma ({studentAnalyses.length})
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={detailTab === 'anlama'}
                                    className={detailTab === 'anlama' ? 'buton birincil' : 'buton ikincil'}
                                    style={{ flex: 1, padding: '8px 10px', fontSize: '0.84rem' }}
                                    onClick={() => setDetailTab('anlama')}
                                >
                                    Testler ({studentTests.length})
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={detailTab === 'gelisim'}
                                    className={detailTab === 'gelisim' ? 'buton birincil' : 'buton ikincil'}
                                    style={{ flex: 1, padding: '8px 10px', fontSize: '0.84rem' }}
                                    onClick={() => setDetailTab('gelisim')}
                                >
                                    Gelişim
                                </button>
                            </div>

                            {/* SEKME 1: Okuma Geçmişi ve Seçili Okuma Ayrıntısı */}
                            {detailTab === 'okuma' && (
                                <div style={{ marginTop: '12px' }}>
                                    {!activeAnalysis ? (
                                        <p className="bos-durum">Bu öğrencinin henüz tamamlanmış okuma oturumu yok.</p>
                                    ) : (
                                        <>
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    flexWrap: 'wrap',
                                                    gap: '8px',
                                                    padding: '8px 10px',
                                                    borderRadius: '10px',
                                                    background: 'var(--yuzey-2, #F4F7FC)',
                                                }}
                                            >
                                                <span style={{ fontSize: '0.86rem' }}>
                                                    <strong>{resolveTextTitle(activeAnalysis, texts)}</strong>{' '}
                                                    · {formatDate(activeAnalysis.createdAt)} · {formatDuration(activeAnalysis.durationSeconds)}{' '}
                                                    {activeLevel && (
                                                        <span className={`durum ${activeLevel.className}`} style={{ marginLeft: '6px' }}>
                                                            {activeLevel.label}
                                                        </span>
                                                    )}
                                                </span>
                                                {studentAnalyses.length > 1 && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                        <button
                                                            className="buton ikincil"
                                                            type="button"
                                                            style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                                                            disabled={activeAnalysisIndex >= studentAnalyses.length - 1}
                                                            onClick={goOlderAnalysis}
                                                        >
                                                            ← Eski
                                                        </button>
                                                        <small style={{ color: 'var(--soluk)' }}>
                                                            {studentAnalyses.length - activeAnalysisIndex} / {studentAnalyses.length}
                                                        </small>
                                                        <button
                                                            className="buton ikincil"
                                                            type="button"
                                                            style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                                                            disabled={activeAnalysisIndex <= 0}
                                                            onClick={goNewerAnalysis}
                                                        >
                                                            Yeni →
                                                        </button>
                                                    </div>
                                                )}
                                            </div>

                                            <p className="kart-alt" style={{ marginTop: '10px', marginBottom: '6px' }}>
                                                Doğru: <b>{activeAnalysis.correctCount ?? 0}</b> · Yanlış: <b>{activeAnalysis.errorCount ?? 0}</b> · Eksik: <b>{activeAnalysis.missingCount ?? 0}</b> · Duraksama: <b>{activeAnalysis.pauseCount ?? 0}</b> · Tekrar: <b>{activeAnalysis.repeatCount ?? 0}</b>
                                            </p>

                                            {activeErrorItems.length === 0 ? (
                                                <p className="kart-alt" style={{ margin: '4px 0' }}>Bu okumada belirgin kelime hatası tespit edilmedi.</p>
                                            ) : (
                                                <div style={{ maxHeight: '170px', overflowY: 'auto', paddingRight: '4px' }}>
                                                    {activeErrorItems.map((item) => (
                                                        <div className="hata-satir" key={item.key}>
                                                            <span className="hata-tur">{item.type}</span>
                                                            <span>{item.detail}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}

                                            {activeAnalysis.transcript && (
                                                <details className="analiz-ayrinti" style={{ marginTop: '8px' }}>
                                                    <summary>Model transkriptini gör</summary>
                                                    <p style={{ margin: '6px 0 0' }}>{activeAnalysis.transcript}</p>
                                                </details>
                                            )}

                                            {studentAnalyses.length > 1 && (
                                                <div className="metin-yonetim-listesi" style={{ marginTop: '12px' }}>
                                                    <h4>Tüm okumalar</h4>
                                                    <div style={{ maxHeight: '190px', overflowY: 'auto', display: 'grid', gap: '8px', paddingRight: '4px' }}>
                                                        {studentAnalyses.slice(0, 12).map((item) => {
                                                            const isSelected = activeAnalysis?.id === item.id;
                                                            return (
                                                                <div className="metin-yonetim-satiri" key={item.id}>
                                                                    <span>
                                                                        <strong>{resolveTextTitle(item, texts)}</strong>
                                                                        <small>
                                                                            {formatDate(item.createdAt)} · %{Math.round(item.accuracyPercent ?? 0)} · {Math.round(item.correctWordsPerMinute ?? 0)} kel/dk · Hata {item.errorCount ?? 0}
                                                                        </small>
                                                                    </span>
                                                                    <button
                                                                        className={isSelected ? 'buton birincil' : 'buton ikincil'}
                                                                        type="button"
                                                                        style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                                                                        onClick={() => setSelectedAnalysisId(item.id)}
                                                                    >
                                                                        {isSelected ? 'Seçili' : 'İncele'}
                                                                    </button>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {/* SEKME 2: Anlama Testleri */}
                            {detailTab === 'anlama' && (
                                <div style={{ marginTop: '12px' }}>
                                    {studentTests.length === 0 ? (
                                        <p className="bos-durum">Bu öğrencinin henüz tamamlanmış anlama testi yok.</p>
                                    ) : (
                                        <div style={{ maxHeight: '360px', overflowY: 'auto', display: 'grid', gap: '8px', paddingRight: '4px' }}>
                                            {studentTests.slice(0, 10).map((attempt) => (
                                                <div
                                                    className="metin-yonetim-satiri"
                                                    key={attempt.id}
                                                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}
                                                >
                                                    <span style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                                        <strong>{attempt.textTitle || 'Okuma metni'}</strong>
                                                        <small>
                                                            {formatDate(attempt.submittedAt || attempt.createdAt)} ·{' '}
                                                            <b>{Number(attempt.totalScore ?? 0).toLocaleString('tr-TR')} / {attempt.maxScore ?? 7}</b>
                                                        </small>
                                                    </span>
                                                    {attempt.skills?.length > 0 && (
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                                                            {attempt.skills.map((skill) => {
                                                                const label = skillLabels[skill.skill] ?? skill.skill;
                                                                const max = skill.maximum || 1;
                                                                const isCorrect = Number(skill.score) >= max;
                                                                const isPartial = !isCorrect && Number(skill.score) > 0;
                                                                const statusCss = isCorrect ? 'okundu' : isPartial ? 'duraksama' : 'hata';
                                                                const mark = isCorrect ? '✓' : isPartial ? '≈' : '✗';
                                                                return (
                                                                    <span className={`analiz-durum ${statusCss}`} key={`${attempt.id}-${skill.skill}`}>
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
                            )}

                            {/* SEKME 3: Gelişim Grafiği ve Beceri Başarısı */}
                            {detailTab === 'gelisim' && (
                                <div style={{ marginTop: '12px', display: 'grid', gap: '12px' }}>
                                    {studentAnalyses.length === 0 ? (
                                        <p className="bos-durum">Gelişim grafiği için en az bir okuma kaydı gereklidir.</p>
                                    ) : (
                                        <>
                                            <p className="kart-alt" style={{ margin: 0 }}>
                                                Ort. doğruluk: <b>%{progressStats.avgAccuracy}</b> · Ort. hız: <b>{progressStats.avgSpeed} kel/dk</b> · En yüksek hız: <b>{progressStats.bestSpeed} kel/dk</b>
                                            </p>
                                            <svg
                                                className="grafik"
                                                viewBox="0 0 300 160"
                                                role="img"
                                                aria-label={`${selected.name} son ${progressStats.points.length} okuma hız gelişimi`}
                                            >
                                                <line x1="0" y1={progressStats.targetY} x2="300" y2={progressStats.targetY} stroke="#D7E0F0" strokeDasharray="4 4" />
                                                <text x="4" y={Math.max(12, progressStats.targetY - 5)} fontSize="9" fill="#5A6788" fontFamily="Figtree">hedef 95</text>
                                                {progressStats.points.length > 1 && (
                                                    <polyline
                                                        points={progressStats.polyline}
                                                        fill="none"
                                                        stroke="#3B36D9"
                                                        strokeWidth="3"
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                    />
                                                )}
                                                {progressStats.points.map((point, index) => (
                                                    <g key={index}>
                                                        <circle
                                                            cx={point.x}
                                                            cy={point.y}
                                                            r={index === progressStats.points.length - 1 ? 5 : 3.5}
                                                            fill="#3B36D9"
                                                        />
                                                        <text
                                                            x={point.x}
                                                            y={Math.max(12, point.y - 8)}
                                                            textAnchor="middle"
                                                            fontSize="9.5"
                                                            fill="#131F45"
                                                            fontFamily="JetBrains Mono"
                                                            fontWeight="600"
                                                        >
                                                            {point.speed}
                                                        </text>
                                                    </g>
                                                ))}
                                                <text x="4" y="154" fontSize="9" fill="#5A6788" fontFamily="Figtree">
                                                    İlk: {progressStats.firstSpeed} kel/dk · Son: {progressStats.lastSpeed} kel/dk
                                                </text>
                                            </svg>
                                        </>
                                    )}

                                    {progressStats.skillMastery.length > 0 && (
                                        <div className="beceri-ozeti" style={{ marginTop: 0 }}>
                                            <h4 className="mini-baslik">Anlama becerileri genel başarısı</h4>
                                            <div style={{ display: 'grid', gap: '8px' }}>
                                                {progressStats.skillMastery.map((item) => (
                                                    <div key={item.skill}>
                                                        <div className="beceri-satir" style={{ padding: '2px 0' }}>
                                                            <span>{item.label}</span>
                                                            <b>%{item.percent} ({Number(item.score).toLocaleString('tr-TR')}/{item.max})</b>
                                                        </div>
                                                        <div className="olcek" style={{ height: '6px', marginTop: '3px' }}>
                                                            <i
                                                                style={{
                                                                    width: `${item.percent}%`,
                                                                    background: item.percent >= 75 ? '#16A34A' : item.percent >= 50 ? '#D97706' : '#DC2626',
                                                                }}
                                                            />
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="kart">
                            <h3 className="kart-baslik">Geri bildirim yaz</h3>
                            <p className="kart-alt">Öğrencinin okuma ekranında görünür</p>
                            <textarea
                                className="not-alani"
                                value={noteDraft}
                                onChange={(event) => setNoteDraft(event.target.value)}
                                placeholder={`${selected.name.split(' ')[0]}’e bir not bırak…`}
                                aria-label="Mentör geri bildirimi"
                            />
                            <div className="buton-sira">
                                <button className="buton birincil" type="button" disabled={busy} onClick={saveMentorNote}>Notu gönder</button>
                                <button
                                    className="buton ikincil"
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setActiveTool((current) => (current === 'assign' ? null : 'assign'))}
                                >
                                    Metin ata
                                </button>
                                <button
                                    className="buton ikincil"
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setActiveTool((current) => (current === 'words' ? null : 'words'))}
                                >
                                    Tekrar kelimesi ekle
                                </button>
                            </div>

                            {activeTool === 'assign' && (
                                <div className="metin-yonetim-listesi" style={{ marginTop: '14px' }}>
                                    <div className="buton-sira" role="group" aria-label="Atama türü" style={{ marginTop: 0 }}>
                                        <button
                                            className={`buton ${assignmentMode === 'students' ? 'birincil' : 'ikincil'}`}
                                            type="button"
                                            aria-pressed={assignmentMode === 'students'}
                                            disabled={busy}
                                            onClick={() => { setAssignmentMode('students'); setAssignmentFeedback(null); }}
                                        >
                                            Öğrenci bazlı atama
                                        </button>
                                        <button
                                            className={`buton ${assignmentMode === 'class' ? 'birincil' : 'ikincil'}`}
                                            type="button"
                                            aria-pressed={assignmentMode === 'class'}
                                            disabled={busy}
                                            onClick={() => { setAssignmentMode('class'); setAssignmentFeedback(null); }}
                                        >
                                            Sınıf bazlı atama
                                        </button>
                                    </div>
                                    <div className="yonetim-formu">
                                        <label>
                                            Atanacak metin
                                            <select value={assignmentTextId} disabled={busy} onChange={(event) => setAssignmentTextId(event.target.value)}>
                                                <option value="">Metin seçin</option>
                                                {texts.map((text) => <option key={text.id} value={text.id}>{text.title}</option>)}
                                            </select>
                                        </label>
                                        {assignmentMode === 'class' && (
                                            <label>
                                                Sınıf
                                                <select value={assignmentClass} disabled={busy} onChange={(event) => setAssignmentClass(event.target.value)}>
                                                    <option value="">Sınıf seçin</option>
                                                    {assignmentClasses.map((className) => <option key={className}>{className}</option>)}
                                                </select>
                                            </label>
                                        )}
                                    </div>
                                    {assignmentMode === 'students' && (
                                        <>
                                            <label className="atama-secimi">
                                                <input
                                                    type="checkbox"
                                                    checked={assignmentTargetCount === students.length}
                                                    ref={(input) => {
                                                        if (input) input.indeterminate = assignmentTargetCount > 0 && assignmentTargetCount < students.length;
                                                    }}
                                                    disabled={busy}
                                                    onChange={(event) => setAssignmentStudentIds(event.target.checked ? students.map((student) => student.id) : [])}
                                                />
                                                Tümünü seç / seçimi kaldır
                                            </label>
                                            <div className="atama-ogrencileri" role="group" aria-label="Atanacak öğrenciler">
                                                {students.map((student) => (
                                                    <label className="atama-secimi" key={student.id}>
                                                        <input
                                                            type="checkbox"
                                                            checked={assignmentStudentIds.includes(student.id)}
                                                            disabled={busy}
                                                            onChange={() => toggleAssignmentStudent(student.id)}
                                                        />
                                                        {student.name} · {student.className}
                                                    </label>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                    <p className="kart-alt" aria-live="polite">
                                        {assignmentMode === 'students' ? 'Seçilen öğrenci sayısı' : 'Sınıftaki öğrenci sayısı'} · {assignmentTargetCount}
                                    </p>
                                    <div className="buton-sira" style={{ marginTop: 0 }}>
                                        <button className="buton birincil" type="button" disabled={!canAssignText || busy} onClick={submitAssignment}>
                                            Metni ata
                                        </button>
                                    </div>
                                    {assignmentFeedback && (
                                        <p className={assignmentFeedback.error ? 'analiz-uyari' : 'form-bildirim'} role={assignmentFeedback.error ? 'alert' : 'status'}>
                                            {assignmentFeedback.message}
                                        </p>
                                    )}
                                    {assignmentMode === 'students' && (
                                        <details>
                                            <summary>{selected.name} için mevcut atamaları düzenle</summary>
                                            {texts.map((text) => (
                                                <label key={text.id} className="atama-secimi">
                                                    <input
                                                        type="checkbox"
                                                        checked={assignedDraft.includes(Number(text.id))}
                                                        disabled={busy}
                                                        onChange={() => toggleAssignedId(text.id)}
                                                    />
                                                    <span><strong>{text.title}</strong> ({text.level} · {text.grade})</span>
                                                </label>
                                            ))}
                                            <div className="buton-sira" style={{ marginTop: '10px' }}>
                                                <button className="buton birincil" type="button" disabled={busy || assignedDraft.length === 0} onClick={() => saveAssignedTexts(assignedDraft)}>
                                                    Atamaları kaydet
                                                </button>
                                                <button className="buton ikincil" type="button" disabled={busy} onClick={() => saveAssignedTexts([])}>
                                                    Kısıtlamayı kaldır (hepsi açık)
                                                </button>
                                            </div>
                                        </details>
                                    )}
                                </div>
                            )}

                            {activeTool === 'words' && (
                                <div className="metin-yonetim-listesi" style={{ marginTop: '14px' }}>
                                    <h4>{selected.name} için tekrar kelimeleri</h4>
                                    <div className="cip-sira" style={{ marginBottom: '10px' }}>
                                        {(selected.practiceWords ?? []).length === 0 ? (
                                            <span className="kart-alt">Henüz özel tekrar kelimesi eklenmedi.</span>
                                        ) : (
                                            selected.practiceWords.map((word) => (
                                                <span className="cip duraksama" key={word}>
                                                    <span className="cip-metin">{word}</span>{' '}
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        title="Kelimeyi kaldır"
                                                        aria-label={`${word} kelimesini kaldır`}
                                                        onClick={() => removePracticeWord(word)}
                                                    >
                                                        ×
                                                    </button>
                                                </span>
                                            ))
                                        )}
                                    </div>
                                    <div className="form-satir">
                                        <input
                                            value={wordInput}
                                            onChange={(event) => setWordInput(event.target.value)}
                                            placeholder="sincap, palamut (virgülle ayır)"
                                            aria-label="Eklenecek tekrar kelimeleri"
                                        />
                                        <button className="buton birincil" type="button" disabled={busy} onClick={addPracticeWords}>
                                            Kelime ekle
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </>
                ) : (
                    <div className="kart bos-durum">Öğrenci ayrıntılarını görmek için önce bir öğrenci oluştur.</div>
                )}
            </div>
        </section>
    );
}
