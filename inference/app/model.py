from __future__ import annotations

import threading
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from .alignment import (
    RecognizedWord,
    build_reading_analysis,
    detect_reference_language,
    normalize_word,
)
from .audio import AudioDecodeError, decode_to_mono_16khz, resolve_ffmpeg
from .config import Settings


class ModelUnavailableError(RuntimeError):
    pass


class InvalidAudioError(RuntimeError):
    pass


class SpeechEngine:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.model: Any = None
        self.device = "cpu"
        self.ffmpeg_path: str | None = None
        self.load_error: str | None = None
        self._load_lock = threading.Lock()
        self._inference_lock = threading.Lock()

    @property
    def ready(self) -> bool:
        return self.model is not None and self.ffmpeg_path is not None

    @property
    def busy(self) -> bool:
        return self._inference_lock.locked()

    def load(self) -> None:
        if self.ready:
            return
        with self._load_lock:
            if self.ready:
                return
            try:
                import torch
                from faster_whisper import WhisperModel

                self.ffmpeg_path = resolve_ffmpeg(self.settings.ffmpeg_path)
                if self.settings.device == "auto":
                    self.device = "cuda" if torch.cuda.is_available() else "cpu"
                else:
                    self.device = self.settings.device
                compute_type = "float16" if self.device == "cuda" else "int8"
                self.model = WhisperModel(
                    self.settings.model_id,
                    device=self.device,
                    compute_type=compute_type,
                    local_files_only=self.settings.local_files_only,
                )
                self.load_error = None
            except Exception as exc:
                self.model = None
                self.load_error = f"{type(exc).__name__}: {exc}"

    def analyze(self, source_path: Path, reference_text: str) -> dict[str, Any]:
        if not self.ready:
            raise ModelUnavailableError(self.load_error or "ASR modeli yüklenmedi.")
        reference_language = detect_reference_language(reference_text)
        configured_language = self.settings.model_language
        if configured_language not in {"tr", "en", "multilingual"}:
            raise ModelUnavailableError(
                "YAZTEK_ASR_MODEL_LANGUAGE yalnızca tr, en veya multilingual olabilir."
            )
        if configured_language != "multilingual" and reference_language != configured_language:
            language_name = "İngilizce" if reference_language == "en" else "Türkçe"
            raise ModelUnavailableError(
                f"Metin {language_name}, ancak yüklü ASR modeli '{configured_language}' dili için yapılandırılmış."
            )
        temp_root = Path(self.settings.temp_dir) if self.settings.temp_dir else None
        if temp_root:
            temp_root.mkdir(parents=True, exist_ok=True)
        with self._inference_lock, TemporaryDirectory(prefix="yaztek-audio-", dir=temp_root) as temp_directory:
            wav_path = Path(temp_directory) / "decoded.wav"
            try:
                audio = decode_to_mono_16khz(
                    source_path,
                    wav_path,
                    self.ffmpeg_path,
                    self.settings.inference_timeout_seconds,
                )
            except AudioDecodeError as exc:
                raise InvalidAudioError(str(exc)) from exc

            if audio.duration_seconds <= 0.15:
                raise InvalidAudioError("Kayıt analiz için çok kısa.")
            if audio.duration_seconds > self.settings.max_audio_seconds:
                raise InvalidAudioError(f"Kayıt {self.settings.max_audio_seconds:.0f} saniye sınırını aşıyor.")
            if audio.speech_ratio < self.settings.min_speech_ratio:
                raise InvalidAudioError("Kayıtta yeterli konuşma kanıtı bulunamadı; analiz üretilmedi.")

            language_arg = None if configured_language == "multilingual" else configured_language
            segments, _ = self.model.transcribe(
                audio.samples,
                language=language_arg,
                beam_size=1,
                best_of=1,
                temperature=0.0,
                condition_on_previous_text=False,
                word_timestamps=True,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 300},
            )

            recognized_words: list[RecognizedWord] = []
            for segment in segments:
                if not getattr(segment, "words", None):
                    continue
                for word_item in segment.words:
                    parts = [
                        normalize_word(part, reference_language)
                        for part in word_item.word.split()
                    ]
                    parts = [part for part in parts if part]
                    if not parts:
                        continue
                    start_s = float(word_item.start)
                    end_s = max(start_s + 0.01, float(word_item.end))
                    step = (end_s - start_s) / len(parts)
                    prob = float(getattr(word_item, "probability", 0.85))
                    for idx, part in enumerate(parts):
                        recognized_words.append(
                            RecognizedWord(
                                text=part,
                                start_seconds=start_s + idx * step,
                                end_seconds=start_s + (idx + 1) * step,
                                confidence=prob,
                            )
                        )

            if not recognized_words:
                raise InvalidAudioError("ASR hiçbir kelime çözemedi; analiz üretilmedi.")

            analysis = build_reading_analysis(
                reference_text=reference_text,
                recognized_words=recognized_words,
                audio_duration_seconds=audio.duration_seconds,
                confidence_threshold=self.settings.confidence_threshold,
                pause_threshold_seconds=self.settings.pause_threshold_seconds,
                sentence_pause_threshold_seconds=self.settings.sentence_pause_threshold_seconds,
                min_assessable_ratio=self.settings.min_assessable_ratio,
            )
            analysis.update({
                "modelId": f"faster-whisper-{self.settings.model_id}",
                "modelArchitecture": "Whisper Seq2Seq + Word Timestamps",
                "modelLanguage": configured_language,
                "sampleRate": audio.sample_rate,
                "speechRatio": round(audio.speech_ratio, 4),
                "confidenceThreshold": self.settings.confidence_threshold,
                "pauseThresholdSeconds": self.settings.pause_threshold_seconds,
                "sentencePauseThresholdSeconds": self.settings.sentence_pause_threshold_seconds,
                "liveWordAnalysis": False,
                "audioRetained": False,
            })
            return analysis