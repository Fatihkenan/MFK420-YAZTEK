from __future__ import annotations

import threading
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

from .alignment import (
    RecognizedWord,
    build_reading_analysis,
    detect_reference_language,
    find_untranscribed_speech,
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
            from faster_whisper.vad import VadOptions, get_speech_timestamps

            vad_options = VadOptions(min_silence_duration_ms=300)
            evidence_options = VadOptions(min_silence_duration_ms=300, speech_pad_ms=80)
            speech_intervals = [
                (span["start"] / audio.sample_rate, span["end"] / audio.sample_rate)
                for span in get_speech_timestamps(audio.samples, evidence_options, sampling_rate=audio.sample_rate)
            ]
            recognized_words = self._transcribe(
                audio.samples, language_arg, reference_language, vad_options=vad_options,
            )
            if not recognized_words:
                raise InvalidAudioError("ASR hiçbir kelime çözemedi; analiz üretilmedi.")

            analysis_options = dict(
                reference_text=reference_text,
                audio_duration_seconds=audio.duration_seconds,
                confidence_threshold=self.settings.confidence_threshold,
                pause_threshold_seconds=self.settings.pause_threshold_seconds,
                sentence_pause_threshold_seconds=self.settings.sentence_pause_threshold_seconds,
                min_assessable_ratio=self.settings.min_assessable_ratio,
                speech_intervals=speech_intervals,
            )
            analysis = build_reading_analysis(recognized_words=recognized_words, **analysis_options)
            gaps = find_untranscribed_speech(
                recognized_words, speech_intervals,
                min(self.settings.pause_threshold_seconds, self.settings.sentence_pause_threshold_seconds),
            )
            # Bound the additional decoding work on recordings with many unresolved gaps.
            eligible_gaps = [gap for gap in gaps if gap[2] - gap[1] <= 12.0][:3]
            for index, start, end in reversed(eligible_gaps):
                begin_sample = round(start * audio.sample_rate)
                end_sample = round(end * audio.sample_rate)
                recovered = self._transcribe(
                    audio.samples[begin_sample:end_sample], language_arg, reference_language,
                    offset=begin_sample / audio.sample_rate, beam_size=3,
                )
                recovered = [word for word in recovered if start <= word.start_seconds < word.end_seconds <= end]
                if len(recovered) < 2:
                    continue
                candidate = recognized_words[:index] + recovered + recognized_words[index:]
                revised = build_reading_analysis(recognized_words=candidate, **analysis_options)
                before, after = analysis["counts"], revised["counts"]
                return_fields = ("wordLevelReturns", "sentenceLevelReturns")
                if (
                    sum(after[key] or 0 for key in return_fields) > sum(before[key] or 0 for key in return_fields)
                    and after["correct"] >= before["correct"]
                    and all(after[key] <= before[key] for key in ("errors", "missing", "extra"))
                ):
                    recognized_words = candidate
                    analysis = revised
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

    def _transcribe(self, samples, language: str | None, reference_language: str, *,
                    vad_options=None, offset: float = 0.0, beam_size: int = 1) -> list[RecognizedWord]:
        segments, _ = self.model.transcribe(
            samples, language=language, beam_size=beam_size, best_of=1, temperature=0.0,
            condition_on_previous_text=False, word_timestamps=True,
            vad_filter=vad_options is not None, vad_parameters=vad_options,
        )
        recognized = []
        for segment in segments:
            for word_item in getattr(segment, "words", None) or []:
                parts = [normalize_word(part, reference_language) for part in word_item.word.split()]
                parts = [part for part in parts if part]
                if not parts:
                    continue
                start = float(word_item.start) + offset
                end = max(start + 0.01, float(word_item.end) + offset)
                step = (end - start) / len(parts)
                confidence = float(getattr(word_item, "probability", 0.85))
                recognized.extend(
                    RecognizedWord(part, start + index * step, start + (index + 1) * step, confidence)
                    for index, part in enumerate(parts)
                )
        return recognized
