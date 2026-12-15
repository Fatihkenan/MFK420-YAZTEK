from __future__ import annotations

import math
import unicodedata
from dataclasses import dataclass
from itertools import groupby
from typing import Any


TURKISH_MARKERS = frozenset("çğıöşüâîûÇĞİÖŞÜÂÎÛ")
TURKISH_COMMON_WORDS = frozenset({
    "ve", "bir", "bu", "için", "ile", "olan", "olarak", "çok", "daha",
    "sonra", "ama", "gibi", "kadar", "de", "da", "mi", "mı",
})

DEFINITE_ERROR_CONFIDENCE = 0.65
REPEAT_MIN_CONFIDENCE = 0.30
MIN_UNTRANSCRIBED_SPEECH_SECONDS = 0.7


def normalize_word(value: str, language: str = "auto") -> str:
    """Normalize a word without discarding valid Turkish or English letters."""
    normalized = unicodedata.normalize("NFC", value).replace("’", "'")
    if language in {"auto", "tr"}:
        normalized = (
            normalized.replace("I", "ı")
            .replace("İ", "i")
            .replace("Â", "a")
            .replace("â", "a")
            .replace("Î", "i")
            .replace("î", "i")
            .replace("Û", "u")
            .replace("û", "u")
        )
    normalized = normalized.casefold()
    return "".join(
        character
        for character in normalized
        if unicodedata.category(character)[0] in {"L", "N"}
    )


def detect_reference_language(value: str) -> str:
    if any(character in TURKISH_MARKERS for character in value):
        return "tr"
    words = {
        normalize_word(part, "tr")
        for part in value.split()
        if normalize_word(part, "tr")
    }
    if words & TURKISH_COMMON_WORDS:
        return "tr"
    return "en"


def edit_distance(left: list[str] | str, right: list[str] | str) -> int:
    previous = list(range(len(right) + 1))
    for left_index, left_value in enumerate(left, start=1):
        current = [left_index]
        for right_index, right_value in enumerate(right, start=1):
            current.append(min(
                current[-1] + 1,
                previous[right_index] + 1,
                previous[right_index - 1] + (left_value != right_value),
            ))
        previous = current
    return previous[-1]


def is_near_asr_variant(reference: str, hypothesis: str) -> bool:
    """Identify a plausible 1-char ASR spelling drift, never an automatic correct."""
    longest = max(len(reference), len(hypothesis))
    if longest < 5:
        return False
    return edit_distance(reference, hypothesis) <= 1


@dataclass(frozen=True)
class RecognizedWord:
    text: str
    start_seconds: float
    end_seconds: float
    confidence: float


@dataclass(frozen=True)
class AlignmentOperation:
    kind: str
    reference_index: int | None
    hypothesis_index: int | None


def _hypothesis_position(
    index: int,
    word_count: int,
    recognized_words: list[RecognizedWord] | None,
    audio_duration_seconds: float | None,
) -> float:
    if recognized_words and audio_duration_seconds and audio_duration_seconds > 0:
        word = recognized_words[index]
        return min(1.0, max(0.0, ((word.start_seconds + word.end_seconds) / 2) / audio_duration_seconds))
    return (index + 0.5) / max(1, word_count)


def align_sequences(
    reference: list[str],
    hypothesis: list[str],
    recognized_words: list[RecognizedWord] | None = None,
    audio_duration_seconds: float | None = None,
    confidence_threshold: float = 0.50,
) -> list[AlignmentOperation]:
    rows = len(reference) + 1
    columns = len(hypothesis) + 1
    scores = [[math.inf] * columns for _ in range(rows)]
    back: list[list[str | None]] = [[None] * columns for _ in range(rows)]
    scores[0][0] = 0.0

    for row in range(1, rows):
        scores[row][0] = scores[row - 1][0] + 1.0
        back[row][0] = "delete"
    for column in range(1, columns):
        scores[0][column] = scores[0][column - 1] + 1.0
        back[0][column] = "insert"

    for row in range(1, rows):
        reference_position = (row - 0.5) / max(1, len(reference))
        for column in range(1, columns):
            reference_word = reference[row - 1]
            hypothesis_word = hypothesis[column - 1]
            exact = reference_word == hypothesis_word
            near = not exact and is_near_asr_variant(reference_word, hypothesis_word)
            confidence = (
                recognized_words[column - 1].confidence
                if recognized_words and column - 1 < len(recognized_words)
                else 1.0
            )
            base_substitution = 0.0 if exact else 0.45 if near else 0.85 if confidence < confidence_threshold else 1.10
            hypothesis_position = _hypothesis_position(
                column - 1,
                len(hypothesis),
                recognized_words,
                audio_duration_seconds,
            )
            position_penalty = abs(reference_position - hypothesis_position) * (0.12 if exact else 0.25)
            diagonal_score = scores[row - 1][column - 1] + base_substitution + position_penalty
            delete_score = scores[row - 1][column] + 1.0
            insert_score = scores[row][column - 1] + 1.0

            if exact:
                candidates = [(diagonal_score, 0, "equal"), (delete_score, 1, "delete"), (insert_score, 2, "insert")]
            elif near:
                candidates = [(diagonal_score, 0, "substitute"), (delete_score, 1, "delete"), (insert_score, 2, "insert")]
            else:
                candidates = [(diagonal_score, 0, "substitute"), (delete_score, 1, "delete"), (insert_score, 2, "insert")]
            best_score, _, best_kind = min(candidates, key=lambda item: (round(item[0], 9), item[1]))
            scores[row][column] = best_score
            back[row][column] = best_kind

    operations: list[AlignmentOperation] = []
    row = len(reference)
    column = len(hypothesis)
    while row > 0 or column > 0:
        kind = back[row][column]
        if kind in {"equal", "substitute"}:
            operations.append(AlignmentOperation(kind, row - 1, column - 1))
            row -= 1
            column -= 1
        elif kind == "insert":
            operations.append(AlignmentOperation("insert", None, column - 1))
            column -= 1
        else:
            operations.append(AlignmentOperation("delete", row - 1, None))
            row -= 1
    operations.reverse()
    return operations


def _boundary_equivalent_groups(
    operations: list[AlignmentOperation],
    reference: list[str],
    hypothesis: list[str],
    max_group_words: int = 4,
) -> list[tuple[list[int], list[int], bool]]:
    """Find word-boundary shifts where words merged or split."""
    groups: list[tuple[list[int], list[int], bool]] = []
    run: list[AlignmentOperation] = []

    def flush() -> None:
        if not run:
            return
        ref_idxs = sorted({
            operation.reference_index
            for operation in run
            if operation.reference_index is not None
        })
        hyp_idxs = sorted({
            operation.hypothesis_index
            for operation in run
            if operation.hypothesis_index is not None
        })
        if not ref_idxs or not hyp_idxs:
            run.clear()
            return

        used_ref: set[int] = set()
        used_hyp: set[int] = set()

        def collect_matches(allow_near: bool) -> None:
            ref_count = len(ref_idxs)
            hyp_count = len(hyp_idxs)
            span_pairs = [
                (r_start, r_end, h_start, h_end)
                for r_start in range(ref_count)
                for r_end in range(r_start + 1, min(ref_count, r_start + max_group_words) + 1)
                for h_start in range(hyp_count)
                for h_end in range(h_start + 1, min(hyp_count, h_start + max_group_words) + 1)
                if (
                    ((r_end - r_start) >= 2 or (h_end - h_start) >= 2)
                    if not allow_near
                    else (r_end - r_start) != (h_end - h_start)
                )
            ]
            span_pairs.sort(key=lambda item: -((item[1] - item[0]) + (item[3] - item[2])))

            for r_start, r_end, h_start, h_end in span_pairs:
                sub_ref = ref_idxs[r_start:r_end]
                sub_hyp = hyp_idxs[h_start:h_end]
                if any(idx in used_ref for idx in sub_ref) or any(idx in used_hyp for idx in sub_hyp):
                    continue
                expected_joined = "".join(reference[idx] for idx in sub_ref)
                recognized_joined = "".join(hypothesis[idx] for idx in sub_hyp)
                if not allow_near:
                    if expected_joined == recognized_joined:
                        groups.append((sub_ref, sub_hyp, True))
                        used_ref.update(sub_ref)
                        used_hyp.update(sub_hyp)
                else:
                    if (
                        len(expected_joined) >= 7
                        and edit_distance(expected_joined, recognized_joined) <= 1
                    ):
                        groups.append((sub_ref, sub_hyp, False))
                        used_ref.update(sub_ref)
                        used_hyp.update(sub_hyp)

        collect_matches(allow_near=False)
        collect_matches(allow_near=True)
        run.clear()

    for operation in operations:
        if operation.kind == "equal":
            flush()
        else:
            run.append(operation)
    flush()
    return groups


def _words_match_for_return(expected_words: list[str], spoken_words: list[str]) -> bool:
    if len(expected_words) != len(spoken_words):
        return False
    exact_matches = 0
    for expected, spoken in zip(expected_words, spoken_words):
        if expected == spoken:
            exact_matches += 1
        elif not is_near_asr_variant(expected, spoken):
            return False
    return exact_matches >= 1


def _detect_reading_returns(
    operations: list[AlignmentOperation],
    reference: list[str],
    hypothesis: list[str],
    recognized_words: list[RecognizedWord],
    confidence_threshold: float,
    extra_trusted_reference: set[int] | None = None,
) -> list[tuple[int, int, int, list[int]]]:
    """Find confident insertions explained by rereading a matched passage."""
    trusted_reference = {
        operation.reference_index
        for operation in operations
        if operation.kind == "equal" and operation.hypothesis_index is not None
        and recognized_words[operation.hypothesis_index].confidence >= confidence_threshold
    }
    if extra_trusted_reference:
        trusted_reference |= extra_trusted_reference

    returns: list[tuple[int, int, int, list[int]]] = []
    cut = 0
    for kind, group in groupby(operations, key=lambda operation: operation.kind):
        run = list(group)
        if kind != "insert":
            last_reference = run[-1].reference_index
            assert last_reference is not None
            cut = last_reference + 1
            continue

        indexes = [operation.hypothesis_index for operation in run if operation.hypothesis_index is not None]
        if len(indexes) < 2 or any(recognized_words[index].confidence < confidence_threshold for index in indexes):
            continue

        inserted = [hypothesis[index] for index in indexes]
        if len(set(inserted)) < 2:
            continue

        # A monotonic alignment may split the two readings at any word.
        # At that split, the surplus audio can be the tail followed by the head.
        matches = []
        for size in range(2, min(len(inserted), len(reference)) + 1):
            if len(inserted) % size:
                continue
            copies = len(inserted) // size
            if inserted[:size] * copies != inserted:
                continue
            for start in range(max(0, cut - size), min(cut, len(reference) - size) + 1):
                end = start + size
                if not _words_match_for_return(reference[cut:end] + reference[start:cut], inserted[:size]):
                    continue
                if all(index in trusted_reference for index in range(start, end)):
                    matches.append((start, end, copies))
            if matches:
                break

        if not matches:
            # A reader can revisit an earlier phrase and then jump back to where they left off.
            size = len(inserted)
            if any(reference[start:start + size] == inserted for start in range(cut, len(reference) - size + 1)):
                continue
            for start in range(cut - size):
                end = start + size
                if _words_match_for_return(reference[start:end], inserted) and all(index in trusted_reference for index in range(start, end)):
                    matches.append((start, end, 1))

        if not matches:
            # Handle compound words split/merged by ASR (e.g., "gök yüzünde" vs "gökyüzünde") inside a return.
            inserted_joined = "".join(inserted)
            if len(inserted_joined) >= 6:
                forward_joined = "".join(reference[cut:])
                if inserted_joined not in forward_joined:
                    for size in range(2, min(len(inserted) + 1, len(reference)) + 1):
                        for start in range(max(0, cut - size), min(cut, len(reference) - size) + 1):
                            end = start + size
                            rotated_joined = "".join(reference[cut:end] + reference[start:cut])
                            if rotated_joined == inserted_joined and all(index in trusted_reference for index in range(start, end)):
                                matches.append((start, end, 1))
                        if matches:
                            break
                    if not matches:
                        for size in range(2, min(len(inserted) + 1, cut) + 1):
                            for start in range(0, cut - size + 1):
                                end = start + size
                                if "".join(reference[start:end]) == inserted_joined and all(index in trusted_reference for index in range(start, end)):
                                    matches.append((start, end, 1))
                            if matches:
                                break

        if len(matches) == 1:
            start, end, copies = matches[0]
            returns.append((start, end, copies, indexes))
    return returns


def _gap_evidence(start: float, end: float, speech_intervals: list[tuple[float, float]]) -> tuple[float, float]:
    """Return longest continuous silence and total voiced time in a word gap."""
    if end <= start:
        return 0.0, 0.0
    cursor = start
    longest_silence = voiced = 0.0
    for speech_start, speech_end in speech_intervals:
        if speech_end <= cursor:
            continue
        if speech_start >= end:
            break
        overlap_start = max(cursor, speech_start)
        overlap_end = min(end, speech_end)
        longest_silence = max(longest_silence, overlap_start - cursor)
        voiced += overlap_end - overlap_start
        cursor = overlap_end
    return max(longest_silence, end - cursor), voiced


def find_untranscribed_speech(
    recognized_words: list[RecognizedWord],
    speech_intervals: list[tuple[float, float]],
    minimum_gap: float,
    minimum_voiced: float = MIN_UNTRANSCRIBED_SPEECH_SECONDS,
) -> list[tuple[int, float, float]]:
    gaps = []
    for index in range(1, len(recognized_words)):
        start = recognized_words[index - 1].end_seconds
        end = recognized_words[index].start_seconds
        if end - start >= minimum_gap:
            _, voiced = _gap_evidence(start, end, speech_intervals)
            if voiced >= minimum_voiced:
                gaps.append((index, start, end))
    return gaps


def build_reading_analysis(
    reference_text: str,
    recognized_words: list[RecognizedWord],
    audio_duration_seconds: float,
    confidence_threshold: float,
    pause_threshold_seconds: float,
    sentence_pause_threshold_seconds: float,
    min_assessable_ratio: float,
    speech_intervals: list[tuple[float, float]] | None = None,
) -> dict[str, Any]:
    language = detect_reference_language(reference_text)
    reference_surface_all = reference_text.split()
    normalized_all = [normalize_word(word, language) for word in reference_surface_all]
    reference_indexes = [index for index, word in enumerate(normalized_all) if word]
    reference_surface = [reference_surface_all[index] for index in reference_indexes]
    reference = [normalized_all[index] for index in reference_indexes]
    hypothesis = [normalize_word(word.text, language) for word in recognized_words]
    operations = align_sequences(
        reference,
        hypothesis,
        recognized_words,
        audio_duration_seconds,
        confidence_threshold,
    )
    operation_positions = {id(operation): index for index, operation in enumerate(operations)}

    results: list[dict[str, Any]] = [
        {
            "index": original_index,
            "reference": surface,
            "recognized": None,
            "normalizedExpected": normalized,
            "normalizedRecognized": None,
            "status": "uncertain",
            "confidence": None,
            "startSeconds": None,
            "endSeconds": None,
            "durationSeconds": None,
            "effectiveDurationSeconds": None,
            "pauseBeforeSeconds": 0.0,
            "repeatCount": 0,
            "isCorrect": False,
            "evidence": "ASR hizalaması bu kelime için yeterli kanıt üretmedi.",
        }
        for original_index, surface, normalized in zip(reference_indexes, reference_surface, reference)
    ]
    result_by_reference = {reference_index: results[index] for index, reference_index in enumerate(range(len(reference)))}

    aligned_operations = [
        operation
        for operation in operations
        if operation.reference_index is not None and operation.hypothesis_index is not None
    ]
    for operation in aligned_operations:
        assert operation.reference_index is not None and operation.hypothesis_index is not None
        word = recognized_words[operation.hypothesis_index]
        result = result_by_reference[operation.reference_index]
        normalized_recognized = hypothesis[operation.hypothesis_index]
        result.update({
            "recognized": word.text,
            "normalizedRecognized": normalized_recognized,
            "confidence": round(word.confidence, 4),
            "startSeconds": round(word.start_seconds, 3),
            "endSeconds": round(word.end_seconds, 3),
            "durationSeconds": round(max(0.0, word.end_seconds - word.start_seconds), 3),
            "effectiveDurationSeconds": round(max(0.0, word.end_seconds - word.start_seconds), 3),
        })
        if operation.kind == "equal":
            result["status"] = "correct"
            result["isCorrect"] = True
            result["evidence"] = "ASR çıktısı beklenen kelimeyle birebir eşleşti."
        elif word.confidence < confidence_threshold:
            result["status"] = "uncertain"
            result["evidence"] = "ASR kelime güveni eşik altında; kesin hata sayılmadı."
        elif is_near_asr_variant(reference[operation.reference_index], normalized_recognized):
            result["status"] = "uncertain"
            result["evidence"] = "Algılanan biçim beklenen kelimeye çok yakın; 1 harflik ASR sapması olabileceği için kesin hata sayılmadı."
        elif word.confidence >= DEFINITE_ERROR_CONFIDENCE:
            result["status"] = "error"
            result["evidence"] = "Yüksek güvenli ASR çıktısı beklenen kelimeden açıkça farklı; yanlış okuma olarak işaretlendi."
        else:
            result["status"] = "uncertain"
            result["evidence"] = "ASR farklı bir kelime üretti ancak güven skoru kesin hata eşiğinin altında."

    boundary_groups = _boundary_equivalent_groups(operations, reference, hypothesis)
    boundary_reference_indexes = {
        index
        for reference_indexes, _, _ in boundary_groups
        for index in reference_indexes
    }
    boundary_hypothesis_indexes = {
        index
        for _, hypothesis_indexes, _ in boundary_groups
        for index in hypothesis_indexes
    }
    boundary_trusted_reference: set[int] = set()
    for group_reference_indexes, group_hypothesis_indexes, is_exact_boundary in boundary_groups:
        group_words = [recognized_words[index] for index in group_hypothesis_indexes]
        group_confidence = min(word.confidence for word in group_words)
        group_start = min(word.start_seconds for word in group_words)
        group_end = max(word.end_seconds for word in group_words)
        total_characters = sum(len(reference[index]) for index in group_reference_indexes)
        consumed_characters = 0
        recognized_surface = " ".join(word.text for word in group_words)
        normalized_recognized = "".join(hypothesis[index] for index in group_hypothesis_indexes)
        for reference_index in group_reference_indexes:
            result = result_by_reference[reference_index]
            start_ratio = consumed_characters / max(1, total_characters)
            consumed_characters += len(reference[reference_index])
            end_ratio = consumed_characters / max(1, total_characters)
            start_seconds = group_start + (group_end - group_start) * start_ratio
            end_seconds = group_start + (group_end - group_start) * end_ratio
            result.update({
                "recognized": recognized_surface,
                "normalizedRecognized": normalized_recognized,
                "confidence": round(group_confidence, 4),
                "startSeconds": round(start_seconds, 3),
                "endSeconds": round(end_seconds, 3),
                "durationSeconds": round(max(0.0, end_seconds - start_seconds), 3),
                "effectiveDurationSeconds": round(max(0.0, end_seconds - start_seconds), 3),
            })
            if is_exact_boundary and group_confidence >= confidence_threshold:
                result["status"] = "correct"
                result["isCorrect"] = True
                result["evidence"] = "Kelime sınırı birleşik çözüldü; karakter dizisi beklenen ifadeyle aynı."
                boundary_trusted_reference.add(reference_index)
            else:
                result["status"] = "uncertain"
                result["isCorrect"] = False
                result["evidence"] = "Kelime sınırı eşleşiyor ancak güven skoru düşük; kesin sınıflandırılmadı."

    deletion_operations = [
        operation
        for operation in operations
        if operation.kind == "delete" and operation.reference_index is not None
    ]
    first_hypothesis_position = next(
        (index for index, operation in enumerate(operations) if operation.hypothesis_index is not None),
        None,
    )
    last_hypothesis_position = next(
        (index for index in range(len(operations) - 1, -1, -1) if operations[index].hypothesis_index is not None),
        None,
    )
    leading_silence = max(0.0, recognized_words[0].start_seconds) if recognized_words else audio_duration_seconds
    trailing_silence = max(0.0, audio_duration_seconds - recognized_words[-1].end_seconds) if recognized_words else audio_duration_seconds
    possible_start_clipping = False
    possible_end_clipping = False

    for operation in deletion_operations:
        assert operation.reference_index is not None
        if operation.reference_index in boundary_reference_indexes:
            continue
        position = operation_positions[id(operation)]
        result = result_by_reference[operation.reference_index]
        if first_hypothesis_position is not None and position < first_hypothesis_position and leading_silence <= 0.30:
            possible_start_clipping = True
            result["evidence"] = "Kayıt ilk algılanan kelimeyle hemen başladığı için metnin başlangıcı kesilmiş olabilir."
        elif last_hypothesis_position is not None and position > last_hypothesis_position and trailing_silence <= 0.30:
            possible_end_clipping = True
            result["evidence"] = "Kayıt son algılanan kelimeden hemen sonra bittiği için metnin sonu kesilmiş olabilir."
        else:
            prev_hyp_op = next(
                (candidate for candidate in reversed(operations[:position]) if candidate.hypothesis_index is not None),
                None,
            )
            next_hyp_op = next(
                (candidate for candidate in operations[position + 1:] if candidate.hypothesis_index is not None),
                None,
            )
            has_anchor = prev_hyp_op is not None or next_hyp_op is not None
            left_reliable = (
                prev_hyp_op is None
                or (
                    prev_hyp_op.kind == "equal"
                    and recognized_words[prev_hyp_op.hypothesis_index].confidence >= confidence_threshold
                )
            )
            right_reliable = (
                next_hyp_op is None
                or (
                    next_hyp_op.kind == "equal"
                    and recognized_words[next_hyp_op.hypothesis_index].confidence >= confidence_threshold
                )
            )
            if has_anchor and left_reliable and right_reliable:
                result["status"] = "missing"
                result["evidence"] = "Beklenen kelime için konuşmada karşılık bulunamadı; kelime atlanmış."
            else:
                result["status"] = "uncertain"
                result["evidence"] = "Komşu kelimelerin ASR güveni düşük veya hizalama zayıf olduğu için atlama kesin sayılmadı."

    reading_returns = _detect_reading_returns(
        operations, reference, hypothesis, recognized_words, confidence_threshold,
        extra_trusted_reference=boundary_trusted_reference,
    )
    return_word_indexes = {index for _, _, _, indexes in reading_returns for index in indexes}
    sentence_returns = sum(
        copies for start, _, copies, _ in reading_returns
        if start == 0 or reference_surface[start - 1].endswith((".", "!", "?"))
    )
    total_returns = sum(copies for _, _, copies, _ in reading_returns)

    extra_words = 0
    extra_word_details: list[dict[str, Any]] = []
    for operation in operations:
        if operation.kind != "insert" or operation.hypothesis_index is None:
            continue
        if operation.hypothesis_index in boundary_hypothesis_indexes or operation.hypothesis_index in return_word_indexes:
            continue
        inserted = recognized_words[operation.hypothesis_index]
        position = operation_positions[id(operation)]
        previous_reference = next((candidate.reference_index for candidate in reversed(operations[:position]) if candidate.reference_index is not None), None)
        following_reference = next((candidate.reference_index for candidate in operations[position + 1:] if candidate.reference_index is not None), None)
        normalized_inserted = hypothesis[operation.hypothesis_index]
        repeat_reference = next((
            candidate
            for candidate in (previous_reference, following_reference)
            if candidate is not None and normalized_inserted == reference[candidate]
        ), None)
        repeat_min_conf = min(confidence_threshold, REPEAT_MIN_CONFIDENCE)
        if repeat_reference is not None and inserted.confidence >= repeat_min_conf:
            repeated_result = result_by_reference[repeat_reference]
            repeated_result["repeatCount"] += 1
            if repeated_result["isCorrect"]:
                repeated_result["status"] = "repeat"
                repeated_result["startSeconds"] = round(min(repeated_result["startSeconds"], inserted.start_seconds), 3)
                repeated_result["endSeconds"] = round(max(repeated_result["endSeconds"], inserted.end_seconds), 3)
                repeated_result["effectiveDurationSeconds"] = round(repeated_result["endSeconds"] - repeated_result["startSeconds"], 3)
                repeated_result["evidence"] = "Aynı kelime art arda yeniden algılandı."
            continue
        if inserted.confidence < confidence_threshold:
            extra_word_details.append({
                "recognized": inserted.text,
                "status": "uncertain",
                "confidence": round(inserted.confidence, 4),
                "startSeconds": round(inserted.start_seconds, 3),
                "endSeconds": round(inserted.end_seconds, 3),
            })
            continue
        is_definite_extra = inserted.confidence >= DEFINITE_ERROR_CONFIDENCE
        if is_definite_extra:
            extra_words += 1
        extra_word_details.append({
            "recognized": inserted.text,
            "status": "extra" if is_definite_extra else "uncertain",
            "confidence": round(inserted.confidence, 4),
            "startSeconds": round(inserted.start_seconds, 3),
            "endSeconds": round(inserted.end_seconds, 3),
            "evidence": (
                "Metinde olmayan fazladan kelime yüksek güvenle algılandı."
                if is_definite_extra
                else "Fazladan ASR çıktısı düşük güvenli; kesin hata sayılmadı."
            ),
        })

    untranscribed_speech = bool(find_untranscribed_speech(
        recognized_words, speech_intervals, min(pause_threshold_seconds, sentence_pause_threshold_seconds),
    )) if speech_intervals is not None else False
    pause_events: list[dict[str, Any]] = []
    previous_aligned: AlignmentOperation | None = None
    for operation in aligned_operations:
        if previous_aligned is not None:
            assert previous_aligned.hypothesis_index is not None
            assert previous_aligned.reference_index is not None
            assert operation.hypothesis_index is not None
            assert operation.reference_index is not None
            previous_word = recognized_words[previous_aligned.hypothesis_index]
            current_word = recognized_words[operation.hypothesis_index]
            gap = max(0.0, current_word.start_seconds - previous_word.end_seconds)
            first_gap_index = previous_aligned.hypothesis_index + 1
            # A word excluded from the reference alignment still interrupts silence.
            if first_gap_index < operation.hypothesis_index or speech_intervals is not None:
                gap = max(
                    _gap_evidence(
                        recognized_words[index - 1].end_seconds, recognized_words[index].start_seconds,
                        speech_intervals or [],
                    )[0]
                    for index in range(first_gap_index, operation.hypothesis_index + 1)
                )
            previous_surface = reference_surface[previous_aligned.reference_index]
            threshold = sentence_pause_threshold_seconds if previous_surface.rstrip().endswith((".", "!", "?")) else pause_threshold_seconds
            result = result_by_reference[operation.reference_index]
            result["pauseBeforeSeconds"] = round(gap, 3)
            if result["durationSeconds"] is not None:
                result["effectiveDurationSeconds"] = round(result["durationSeconds"] + gap, 3)
            if gap > threshold:
                pause_events.append({
                    "afterReferenceIndex": reference_indexes[previous_aligned.reference_index],
                    "beforeReferenceIndex": reference_indexes[operation.reference_index],
                    "durationSeconds": round(gap, 3),
                    "thresholdSeconds": round(threshold, 3),
                    "afterSentencePunctuation": previous_surface.rstrip().endswith((".", "!", "?")),
                })
                if result["isCorrect"] and result["status"] != "repeat":
                    result["status"] = "pause"
                    result["evidence"] = f"Önceki kelimeden sonra {gap:.2f} sn sessizlik ölçüldü (eşik {threshold:.2f} sn)."
        previous_aligned = operation

    substitutions = sum(
        operation.kind == "substitute"
        and operation.reference_index not in boundary_reference_indexes
        and operation.hypothesis_index not in boundary_hypothesis_indexes
        for operation in operations
    )
    deletions = sum(
        operation.kind == "delete" and operation.reference_index not in boundary_reference_indexes
        for operation in operations
    )
    insertions = sum(
        operation.kind == "insert" and operation.hypothesis_index not in boundary_hypothesis_indexes
        for operation in operations
    )
    correct = sum(bool(result["isCorrect"]) for result in results)
    errors = sum(result["status"] == "error" for result in results)
    missing = sum(result["status"] == "missing" for result in results)
    uncertain = sum(result["status"] == "uncertain" for result in results)
    repeats = sum(int(result["repeatCount"]) for result in results)
    pauses = sum(result["status"] == "pause" for result in results)
    assessable = correct + errors + missing
    assessable_ratio = assessable / len(reference) if reference else 0.0
    accuracy = round(correct / len(reference) * 100, 1) if reference and assessable_ratio >= min_assessable_ratio else None
    assessable_accuracy = round(correct / assessable * 100, 1) if assessable else None
    correct_wpm = round(correct / (audio_duration_seconds / 60), 1) if audio_duration_seconds > 0 and assessable_ratio >= min_assessable_ratio else None
    reference_characters = "".join(reference)
    hypothesis_characters = "".join(hypothesis)

    warnings: list[str] = []
    if uncertain:
        warnings.append(f"{uncertain} kelime düşük veya sınırda ASR kanıtı nedeniyle kesin sınıflandırılmadı.")
    if possible_start_clipping:
        warnings.append("Kaydın başlangıcı kesilmiş olabilir; ilk kelimeler kesin hata sayılmadı.")
    if possible_end_clipping:
        warnings.append("Kaydın sonu kesilmiş olabilir; son kelimeler kesin hata sayılmadı.")
    if accuracy is None:
        warnings.append("Değerlendirilebilir kelime oranı yetersiz; doğruluk ve hız yayımlanmadı.")
    if untranscribed_speech:
        warnings.append("Kaydın bir bölümünde konuşma algılandı ancak kelimeler doğrulanamadı. Bu bölümde başa dönüş belirlenemedi.")

    return_count_known = total_returns > 0 or not untranscribed_speech

    return {
        "alignmentVersion": "4.3-repeat-return-enhanced",
        "referenceLanguage": language,
        "referenceWordCount": len(reference),
        "transcript": " ".join(word.text for word in recognized_words),
        "durationSeconds": round(audio_duration_seconds, 3),
        "accuracyPercent": accuracy,
        "assessableAccuracyPercent": assessable_accuracy,
        "assessableWordRatio": round(assessable_ratio, 4),
        "correctWordsPerMinute": correct_wpm,
        "speedBasis": "Tüm kayıt süresi içindeki doğrulanmış doğru kelime sayısı.",
        "definiteErrorPolicy": "Yüksek güvenli ASR çıktısı beklenen kelimeden açıkça farklıysa doğrudan yanlış okuma sayılır.",
        "sessionWer": round((substitutions + deletions + insertions) / max(1, len(reference)), 4),
        "sessionCer": round(edit_distance(reference_characters, hypothesis_characters) / max(1, len(reference_characters)), 4),
        "recordingBoundary": {
            "leadingSilenceSeconds": round(leading_silence, 3),
            "trailingSilenceSeconds": round(trailing_silence, 3),
            "possibleStartClipping": possible_start_clipping,
            "possibleEndClipping": possible_end_clipping,
        },
        "counts": {
            "correct": correct,
            "errors": errors,
            "missing": missing,
            "extra": extra_words,
            "repeats": repeats,
            "pauses": pauses,
            "uncertain": uncertain,
            "wordLevelReturns": total_returns - sentence_returns if return_count_known else None,
            "sentenceLevelReturns": sentence_returns if return_count_known else None,
        },
        "words": results,
        "extraWords": extra_word_details,
        "pauseEvents": pause_events,
        "warnings": warnings,
    }