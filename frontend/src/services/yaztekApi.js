const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5020').replace(/\/$/, '');

const parseJson = async (response) => {
    if (response.status === 204) return null;
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
        throw new Error(data?.detail || data?.title || data?.message || `Sunucu HTTP ${response.status} döndürdü.`);
    }
    return data;
};

const parseGradeLevel = (value, fallback = 3) => {
    const match = String(value ?? '').match(/\d+/);
    return match ? Number(match[0]) : fallback;
};

const splitFullName = (fullName) => {
    const parts = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return { firstName: 'Öğrenci', lastName: '' };
    if (parts.length === 1) return { firstName: parts[0], lastName: '' };
    return {
        firstName: parts.slice(0, -1).join(' '),
        lastName: parts[parts.length - 1],
    };
};

export const mapStudentFromApi = (item) => {
    const fullName = item.fullName
        || [item.firstName, item.lastName].filter(Boolean).join(' ').trim()
        || 'Öğrenci';
    return {
        id: item.id,
        firstName: item.firstName ?? '',
        lastName: item.lastName ?? '',
        name: fullName,
        studentNumber: item.studentNumber ?? '',
        gradeLevel: item.gradeLevel ?? 3,
        className: item.className || `${item.gradeLevel || 3}-A`,
        age: item.age ?? 9,
        note: item.mentorNote || 'Henüz değerlendirme yapılmadı.',
        reportSharePermission: item.reportSharePermission ?? true,
        assignedTextIds: Array.isArray(item.assignedTextIds) ? item.assignedTextIds.map(Number).filter(Boolean) : [],
        practiceWords: Array.isArray(item.practiceWords) ? item.practiceWords : [],
        sessionCount: 0,
        last: 'henüz okuma yok',
        accuracy: 0,
        speed: 0,
        comprehension: 0,
        level: 'Yeni',
        levelClass: 'yeni',
        accuracyColor: 'var(--cizgi)',
        analyses: [],
    };
};

export const mapTextFromApi = (item) => ({
    id: item.id,
    title: item.title ?? '',
    content: item.content ?? '',
    level: item.level || 'Orta',
    grade: item.grade || `${item.gradeLevel || 3}. sınıf`,
    gradeLevel: item.gradeLevel ?? parseGradeLevel(item.grade),
    focusWords: Array.isArray(item.focusWords)
        ? item.focusWords
        : String(item.focusWords ?? '').split(',').map((w) => w.trim()).filter(Boolean),
    mentorNote: item.mentorNote || 'Acele etme, nokta gördüğünde bir nefes al.',
    wordCount: item.wordCount ?? 0,
});

export async function loginMentor(fullName) {
    const response = await fetch(`${API_BASE_URL}/api/Mentors/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: fullName.trim() }),
    });
    const data = await parseJson(response);
    return { id: data.id, name: data.fullName || fullName.trim() };
}

export async function getStudents() {
    const response = await fetch(`${API_BASE_URL}/api/Students`);
    const data = await parseJson(response);
    return (data ?? []).map(mapStudentFromApi);
}

export async function createStudent({ name, className = '3-A', age = 9, mentorNote }) {
    const { firstName, lastName } = splitFullName(name);
    const gradeLevel = parseGradeLevel(className, 3);
    const payload = {
        firstName,
        lastName,
        studentNumber: `YZT-${Date.now().toString().slice(-6)}`,
        gradeLevel,
        className: className.trim() || `${gradeLevel}-A`,
        age: Number(age) || 9,
        mentorNote: mentorNote || 'Henüz değerlendirme yapılmadı.',
    };
    const response = await fetch(`${API_BASE_URL}/api/Students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const data = await parseJson(response);
    return mapStudentFromApi(data);
}

export async function deleteStudent(studentId) {
    const response = await fetch(`${API_BASE_URL}/api/Students/${studentId}`, {
        method: 'DELETE',
    });
    await parseJson(response);
    return true;
}

export async function updateStudentMentorNote(studentId, mentorNote) {
    const response = await fetch(`${API_BASE_URL}/api/Students/${studentId}/mentor-note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mentorNote }),
    });
    const data = await parseJson(response);
    return mapStudentFromApi(data);
}

export async function updateStudentReportPermission(studentId, reportSharePermission) {
    const response = await fetch(`${API_BASE_URL}/api/Students/${studentId}/report-permission`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportSharePermission }),
    });
    const data = await parseJson(response);
    return mapStudentFromApi(data);
}

export async function updateStudentAssignedTexts(studentId, assignedTextIds) {
    const response = await fetch(`${API_BASE_URL}/api/Students/${studentId}/assigned-texts`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedTextIds }),
    });
    const data = await parseJson(response);
    return mapStudentFromApi(data);
}

export async function updateStudentPracticeWords(studentId, practiceWords) {
    const response = await fetch(`${API_BASE_URL}/api/Students/${studentId}/practice-words`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ practiceWords }),
    });
    const data = await parseJson(response);
    return mapStudentFromApi(data);
}

export async function getReadingTexts() {
    const response = await fetch(`${API_BASE_URL}/api/ReadingTexts`);
    const data = await parseJson(response);
    return (data ?? []).map(mapTextFromApi);
}

export async function createReadingText(text) {
    const payload = {
        title: text.title.trim(),
        content: text.content.trim(),
        level: text.level || 'Orta',
        grade: text.grade || '3. sınıf',
        gradeLevel: text.gradeLevel || parseGradeLevel(text.grade, 3),
        focusWords: Array.isArray(text.focusWords) ? text.focusWords : [],
        mentorNote: text.mentorNote || 'Acele etme, nokta gördüğünde bir nefes al.',
    };
    const response = await fetch(`${API_BASE_URL}/api/ReadingTexts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const data = await parseJson(response);
    return mapTextFromApi(data);
}

export async function deleteReadingText(textId) {
    const response = await fetch(`${API_BASE_URL}/api/ReadingTexts/${textId}`, {
        method: 'DELETE',
    });
    await parseJson(response);
    return true;
}

export async function getReadingAnalyses(studentKey = null) {
    const query = studentKey != null && String(studentKey).trim()
        ? `?studentKey=${encodeURIComponent(String(studentKey).trim())}`
        : '';
    const response = await fetch(`${API_BASE_URL}/api/reading-analysis${query}`);
    const data = await parseJson(response);
    return Array.isArray(data) ? data : [];
}