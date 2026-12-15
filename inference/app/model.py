from __future__ import annotations

import inspect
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


STRETCHED_WORD_MIN_SECONDS = 1.15
RECOVERY_MIN_GAP_SECONDS = 0.45
RECOVERY_MIN_VOICED_SECONDS = 0.22
MAX_RECOVERY_GAP_SECONDS = 12.0


def _analysis_improved(before: dict[str, Any], after: dict[str, Any]) -> bool:
    return_fields = ("wordLevelReturns", "sentenceLevelReturns")
    before_returns = sum(before[key] or 0 for key in return_fields)
    after_returns = sum(after[key] or 0 for key in return_fields)
    if after_returns > before_returns:
        return (
            after["correct"] >= before["correct"]
            and after["errors"] <= before["errors"]
            and after["missing"] <= before["missing"]
            and after["extra"] <= before["extra"] + 1
        )
    gained_signal = (
        after["repeats"] > before["repeats"]
        or after["correct"] > before["correct"]
    )
    return (
        gained_signal
        and after["correct"] >= before["correct"]
        and all(after[key] <= before[key] for key in ("errors", "missing", "extra"))
    )


def _sub_intervals_in_span(
    start: float,
    end: float,
    speech_intervals: list[tuple[float, float]],
    min_duration: float = 0.18,
) -> list[tuple[float, float]]:
    result: list[tuple[float, float]] = []
    for sp_start, sp_end in speech_intervals:
        if sp_end <= start:
            continue
        if sp_start >= end:
            break
        ov_start = max(start, sp_start)
        ov_end = min(end, sp_end)
        if ov_end - ov_start >= min_duration:
            result.append((ov_start, ov_end))
    return result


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

    def _decode_span(
        self,
        samples,
        sample_rate: int,
        start: float,
        end: float,
        language_arg: str | None,
        reference_language: str,
        speech_intervals: list[tuple[float, float]],
        *,
        split_on_speech: bool = False,
    ) -> list[RecognizedWord]:
        if end <= start:
            return []

        if split_on_speech:
            sub_spans = _sub_intervals_in_span(start, end, speech_intervals, min_duration=0.18)
            if not sub_spans:
                return []
            collected: list[RecognizedWord] = []
            for sub_start, sub_end in sub_spans[:4]:
                pad_start = max(start, sub_start - 0.03)
                pad_end = min(end, sub_end + 0.03)
                begin_sample = max(0, round(pad_start * sample_rate))
                end_sample = min(len(samples), round(pad_end * sample_rate))
                if end_sample <= begin_sample:
                    continue
                chunk = self._transcribe(
                    samples[begin_sample:end_sample],
                    language_arg,
                    reference_language,
                    offset=begin_sample / sample_rate,
                    beam_size=3,
                )
                collected.extend(
                    word for word in chunk
                    if pad_start - 0.02 <= word.start_seconds < word.end_seconds <= pad_end + 0.02
                )
            return collected

        begin_sample = max(0, round(start * sample_rate))
        end_sample = min(len(samples), round(end * sample_rate))
        if end_sample <= begin_sample:
            return []
        recovered = self._transcribe(
            samples[begin_sample:end_sample],
            language_arg,
            reference_language,
            offset=begin_sample / sample_rate,
            beam_size=3,
        )
        return [
            word for word in recovered
            if start <= word.start_seconds < word.end_seconds <= end
        ]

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

            # 1,5 sn altındaki doğal başa dönüş nefeslerini kesip iki okuyuşu yapıştırmaz.
            vad_options = VadOptions(min_silence_duration_ms=1500)
            evidence_options = VadOptions(min_silence_duration_ms=250, speech_pad_ms=60)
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

            # 1) İçinde en az 2 ayrı konuşma patlaması (VAD aralığı) bulunan
            #    uzun kelimeleri komşulara taşmadan yeniden çöz.
            stretched_indexes = [
                index for index, item in enumerate(recognized_words)
                if item.end_seconds - item.start_seconds >= STRETCHED_WORD_MIN_SECONDS
            ][:4]
            for index in reversed(stretched_indexes):
                item = recognized_words[index]
                prev_end = recognized_words[index - 1].end_seconds if index > 0 else 0.0
                next_start = recognized_words[index + 1].start_seconds if index + 1 < len(recognized_words) else audio.duration_seconds
                span_start = max(prev_end, item.start_seconds)
                span_end = min(next_start, item.end_seconds)
                if len(_sub_intervals_in_span(span_start, span_end, speech_intervals, min_duration=0.18)) < 2:
                    continue
                recovered = self._decode_span(
                    audio.samples, audio.sample_rate, span_start, span_end,
                    language_arg, reference_language, speech_intervals,
                    split_on_speech=True,
                )
                if recovered and index + 1 < len(recognized_words):
                    next_word = recognized_words[index + 1]
                    if recovered[-1].text == next_word.text and recovered[-1].text != item.text and recovered[-1].end_seconds >= next_start - 0.08:
                        recovered = recovered[:-1]
                if recovered and index > 0:
                    prev_word = recognized_words[index - 1]
                    if recovered[0].text == prev_word.text and recovered[0].text != item.text and recovered[0].start_seconds <= prev_end + 0.08:
                        recovered = recovered[1:]
                if len(recovered) < 2:
                    continue
                candidate = recognized_words[:index] + recovered + recognized_words[index + 1:]
                revised = build_reading_analysis(recognized_words=candidate, **analysis_options)
                if _analysis_improved(analysis["counts"], revised["counts"]):
                    recognized_words = candidate
                    analysis = revised

            # 2) Kelimeler arası ve belirgin ayrı kayıt başı konuşma boşluklarını yeniden çöz.
            gaps = find_untranscribed_speech(
                recognized_words,
                speech_intervals,
                minimum_gap=RECOVERY_MIN_GAP_SECONDS,
                minimum_voiced=RECOVERY_MIN_VOICED_SECONDS,
            )
            if recognized_words:
                first_start = recognized_words[0].start_seconds
                leading_min_gap = min(
                    self.settings.pause_threshold_seconds,
                    self.settings.sentence_pause_threshold_seconds,
                )
                separate_leading = [
                    (sp_start, sp_end)
                    for sp_start, sp_end in speech_intervals
                    if sp_end <= first_start - 0.10 and sp_end - sp_start >= RECOVERY_MIN_VOICED_SECONDS
                ]
                leading_voiced = sum(
                    sp_end - sp_start
                    for sp_start, sp_end in _sub_intervals_in_span(0.0, first_start, speech_intervals, min_duration=0.18)
                )
                if separate_leading or (first_start >= leading_min_gap and leading_voiced >= RECOVERY_MIN_VOICED_SECONDS):
                    gaps.insert(0, (0, 0.0, first_start))

            eligible_gaps = [gap for gap in gaps if gap[2] - gap[1] <= MAX_RECOVERY_GAP_SECONDS][:4]
            for index, start, end in reversed(eligible_gaps):
                recovered = self._decode_span(
                    audio.samples, audio.sample_rate, start, end,
                    language_arg, reference_language, speech_intervals,
                    split_on_speech=False,
                )
                sub_spans = _sub_intervals_in_span(start, end, speech_intervals, min_duration=0.18)
                if len(sub_spans) >= 2 and len(recovered) < len(sub_spans):
                    split_recovered = self._decode_span(
                        audio.samples, audio.sample_rate, start, end,
                        language_arg, reference_language, speech_intervals,
                        split_on_speech=True,
                    )
                    if len(split_recovered) > len(recovered):
                        recovered = split_recovered
                if not recovered:
                    continue
                candidate = recognized_words[:index] + recovered + recognized_words[index:]
                revised = build_reading_analysis(recognized_words=candidate, **analysis_options)
                if _analysis_improved(analysis["counts"], revised["counts"]):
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
        kwargs: dict[str, Any] = dict(
            language=language,
            beam_size=beam_size,
            best_of=1,
            temperature=0.0,
            condition_on_previous_text=False,
            word_timestamps=True,
            vad_filter=vad_options is not None,
            vad_parameters=vad_options,
        )
        try:
            params = inspect.signature(self.model.transcribe).parameters
            if "compression_ratio_threshold" in params:
                kwargs["compression_ratio_threshold"] = 3.2
            if "no_speech_threshold" in params:
                kwargs["no_speech_threshold"] = 0.75
        except (TypeError, ValueError):
            pass

        segments, _ = self.model.transcribe(samples, **kwargs)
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