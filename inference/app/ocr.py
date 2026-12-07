from __future__ import annotations

import io
import re
import threading
from typing import Any

import numpy as np
from PIL import Image, ImageEnhance, ImageOps


class OcrUnavailableError(RuntimeError):
    pass


class InvalidImageError(ValueError):
    pass


STOP_WORDS = {
    "ancak", "artık", "bazen", "benim", "biraz", "birçok", "birlikte", "böyle",
    "bunun", "bütün", "çünkü", "daha", "değil", "diğer", "fakat", "gibi",
    "hangi", "hatta", "hemen", "henüz", "herkes", "için", "içinde", "kadar",
    "kendi", "nasıl", "neden", "niçin", "olarak", "olduğu", "onlar", "onların",
    "orada", "öyle", "sadece", "sanki", "senin", "şimdi", "sonra", "şöyle",
    "taraf", "üzere", "vardı", "yoktu", "zaman", "zaten",
}

TR_LOWER_MAP = str.maketrans({"I": "ı", "İ": "i"})


def _tr_lower(text: str) -> str:
    return text.translate(TR_LOWER_MAP).lower()


def _is_page_number_line(line: str) -> bool:
    stripped = line.strip()
    if not stripped:
        return True
    if re.fullmatch(r"[-–—•·\s]*\d{1,4}[-–—•·\s]*", stripped):
        return True
    if re.fullmatch(r"(sayfa|s\.)\s*\d{1,4}", stripped, flags=re.IGNORECASE):
        return True
    return False


def _group_boxes_into_lines(detections: list[Any]) -> tuple[list[str], float]:
    items = []
    confidences = []
    for det in detections:
        if len(det) < 3:
            continue
        bbox, text, conf = det[0], str(det[1]).strip(), float(det[2])
        if not text:
            continue
        xs = [float(pt[0]) for pt in bbox]
        ys = [float(pt[1]) for pt in bbox]
        x_min, x_max = min(xs), max(xs)
        y_min, y_max = min(ys), max(ys)
        height = max(1.0, y_max - y_min)
        y_center = (y_min + y_max) / 2.0
        items.append({
            "x_min": x_min,
            "x_max": x_max,
            "y_center": y_center,
            "height": height,
            "text": text,
            "conf": conf,
        })
        confidences.append(conf)

    if not items:
        return [], 0.0

    items.sort(key=lambda item: (item["y_center"], item["x_min"]))

    lines: list[list[dict[str, Any]]] = []
    for item in items:
        placed = False
        for line in lines:
            avg_y = sum(w["y_center"] for w in line) / len(line)
            avg_h = sum(w["height"] for w in line) / len(line)
            if abs(item["y_center"] - avg_y) <= max(avg_h, item["height"]) * 0.6:
                line.append(item)
                placed = True
                break
        if not placed:
            lines.append([item])

    lines.sort(key=lambda line: sum(w["y_center"] for w in line) / len(line))

    text_lines: list[str] = []
    for line in lines:
        line.sort(key=lambda w: w["x_min"])
        joined = " ".join(w["text"] for w in line)
        joined = re.sub(r"\s+", " ", joined).strip()
        if joined and not _is_page_number_line(joined):
            text_lines.append(joined)

    avg_conf = sum(confidences) / len(confidences) if confidences else 0.0
    return text_lines, round(avg_conf, 3)


def _merge_lines_to_text(lines: list[str]) -> str:
    merged = ""
    for line in lines:
        part = line.strip()
        if not part:
            continue
        if not merged:
            merged = part
            continue
        if merged.endswith("-") and not merged.endswith(" -"):
            merged = merged[:-1] + part
        else:
            merged = merged + " " + part

    merged = re.sub(r"\s+([.,!?;:])", r"\1", merged)
    merged = re.sub(r"([.,!?;:])([^\s\"'”’)\d])", r"\1 \2", merged)
    merged = re.sub(r"\s+", " ", merged).strip()
    return merged


def _split_title_and_body(lines: list[str]) -> tuple[str, str]:
    if not lines:
        return "Yeni Okuma Metni", ""

    if len(lines) >= 2:
        first = lines[0].strip()
        first_words = first.split()
        if 1 <= len(first_words) <= 8 and not first.endswith((",", ";", ":", ".")):
            body = _merge_lines_to_text(lines[1:])
            if body:
                return first, body

    full_body = _merge_lines_to_text(lines)
    words = [w.strip(".,!?;:\"'()[]") for w in full_body.split() if w.strip(".,!?;:\"'()[]")]
    suggested_title = " ".join(words[:4]) if words else "Yeni Okuma Metni"
    return suggested_title, full_body


def _estimate_level_and_grade(content: str) -> tuple[str, str, int]:
    words = re.findall(r"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+", content)
    word_count = len(words)
    sentences = [s.strip() for s in re.split(r"[.!?]+", content) if s.strip()]
    avg_sentence_len = word_count / max(1, len(sentences))
    avg_word_len = sum(len(w) for w in words) / max(1, word_count)

    if word_count <= 45 and avg_sentence_len <= 10 and avg_word_len <= 6.2:
        return "Kolay", "2. sınıf", word_count
    if word_count >= 110 or avg_sentence_len >= 15 or avg_word_len >= 7.2:
        return "Zor", "4. sınıf", word_count
    return "Orta", "3. sınıf", word_count


def _suggest_focus_words(content: str, limit: int = 6) -> list[str]:
    words = re.findall(r"[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]+", content)
    seen: set[str] = set()
    candidates: list[str] = []
    for word in words:
        lower = _tr_lower(word)
        if len(lower) < 7 or lower in STOP_WORDS or lower in seen:
            continue
        seen.add(lower)
        candidates.append(lower)

    candidates.sort(key=lambda w: (-len(w), w))
    return candidates[:limit]


class OcrEngine:
    def __init__(self) -> None:
        self._reader: Any = None
        self._lock = threading.Lock()
        self.ready: bool = False
        self.load_error: str | None = None

    def _ensure_reader(self) -> Any:
        if self._reader is not None:
            return self._reader
        with self._lock:
            if self._reader is not None:
                return self._reader
            try:
                import easyocr
                import torch
            except ImportError as exc:
                self.load_error = "EasyOCR kurulu değil. 'pip install easyocr Pillow' komutunu çalıştırın."
                raise OcrUnavailableError(self.load_error) from exc

            try:
                use_gpu = bool(torch.cuda.is_available())
                self._reader = easyocr.Reader(["tr"], gpu=use_gpu, verbose=False)
                self.ready = True
                self.load_error = None
                return self._reader
            except Exception as exc:
                self.load_error = f"OCR modeli yüklenemedi: {exc}"
                raise OcrUnavailableError(self.load_error) from exc

    def _preprocess(self, raw_bytes: bytes) -> np.ndarray:
        try:
            image = Image.open(io.BytesIO(raw_bytes))
            image = ImageOps.exif_transpose(image)
            image = image.convert("RGB")
        except Exception as exc:
            raise InvalidImageError("Geçerli bir fotoğraf dosyası okunamadı (JPG/PNG/WebP deneyin).") from exc

        max_side = 2000
        if max(image.size) > max_side:
            image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)

        image = ImageOps.autocontrast(image, cutoff=1)
        image = ImageEnhance.Sharpness(image).enhance(1.3)
        return np.array(image)

    def extract(self, raw_bytes: bytes) -> dict[str, Any]:
        reader = self._ensure_reader()
        image_array = self._preprocess(raw_bytes)
        detections = reader.readtext(image_array, detail=1, paragraph=False)
        lines, confidence = _group_boxes_into_lines(detections)

        if not lines:
            raise InvalidImageError(
                "Fotoğrafta okunabilir metin bulunamadı. Daha net, düz ve aydınlık bir fotoğraf deneyin."
            )

        title, content = _split_title_and_body(lines)
        if not content:
            raise InvalidImageError("Fotoğraftan yeterli metin çıkarılamadı.")

        level, grade, word_count = _estimate_level_and_grade(content)
        focus_words = _suggest_focus_words(content)

        warnings: list[str] = []
        if confidence < 0.65:
            warnings.append("Bazı kelimelerin okuma güveni düşük; kaydetmeden önce metni kontrol etmen önerilir.")
        if word_count < 8:
            warnings.append("Metin oldukça kısa algılandı; fotoğrafın tamamının kadrajda olduğundan emin ol.")

        return {
            "title": title,
            "content": content,
            "level": level,
            "grade": grade,
            "focusWords": focus_words,
            "wordCount": word_count,
            "confidence": confidence,
            "warnings": warnings,
        }