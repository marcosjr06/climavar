"""
ClimaVAR text pipeline.

    1. Validate length
    2. In parallel: language detection, climate relevance filter, ClimateGPT
    3. Language decision (input language; interface language as fallback)
    4. Reject unsupported languages and off-topic inputs
    5. If ClimateGPT is unavailable: GPT-4o-mini backup answer
    6. Verdict: 0 accurate, 1 misinformation, 2 partial
       (primary path adds a sanity check for ACCURATE statements)
    7. Football-style answer in the input language
    8. Final Arabic check

Caching and logging are handled by the view, so this module has no side
effects and can be called directly by evaluation scripts.
"""

import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field

from . import prompts
from .constants import (
    ACCURATE,
    MAX_LENGTH,
    MIN_LENGTH,
    REFEREE_CALLS,
    SUPPORTED_LANGUAGES,
)
from .language import detect_language, ensure_language, is_question, language_label


class PipelineRejection(Exception):
    """Input refused by the pipeline (HTTP 400 with a message)."""

    def __init__(self, message: str, reason: str):
        super().__init__(message)
        self.message = message
        self.reason = reason


@dataclass
class CheckResult:
    llm_response: str
    verdict: int
    source: str  # "climategpt" or "backup"
    language: str
    # Diagnostics, returned only in evaluation mode
    detected_language: str = None
    scientific_answer: str = None
    initial_verdict: int = None
    sanity_verdict: int = None
    is_question: bool = None
    timings_ms: dict = field(default_factory=dict)

    def public(self) -> dict:
        return {
            "llm_response": self.llm_response,
            "misinformation": self.verdict,
            "references": [],
            "source": self.source,
        }

    def diagnostics(self) -> dict:
        data = asdict(self)
        data.pop("llm_response")
        return data


def _first_digit(text: str, allowed: str, default: int) -> int:
    for char in text:
        if char in allowed:
            return int(char)
    return default


def is_climate_related(llm, query: str) -> bool:
    result = llm.invoke(
        prompts.CLIMATE_RELEVANCE.replace("{user_question}", query), temperature=0.0
    ).strip().lower()
    rejected = (
        "output: 0" in result
        or result.endswith("\n0")
        or result.endswith(" 0")
        or result == "0"
    )
    return not rejected


def classify_with_climategpt(llm, query: str, scientific_answer: str, skip_sanity=False):
    """Returns (final_verdict, initial_verdict, sanity_verdict_or_None, is_question)."""
    raw = llm.invoke(
        prompts.verdict_user(query, scientific_answer),
        system=prompts.VERDICT_SYSTEM,
        temperature=0.0,
    )
    initial = _first_digit(raw.strip(), "012", ACCURATE)

    question = is_question(query)
    if initial != ACCURATE or question or skip_sanity:
        return initial, initial, None, question

    sanity_raw = llm.invoke(
        prompts.sanity_user(query), system=prompts.SANITY_SYSTEM, temperature=0.0
    ).strip()
    sanity = _first_digit(sanity_raw, "02", None)
    final = sanity if sanity is not None else initial
    return final, initial, sanity, question


def classify_backup(llm, query: str) -> int:
    raw = llm.invoke(
        prompts.backup_verdict_user(query),
        system=prompts.BACKUP_VERDICT_SYSTEM,
        temperature=0.0,
    )
    return _first_digit(raw.strip(), "012", ACCURATE)


def build_football_answer(llm, query: str, scientific_answer: str, verdict: int, language: str) -> str:
    call = REFEREE_CALLS.get(language, REFEREE_CALLS["english"])[verdict]
    lang = language_label(language)
    return llm.invoke(
        prompts.football_user(query, scientific_answer, call, lang, verdict),
        system=prompts.football_system(call, lang, verdict),
        temperature=0.0,
    )


def run_check(
    query: str,
    requested_language: str,
    *,
    llm,
    climategpt,
    force_backup: bool = False,
    skip_sanity: bool = False,
) -> CheckResult:
    timings = {}
    t0 = time.perf_counter()

    # 1. Length
    if not MIN_LENGTH < len(query) < MAX_LENGTH:
        raise PipelineRejection(
            "Input text must be between 10 and 300 characters.", reason="length"
        )

    # 2. Parallel stage. The original text (Arabic included) goes straight to
    #    ClimateGPT; no translation step.
    with ThreadPoolExecutor(max_workers=3) as executor:
        f_lang = executor.submit(detect_language, llm, query)
        f_rel = executor.submit(is_climate_related, llm, query)
        f_cgpt = None if force_backup else executor.submit(climategpt.get_scientific_answer, query)

        detected = f_lang.result()
        relevant = f_rel.result()
        scientific_answer, is_backup = (None, True) if f_cgpt is None else f_cgpt.result()
    timings["parallel_stage"] = round((time.perf_counter() - t0) * 1000)

    # 3. Language decision
    language = detected or requested_language

    # 4. Rejections
    if language not in SUPPORTED_LANGUAGES:
        raise PipelineRejection(
            f"Language '{language}' is not supported yet. ClimaVAR currently "
            f"supports: English, Portuguese, Spanish, Arabic and Turkish.",
            reason="language",
        )
    if not relevant:
        raise PipelineRejection(
            "Query does not contain climate-related topics. "
            "Please rephrase your query to focus on climate-related content.",
            reason="not_climate",
        )

    # 5 and 6. Scientific answer and verdict
    t1 = time.perf_counter()
    initial = sanity = question = None
    if is_backup:
        lang = language_label(language)
        scientific_answer = llm.invoke(
            prompts.backup_answer_user(query, lang),
            system=prompts.backup_answer_system(lang),
            temperature=0.0,
        )
        verdict = classify_backup(llm, query)
    else:
        verdict, initial, sanity, question = classify_with_climategpt(
            llm, query, scientific_answer, skip_sanity=skip_sanity
        )
    timings["verdict_stage"] = round((time.perf_counter() - t1) * 1000)

    # 7 and 8. Answer
    t2 = time.perf_counter()
    answer = build_football_answer(llm, query, scientific_answer, verdict, language)
    answer = ensure_language(llm, answer, language)
    timings["answer_stage"] = round((time.perf_counter() - t2) * 1000)
    timings["total"] = round((time.perf_counter() - t0) * 1000)

    return CheckResult(
        llm_response=answer,
        verdict=verdict,
        source="backup" if is_backup else "climategpt",
        language=language,
        detected_language=detected,
        scientific_answer=scientific_answer,
        initial_verdict=initial,
        sanity_verdict=sanity,
        is_question=question,
        timings_ms=timings,
    )
