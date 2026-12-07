const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5020').replace(/\/$/, '');

export const extractReadingTextFromImage = async (file) => {
    const formData = new FormData();
    formData.append('image', file);

    const response = await fetch(`${API_BASE_URL}/api/ReadingTexts/extract-from-image`, {
        method: 'POST',
        body: formData,
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(body.detail ?? body.message ?? body.title ?? 'Fotoğraftan metin çıkarılamadı.');
    }
    return body;
};