import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Header from './components/Header';
import StudentNavigation from './components/StudentNavigation';
import TaskPanel from './components/TaskPanel';
import ReadingPanel from './components/ReadingPanel';
import ComprehensionPanel from './components/ComprehensionPanel';
import ReportPanel from './components/ReportPanel';
import MentorPanel from './components/MentorPanel';
import TechnicalPanel from './components/TechnicalPanel';
import PortalLogin from './components/PortalLogin';
import { defaultReadingTexts } from './data/prototypeData';
import { getComprehensionAttempts } from './services/comprehensionApi';
import {
    createReadingText,
    createStudent,
    deleteReadingText,
    deleteStudent,
    getReadingAnalyses,
    getReadingTexts,
    getStudents,
    loginMentor,
    updateStudentAssignedTexts,
    updateStudentMentorNote,
    updateStudentPracticeWords,
    updateStudentReportPermission,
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
    const [role, setRole] = useState(() => readStored('yaztek-active-role', null));
    const [teacherScreen, setTeacherScreen] = useState('mentor');
    const [studentScreen, setStudentScreen] = useState('okuma');
    const [texts, setTexts] = useState(defaultReadingTexts);
    const [students, setStudents] = useState([]);
    const [analyses, setAnalyses] = useState([]);
    const [comprehensionAttempts, setComprehensionAttempts] = useState([]);
    const [studentProfile, setStudentProfile] = useState(() => readStored('yaztek-student-profile', null));
    const [mentorProfile, setMentorProfile] = useState(() => readStored('yaztek-mentor-profile', null));
    const [selectedTextId, setSelectedTextId] = useState(() => readStored('yaztek-selected-text', null));
    const [syncError, setSyncError] = useState('');
    const initialLoadRef = useRef(false);

    const StudentPanel = studentPanels[studentScreen];

    const refreshHistory = useCallback(async () => {
        try {
            const [freshAnalyses, freshComprehension] = await Promise.all([
                getReadingAnalyses().catch(() => null),
                getComprehensionAttempts().catch(() => null),
            ]);
            if (freshAnalyses) setAnalyses(freshAnalyses);
            if (freshComprehension) setComprehensionAttempts(freshComprehension);
        } catch {
            // Mevcut veriyi koru
        }
    }, []);

    useEffect(() => {
        if (initialLoadRef.current) return;
        initialLoadRef.current = true;

        const loadInitialData = async () => {
            try {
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

                setStudentProfile((current) => {
                    if (!current || Number.isInteger(current.id)) return current;
                    const match = loadedStudents.find(
                        (s) => s.name.toLocaleLowerCase('tr-TR') === current.name?.toLocaleLowerCase('tr-TR'),
                    );
                    return match ? { id: match.id, name: match.name } : current;
                });

                setSyncError('');
            } catch (error) {
                setSyncError(`Veritabanı bağlantısı kurulamadı: ${error.message}`);
            }
        };

        loadInitialData();
    }, []);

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
        if (!activeStudent?.assignedTextIds?.length) return texts;
        const assigned = texts.filter((t) => activeStudent.assignedTextIds.includes(Number(t.id)));
        return assigned.length > 0 ? assigned : texts;
    }, [activeStudent?.assignedTextIds, texts]);

    const selectedText = useMemo(() => {
        const pool = role === 'ogrenci' ? studentTexts : texts;
        return pool.find((text) => String(text.id) === String(selectedTextId))
            ?? pool[0]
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
        if (screen === 'karne') refreshHistory();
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
        return created.id;
    };

    const removeStudent = async (studentId) => {
        await deleteStudent(studentId);
        setStudents((current) => current.filter((s) => s.id !== studentId));
        if (String(studentProfile?.id) === String(studentId)) {
            setStudentProfile(null);
        }
        return true;
    };

    const updateStudentNote = async (studentId, mentorNote) => {
        const updated = await updateStudentMentorNote(studentId, mentorNote);
        setStudents((current) => current.map((s) => (s.id === studentId ? { ...s, note: updated.note } : s)));
        return updated;
    };

    const updateReportPermission = async (studentId, allowed) => {
        const updated = await updateStudentReportPermission(studentId, allowed);
        setStudents((current) => current.map((s) => (
            s.id === studentId ? { ...s, reportSharePermission: updated.reportSharePermission } : s
        )));
        return updated;
    };

    const updateAssignedTexts = async (studentId, assignedTextIds) => {
        const updated = await updateStudentAssignedTexts(studentId, assignedTextIds);
        setStudents((current) => current.map((s) => (
            s.id === studentId ? { ...s, assignedTextIds: updated.assignedTextIds } : s
        )));
        return updated;
    };

    const updatePracticeWords = async (studentId, practiceWords) => {
        const updated = await updateStudentPracticeWords(studentId, practiceWords);
        setStudents((current) => current.map((s) => (
            s.id === studentId ? { ...s, practiceWords: updated.practiceWords } : s
        )));
        return updated;
    };

    const login = async (nextRole, name) => {
        const trimmedName = name.trim();
        if (!trimmedName) return;

        try {
            setSyncError('');
            if (nextRole === 'ogrenci') {
                let knownStudent = students.find(
                    (student) => student.name.toLocaleLowerCase('tr-TR') === trimmedName.toLocaleLowerCase('tr-TR'),
                );
                if (!knownStudent) {
                    knownStudent = await createStudent({ name: trimmedName, className: '3-A', age: 9 });
                    setStudents((current) => [...current, knownStudent]);
                }
                setStudentProfile({ id: knownStudent.id, name: knownStudent.name });
                setStudentScreen('gorevler');
            } else {
                const mentor = await loginMentor(trimmedName);
                setMentorProfile(mentor);
                setTeacherScreen('mentor');
            }
            setRole(nextRole);
            refreshHistory();
        } catch (error) {
            setSyncError(`Giriş sırasında sunucu hatası: ${error.message}`);
        }
    };

    const logout = () => {
        setRole(null);
    };

    return (
        <div className="kabuk">
            <Header
                role={role}
                profile={role === 'mentor' ? mentorProfile : studentProfile}
                teacherScreen={teacherScreen}
                onTeacherScreenChange={setTeacherScreen}
                onLogout={logout}
            />
            {syncError && <p className="analiz-uyari" role="alert">{syncError}</p>}
            {!role && <PortalLogin onLogin={login} />}
            {role === 'ogrenci' && studentProfile && (
                <section aria-label="Öğrenci paneli">
                    <StudentNavigation activeScreen={studentScreen} onScreenChange={navigateStudent} />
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
                </section>
            )}
            {role === 'mentor' && mentorProfile && teacherScreen === 'mentor' && (
                <MentorPanel
                    texts={texts}
                    students={enrichedStudents}
                    onAddText={addText}
                    onDeleteText={deleteText}
                    onAddStudent={addStudent}
                    onDeleteStudent={removeStudent}
                    onUpdateStudentNote={updateStudentNote}
                    onUpdateReportPermission={updateReportPermission}
                    onUpdateAssignedTexts={updateAssignedTexts}
                    onUpdatePracticeWords={updatePracticeWords}
                />
            )}
            {role === 'mentor' && mentorProfile && teacherScreen === 'teknik' && <TechnicalPanel />}
        </div>
    );
}