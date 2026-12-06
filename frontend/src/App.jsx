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
import {
    createReadingText,
    createStudent,
    deleteReadingText,
    getReadingAnalyses,
    getReadingTexts,
    getStudents,
    loginMentor,
    updateStudentMentorNote,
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

const matchesStudent = (analysis, studentId) => (
    studentId != null && (
        (analysis.studentId != null && String(analysis.studentId) === String(studentId))
        || String(analysis.studentKey) === String(studentId)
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
    const [studentProfile, setStudentProfile] = useState(() => readStored('yaztek-student-profile', null));
    const [mentorProfile, setMentorProfile] = useState(() => readStored('yaztek-mentor-profile', null));
    const [selectedTextId, setSelectedTextId] = useState(() => readStored('yaztek-selected-text', null));
    const [syncError, setSyncError] = useState('');
    const initialLoadRef = useRef(false);

    const StudentPanel = studentPanels[studentScreen];
    const selectedText = texts.find((text) => String(text.id) === String(selectedTextId)) ?? texts[0] ?? defaultReadingTexts[0];

    const refreshAnalyses = useCallback(async () => {
        try {
            const fresh = await getReadingAnalyses();
            setAnalyses(fresh);
        } catch {
            // Mevcut veriyi koru
        }
    }, []);

    useEffect(() => {
        if (initialLoadRef.current) return;
        initialLoadRef.current = true;

        const loadInitialData = async () => {
            try {
                const [loadedStudents, loadedTexts, loadedAnalyses] = await Promise.all([
                    getStudents(),
                    getReadingTexts(),
                    getReadingAnalyses().catch(() => []),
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

        if (studentAnalyses.length === 0) {
            return { ...student, sessionCount: 0, analyses: [] };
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
            ...levelInfo,
            analyses: studentAnalyses,
        };
    }), [analyses, students]);

    const activeStudent = useMemo(
        () => enrichedStudents.find((s) => String(s.id) === String(studentProfile?.id)) ?? null,
        [enrichedStudents, studentProfile?.id],
    );

    const activeStudentAnalyses = useMemo(() => {
        if (activeStudent) return activeStudent.analyses;
        return analyses
            .filter((item) => matchesStudent(item, studentProfile?.id))
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }, [activeStudent, analyses, studentProfile?.id]);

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
        if (screen === 'karne') refreshAnalyses();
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

    const updateStudentNote = async (studentId, mentorNote) => {
        const updated = await updateStudentMentorNote(studentId, mentorNote);
        setStudents((current) => current.map((s) => (s.id === studentId ? { ...s, note: updated.note } : s)));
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
            refreshAnalyses();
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
                        texts={texts}
                        selectedText={selectedText}
                        onSelectText={setSelectedTextId}
                        studentProfile={studentProfile}
                        studentMentorNote={studentMentorNote}
                        analyses={activeStudentAnalyses}
                        onAnalysisComplete={refreshAnalyses}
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
                    onUpdateStudentNote={updateStudentNote}
                />
            )}
            {role === 'mentor' && mentorProfile && teacherScreen === 'teknik' && <TechnicalPanel />}
        </div>
    );
}