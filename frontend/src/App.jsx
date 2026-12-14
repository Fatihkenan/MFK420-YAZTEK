import { useCallback, useEffect, useMemo, useState } from 'react';
import Header from './components/Header';
import StudentNavigation from './components/StudentNavigation';
import TaskPanel from './components/TaskPanel';
import ReadingPanel from './components/ReadingPanel';
import ComprehensionPanel from './components/ComprehensionPanel';
import ReportPanel from './components/ReportPanel';
import MentorPanel from './components/MentorPanel';
import PortalLogin from './components/PortalLogin';
import { defaultReadingTexts } from './data/prototypeData';
import { getComprehensionAttempts } from './services/comprehensionApi';
import {
    assignReadingText,
    clearAuthToken,
    createReadingText,
    createStudent,
    deleteReadingText,
    deleteStudent,
    getAuthToken,
    getCurrentStudent,
    getReadingAnalyses,
    getReadingTexts,
    getStudents,
    loginMentor,
    loginStudent,
    registerMentor,
    resetStudentPin,
    updateStudentAssignedTexts,
    updateStudentMentorNote,
    updateStudentPracticeWords,
} from './services/yaztekApi';

const studentPanels = {
    gorevler: TaskPanel,
    okuma: ReadingPanel,
    anlama: ComprehensionPanel,
    karne: ReportPanel,
};

const readStored = (key, fallback) => {
    try {
        const value = window.localStorage.getItem(key);
        return value ? JSON.parse(value) : fallback;
    } catch {
        return fallback;
    }
};

const matchesStudent = (record, studentId) => (
    studentId != null && (
        (record.studentId != null && String(record.studentId) === String(studentId))
        || String(record.studentKey) === String(studentId)
    )
);

const classifyReadingLevel = (accuracy) => {
    if (accuracy >= 96) return { level: 'Bağımsız', levelClass: 'bagimsiz', accuracyColor: '#16A34A' };
    if (accuracy >= 90) return { level: 'Öğretimsel', levelClass: 'ogretimsel', accuracyColor: '#D97706' };
    return { level: 'Destek', levelClass: 'destek', accuracyColor: '#DC2626' };
};

const formatShortDate = (isoDate) => {
    if (!isoDate) return 'az önce';
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return 'az önce';
    return date.toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });
};

export default function App() {
    const [role, setRole] = useState(() => (getAuthToken() ? readStored('yaztek-active-role', null) : null));
    const [studentScreen, setStudentScreen] = useState('gorevler');
    const [texts, setTexts] = useState(defaultReadingTexts);
    const [students, setStudents] = useState([]);
    const [analyses, setAnalyses] = useState([]);
    const [comprehensionAttempts, setComprehensionAttempts] = useState([]);
    const [studentProfile, setStudentProfile] = useState(() => (getAuthToken() ? readStored('yaztek-student-profile', null) : null));
    const [mentorProfile, setMentorProfile] = useState(() => (getAuthToken() ? readStored('yaztek-mentor-profile', null) : null));
    const [selectedTextId, setSelectedTextId] = useState(() => readStored('yaztek-selected-text', null));
    const [syncError, setSyncError] = useState('');
    const [authError, setAuthError] = useState('');
    const [authBusy, setAuthBusy] = useState(false);

    const StudentPanel = studentPanels[studentScreen];

    const loadRoleData = useCallback(async (activeRole, activeStudentId = null) => {
        if (!activeRole || !getAuthToken()) return;

        try {
            if (activeRole === 'mentor') {
                const [loadedStudents, loadedTexts, loadedAnalyses, loadedComprehension] = await Promise.all([
                    getStudents(),
                    getReadingTexts(),
                    getReadingAnalyses().catch(() => []),
                    getComprehensionAttempts().catch(() => []),
                ]);

                let activeTexts = loadedTexts;
                if (activeTexts.length === 0) {
                    const seeded = [];
                    for (const starter of defaultReadingTexts) {
                        seeded.push(await createReadingText(starter));
                    }
                    activeTexts = seeded;
                }

                setStudents(loadedStudents);
                setTexts(activeTexts);
                setAnalyses(loadedAnalyses);
                setComprehensionAttempts(loadedComprehension);
                setSelectedTextId((current) => (
                    activeTexts.some((text) => String(text.id) === String(current))
                        ? current
                        : activeTexts[0]?.id ?? null
                ));
            } else if (activeRole === 'ogrenci') {
                const me = await getCurrentStudent();
                const studentId = activeStudentId ?? me.id;
                const [loadedTexts, loadedAnalyses, loadedComprehension] = await Promise.all([
                    getReadingTexts(),
                    getReadingAnalyses(studentId).catch(() => []),
                    getComprehensionAttempts(studentId).catch(() => []),
                ]);

                const assignedSet = new Set((me.assignedTextIds ?? []).map(Number));
                const assignedTexts = loadedTexts.filter((text) => assignedSet.has(Number(text.id)));

                setStudents([me]);
                setStudentProfile({ id: me.id, name: me.name });
                setTexts(loadedTexts);
                setAnalyses(loadedAnalyses);
                setComprehensionAttempts(loadedComprehension);
                setSelectedTextId((current) => (
                    assignedTexts.some((text) => String(text.id) === String(current))
                        ? current
                        : assignedTexts[0]?.id ?? null
                ));
            }

            setSyncError('');
        } catch (error) {
            setSyncError(`Veriler yüklenemedi: ${error.message}`);
        }
    }, []);

    const refreshHistory = useCallback(async () => {
        if (!getAuthToken()) return;
        const studentKey = role === 'ogrenci' ? studentProfile?.id : null;
        try {
            if (role === 'ogrenci') {
                const [me, freshTexts, freshAnalyses, freshComprehension] = await Promise.all([
                    getCurrentStudent().catch(() => null),
                    getReadingTexts().catch(() => null),
                    getReadingAnalyses(studentKey).catch(() => null),
                    getComprehensionAttempts(studentKey).catch(() => null),
                ]);
                if (me) setStudents([me]);
                if (freshTexts) setTexts(freshTexts);
                if (freshAnalyses) setAnalyses(freshAnalyses);
                if (freshComprehension) setComprehensionAttempts(freshComprehension);
            } else {
                const [freshAnalyses, freshComprehension] = await Promise.all([
                    getReadingAnalyses(studentKey).catch(() => null),
                    getComprehensionAttempts(studentKey).catch(() => null),
                ]);
                if (freshAnalyses) setAnalyses(freshAnalyses);
                if (freshComprehension) setComprehensionAttempts(freshComprehension);
            }
        } catch {
            // Mevcut veriyi koru
        }
    }, [role, studentProfile?.id]);

    // Oturum süresi dolduğunda veya yetkisiz yanıt geldiğinde temiz çıkış
    useEffect(() => {
        const handleUnauthorized = () => {
            clearAuthToken();
            setRole(null);
            setStudentProfile(null);
            setMentorProfile(null);
            setStudents([]);
            setAnalyses([]);
            setComprehensionAttempts([]);
            setSyncError('');
            setAuthError('Oturumun sona erdi veya yetkin yenilendi. Lütfen tekrar giriş yap.');
        };

        window.addEventListener('yaztek-unauthorized', handleUnauthorized);
        return () => window.removeEventListener('yaztek-unauthorized', handleUnauthorized);
    }, []);

    // Sayfa yenilendiğinde mevcut token varsa verileri yükle
    useEffect(() => {
        if (role && getAuthToken()) {
            loadRoleData(role, studentProfile?.id ?? null);
        }
    }, [role, loadRoleData]); // eslint-disable-line react-hooks/exhaustive-deps

    const enrichedStudents = useMemo(() => students.map((student) => {
        const studentAnalyses = analyses
            .filter((item) => matchesStudent(item, student.id))
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        const studentComprehension = comprehensionAttempts
            .filter((item) => matchesStudent(item, student.id))
            .sort((a, b) => new Date(b.submittedAt || b.createdAt) - new Date(a.submittedAt || a.createdAt));

        const latestComprehension = studentComprehension[0]?.totalScore ?? 0;

        if (studentAnalyses.length === 0) {
            return {
                ...student,
                sessionCount: 0,
                comprehension: latestComprehension,
                comprehensionAttempts: studentComprehension,
                analyses: [],
            };
        }

        const latest = studentAnalyses[0];
        const accuracy = Math.round(latest.accuracyPercent ?? 0);
        const speed = Math.round(latest.correctWordsPerMinute ?? 0);
        const levelInfo = classifyReadingLevel(accuracy);

        return {
            ...student,
            sessionCount: studentAnalyses.length,
            last: formatShortDate(latest.createdAt),
            accuracy,
            speed,
            comprehension: latestComprehension,
            comprehensionAttempts: studentComprehension,
            ...levelInfo,
            analyses: studentAnalyses,
        };
    }), [analyses, comprehensionAttempts, students]);

    const activeStudent = useMemo(
        () => enrichedStudents.find((s) => String(s.id) === String(studentProfile?.id)) ?? null,
        [enrichedStudents, studentProfile?.id],
    );

    const studentTexts = useMemo(() => {
        const assignedIds = activeStudent?.assignedTextIds ?? [];
        if (assignedIds.length === 0) return [];
        const assignedSet = new Set(assignedIds.map(Number));
        return texts.filter((t) => assignedSet.has(Number(t.id)));
    }, [activeStudent?.assignedTextIds, texts]);

    const selectedText = useMemo(() => {
        if (role === 'ogrenci') {
            if (studentTexts.length === 0) return null;
            return studentTexts.find((text) => String(text.id) === String(selectedTextId))
                ?? studentTexts[0];
        }
        return texts.find((text) => String(text.id) === String(selectedTextId))
            ?? texts[0]
            ?? defaultReadingTexts[0];
    }, [role, selectedTextId, studentTexts, texts]);

    const activeStudentAnalyses = useMemo(() => {
        if (activeStudent) return activeStudent.analyses;
        return analyses
            .filter((item) => matchesStudent(item, studentProfile?.id))
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }, [activeStudent, analyses, studentProfile?.id]);

    const activeStudentComprehension = useMemo(() => {
        if (activeStudent) return activeStudent.comprehensionAttempts ?? [];
        return comprehensionAttempts
            .filter((item) => matchesStudent(item, studentProfile?.id))
            .sort((a, b) => new Date(b.submittedAt || b.createdAt) - new Date(a.submittedAt || a.createdAt));
    }, [activeStudent, comprehensionAttempts, studentProfile?.id]);

    const studentMentorNote = activeStudent?.note && activeStudent.note !== 'Henüz değerlendirme yapılmadı.'
        ? activeStudent.note
        : null;

    useEffect(() => {
        if (selectedTextId != null) window.localStorage.setItem('yaztek-selected-text', JSON.stringify(selectedTextId));
        else window.localStorage.removeItem('yaztek-selected-text');
    }, [selectedTextId]);

    useEffect(() => {
        if (studentProfile) window.localStorage.setItem('yaztek-student-profile', JSON.stringify(studentProfile));
        else window.localStorage.removeItem('yaztek-student-profile');
    }, [studentProfile]);

    useEffect(() => {
        if (mentorProfile) window.localStorage.setItem('yaztek-mentor-profile', JSON.stringify(mentorProfile));
        else window.localStorage.removeItem('yaztek-mentor-profile');
    }, [mentorProfile]);

    useEffect(() => {
        if (role) window.localStorage.setItem('yaztek-active-role', JSON.stringify(role));
        else window.localStorage.removeItem('yaztek-active-role');
    }, [role]);

    const navigateStudent = (screen) => {
        setStudentScreen(screen);
        if (screen === 'karne' || screen === 'gorevler') refreshHistory();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const addText = async (text) => {
        const created = await createReadingText(text);
        setTexts((current) => [...current, created]);
        setSelectedTextId(created.id);
        return created.id;
    };

    const deleteText = async (textId) => {
        if (texts.length <= 1 || !texts.some((text) => text.id === textId)) return false;
        await deleteReadingText(textId);
        const remaining = texts.filter((text) => text.id !== textId);
        setTexts(remaining);
        if (String(selectedTextId) === String(textId)) setSelectedTextId(remaining[0].id);
        return true;
    };

    const addStudent = async (student) => {
        const created = await createStudent(student);
        setStudents((current) => [...current, created]);
        return created;
    };

    const removeStudent = async (studentId) => {
        await deleteStudent(studentId);
        setStudents((current) => current.filter((s) => s.id !== studentId));
        if (String(studentProfile?.id) === String(studentId)) {
            setStudentProfile(null);
        }
        return true;
    };

    const regenerateStudentPin = async (studentId) => {
        const updated = await resetStudentPin(studentId);
        setStudents((current) => current.map((s) => (s.id === studentId ? { ...s, loginPin: updated.loginPin } : s)));
        return updated;
    };

    const updateStudentNote = async (studentId, mentorNote) => {
        const updated = await updateStudentMentorNote(studentId, mentorNote);
        setStudents((current) => current.map((s) => (s.id === studentId ? { ...s, note: updated.note } : s)));
        return updated;
    };

    const updateAssignedTexts = async (studentId, assignedTextIds) => {
        const updated = await updateStudentAssignedTexts(studentId, assignedTextIds);
        setStudents((current) => current.map((s) => (
            s.id === studentId ? { ...s, assignedTextIds: updated.assignedTextIds } : s
        )));
        return updated;
    };

    const assignText = async (assignment) => {
        const updated = await assignReadingText(assignment);
        const assignments = new Map(updated.map((student) => [student.id, student.assignedTextIds]));
        setStudents((current) => current.map((student) => (
            assignments.has(student.id)
                ? { ...student, assignedTextIds: assignments.get(student.id) }
                : student
        )));
        return updated.length;
    };

    const updatePracticeWords = async (studentId, practiceWords) => {
        const updated = await updateStudentPracticeWords(studentId, practiceWords);
        setStudents((current) => current.map((s) => (
            s.id === studentId ? { ...s, practiceWords: updated.practiceWords } : s
        )));
        return updated;
    };

    const login = async ({ role: nextRole, mode, name, password, pin }) => {
        setAuthBusy(true);
        setAuthError('');
        setSyncError('');
        try {
            if (nextRole === 'ogrenci') {
                const student = await loginStudent(name, pin);
                setStudentProfile({ id: student.id, name: student.name });
                setMentorProfile(null);
                setStudentScreen('gorevler');
                setRole('ogrenci');
            } else {
                const mentor = mode === 'register'
                    ? await registerMentor(name, password)
                    : await loginMentor(name, password);
                setMentorProfile(mentor);
                setStudentProfile(null);
                setRole('mentor');
            }
        } catch (error) {
            setAuthError(error.message || 'Giriş yapılamadı.');
        } finally {
            setAuthBusy(false);
        }
    };

    const logout = () => {
        clearAuthToken();
        setRole(null);
        setStudentProfile(null);
        setMentorProfile(null);
        setStudents([]);
        setAnalyses([]);
        setComprehensionAttempts([]);
        setSyncError('');
        setAuthError('');
    };

    return (
        <div className="kabuk">
            <Header
                role={role}
                profile={role === 'mentor' ? mentorProfile : studentProfile}
                onLogout={logout}
            />
            {syncError && <p className="analiz-uyari" role="alert">{syncError}</p>}
            {!role && <PortalLogin onLogin={login} authError={authError} busy={authBusy} />}
            {role === 'ogrenci' && studentProfile && (
                <section aria-label="Öğrenci paneli">
                    <StudentNavigation activeScreen={studentScreen} onScreenChange={navigateStudent} />
                    {(studentScreen === 'okuma' || studentScreen === 'anlama') && !selectedText ? (
                        <div className="kart bos-durum" style={{ marginTop: '16px' }}>
                            <h3 className="kart-baslik">Henüz atanmış okuma metnin yok</h3>
                            <p className="kart-alt">
                                Öğretmenin sana bir metin atadığında burada görünecek.
                            </p>
                        </div>
                    ) : (
                        <StudentPanel
                            onNavigate={navigateStudent}
                            texts={studentTexts}
                            selectedText={selectedText}
                            onSelectText={setSelectedTextId}
                            studentProfile={studentProfile}
                            studentMentorNote={studentMentorNote}
                            studentPracticeWords={activeStudent?.practiceWords ?? []}
                            analyses={activeStudentAnalyses}
                            comprehensionAttempts={activeStudentComprehension}
                            onAnalysisComplete={refreshHistory}
                            onAttemptSubmitted={refreshHistory}
                        />
                    )}
                </section>
            )}
            {role === 'mentor' && mentorProfile && (
                <MentorPanel
                    texts={texts}
                    students={enrichedStudents}
                    onAddText={addText}
                    onDeleteText={deleteText}
                    onAddStudent={addStudent}
                    onDeleteStudent={removeStudent}
                    onResetStudentPin={regenerateStudentPin}
                    onUpdateStudentNote={updateStudentNote}
                    onUpdateAssignedTexts={updateAssignedTexts}
                    onAssignText={assignText}
                    onUpdatePracticeWords={updatePracticeWords}
                />
            )}
        </div>
    );
}