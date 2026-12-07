const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5020').replace(/\/$/, '');

const authHeaders = (extra = {}) => {
    const token = window.localStorage.getItem('yaztek-access-token');
    return token ? { ...extra, Authorization: `Bearer ${token}` } : { ...extra };
};

const parseResponse = async (response) => {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message ?? body.error ?? body.title ?? 'Soru servisi isteği tamamlanamadı.');
    return body;
};

export const createComprehensionAttempt = async ({ selectedText, studentId, idempotencyKey, signal }) => {
    const response = await fetch(`${API_BASE_URL}/api/comprehension/attempts`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        signal,
        body: JSON.stringify({
            studentId: String(studentId ?? ''),
            textId: String(selectedText.id ?? ''),
            textTitle: selectedText.title,
            sourceText: selectedText.content,
            idempotencyKey,
        }),
    });
    return parseResponse(response);
};

export const submitComprehensionAttempt = async ({ attemptId, studentId, answers, signal }) => {
    const response = await fetch(`${API_BASE_URL}/api/comprehension/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        signal,
        body: JSON.stringify({
            studentId: String(studentId ?? ''),
            answers,
        }),
    });
    return parseResponse(response);
};

export const getComprehensionAttempts = async (studentKey = null) => {
    const query = studentKey != null && String(studentKey).trim()
        ? `?studentKey=${encodeURIComponent(String(studentKey).trim())}`
        : '';
    const response = await fetch(`${API_BASE_URL}/api/comprehension/attempts${query}`, {
        headers: authHeaders(),
    });
    const data = await parseResponse(response);
    return Array.isArray(data) ? data : [];
};