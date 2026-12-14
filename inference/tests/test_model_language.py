from pathlib import Path

import numpy as np
import pytest

from app.alignment import RecognizedWord
from app.audio import DecodedAudio
from app.config import Settings
from app.model import ModelUnavailableError, SpeechEngine


def ready_engine(language: str) -> SpeechEngine:
    engine = SpeechEngine(Settings(model_language=language))
    engine.processor = object()
    engine.model = object()
    engine.ffmpeg_path = "ffmpeg"
    return engine


def test_english_text_is_not_scored_with_turkish_acoustic_model():
    engine = ready_engine("tr")
    with pytest.raises(ModelUnavailableError, match="İngilizce"):
        engine.analyze(Path("not-used.wav"), "This is a short reading text.")


def test_turkish_text_is_not_scored_with_english_acoustic_model():
    engine = ready_engine("en")
    with pytest.raises(ModelUnavailableError, match="Türkçe"):
        engine.analyze(Path("not-used.wav"), "Bu bir kısa okuma metnidir.")


def test_redecodes_speech_missing_from_first_transcript(monkeypatch):
    engine = ready_engine("tr")
    samples = np.zeros(16000 * 9, dtype=np.float32)
    monkeypatch.setattr("app.model.decode_to_mono_16khz", lambda *_: DecodedAudio(samples, 16000, 9.0, 1.0))
    monkeypatch.setattr("faster_whisper.vad.get_speech_timestamps", lambda *_, **__: [{"start": 0, "end": len(samples)}])
    calls = []

    def transcribe(samples, language, reference_language, *, offset=0.0, beam_size=1, vad_options=None):
        calls.append((len(samples), offset, beam_size))
        if beam_size == 1:
            return [
                RecognizedWord("kuşlar", 0.5, 1.0, 0.95),
                RecognizedWord("bahçede", 1.0, 1.7, 0.64),
                RecognizedWord("öttü", 1.7, 2.1, 0.95),
                RecognizedWord("yavrular", 5.6, 6.3, 0.95),
                RecognizedWord("uyandı", 6.3, 7.0, 0.95),
            ]
        return [
            RecognizedWord("kuşlar", offset + 0.3, offset + 0.8, 0.95),
            RecognizedWord("bahçede", offset + 0.8, offset + 1.5, 0.95),
        ]

    monkeypatch.setattr(engine, "_transcribe", transcribe)
    result = engine.analyze(Path("not-used.wav"), "Kuşlar bahçede öttü. Yavrular uyandı.")
    assert len(calls) == 2
    assert calls[1][1:] == (2.1, 3)
    assert result["counts"]["sentenceLevelReturns"] == 1
    assert result["counts"]["pauses"] == 0
    assert result["counts"]["extra"] == 0
