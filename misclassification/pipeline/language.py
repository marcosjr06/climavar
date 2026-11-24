"""Language detection and helpers. The answer always follows the INPUT language."""

import logging
import re

from langdetect import DetectorFactory, LangDetectException, detect

from . import prompts
from .constants import SUPPORTED_LANGUAGES

logger = logging.getLogger("climavar")

DetectorFactory.seed = 0  # deterministic local detection

ARABIC_RE = re.compile(r"[؀-ۿݐ-ݿࢠ-ࣿ]")

# ISO codes returned by langdetect, mapped to pipeline language names.
_LANGDETECT_MAP = {"en": "english", "pt": "portuguese", "es": "spanish", "ar": "arabic", "tr": "turkish"}


def arabic_ratio(text: str) -> float:
    """Share of letters in the text written in Arabic script (0.0 to 1.0)."""
    letters = [c for c in (text or "") if c.isalpha()]
    if not letters:
        return 0.0
    return sum(1 for c in letters if ARABIC_RE.match(c)) / len(letters)


def is_arabic(text: str) -> bool:
    return arabic_ratio(text) >= 0.3


def language_label(language: str) -> str:
    """Name used inside prompts (Arabic is made explicit as Modern Standard Arabic)."""
    if language and language.lower() == "arabic":
        return "Modern Standard Arabic"
    return language


def detect_language_local(query: str):
    """Offline fallback (no API cost). Returns a supported language or None."""
    try:
        return _LANGDETECT_MAP.get(detect(query))
    except LangDetectException:
        return None


def detect_language(llm, query: str):
    """
    1. Arabic script check (no model call).
    2. GPT-4o-mini.
    3. If the model call fails, local detection with langdetect.
    Returns a supported language or None.
    """
    if is_arabic(query):
        return "arabic"
    try:
        result = llm.invoke(query, system=prompts.LANGUAGE_DETECTION_SYSTEM, temperature=0.0)
    except Exception as exc:
        logger.warning("Language detection via LLM failed (%s); using local fallback", exc)
        return detect_language_local(query)
    result = result.strip().lower()
    for lang in SUPPORTED_LANGUAGES:
        if lang in result:
            return lang
    return None


def ensure_language(llm, text: str, language: str) -> str:
    """Final check: if the input was Arabic and the answer is not, translate it."""
    if not language or language.lower() != "arabic" or arabic_ratio(text) >= 0.5:
        return text
    return llm.invoke(text, system=prompts.ARABIC_TRANSLATION_SYSTEM, temperature=0.0)


_QUESTION_STARTERS = (
    "what", "who", "where", "when", "why", "how",
    "does", "is ", "are ", "do ", "can ", "will ",
    "could ", "would ", "should ", "has ", "have ",
    # Portuguese
    "qual", "quais", "quando", "onde", "como", "por que",
    "é ", "são ", "existe", "pode", "será",
    # Spanish
    "qué", "cuál", "cuándo", "dónde", "cómo", "por qué",
    "es ", "son ", "puede",
    # Arabic
    "هل", "ما ", "ماذا", "لماذا", "كيف", "متى", "أين", "أي ",
    # Turkish
    "ne ", "neden", "niçin", "niye", "nasıl", "kim", "hangi",
    "nerede", "ne zaman", "kaç",
)
_TR_PARTICLES = ("mı", "mi", "mu", "mü", "mıdır", "midir", "mudur", "müdür")


def is_question(query: str) -> bool:
    """Heuristic question detector (question marks, question words, Turkish particles)."""
    text = query.lower().strip()
    words = text.rstrip("?؟.! ").split()
    return (
        text.endswith("?")
        or text.endswith("؟")
        or (bool(words) and words[-1] in _TR_PARTICLES)
        or any(text.startswith(w) for w in _QUESTION_STARTERS)
    )
