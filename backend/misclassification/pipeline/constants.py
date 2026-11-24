"""Verdicts, languages and referee calls used across the pipeline."""

# Verdict codes stored in the database (MisclassificationLog.is_misinformation)
# and returned by the API in the "misinformation" field.
ACCURATE = 0
MISINFORMATION = 1
PARTIAL = 2

SUPPORTED_LANGUAGES = ["english", "portuguese", "spanish", "arabic", "turkish"]

# Input length limits (characters, exclusive).
MIN_LENGTH = 10
MAX_LENGTH = 300

# Referee call that opens every answer, per language and verdict.
REFEREE_CALLS = {
    "english": {ACCURATE: "GOAL!", MISINFORMATION: "RED CARD!", PARTIAL: "YELLOW CARD!"},
    "portuguese": {ACCURATE: "GOL!", MISINFORMATION: "CARTÃO VERMELHO!", PARTIAL: "CARTÃO AMARELO!"},
    "spanish": {ACCURATE: "GOL!", MISINFORMATION: "TARJETA ROJA!", PARTIAL: "TARJETA AMARILLA!"},
    "arabic": {ACCURATE: "هدف!", MISINFORMATION: "بطاقة حمراء!", PARTIAL: "بطاقة صفراء!"},
    "turkish": {ACCURATE: "GOL!", MISINFORMATION: "KIRMIZI KART!", PARTIAL: "SARI KART!"},
}

# Models
OPENAI_MODEL = "gpt-4o-mini"
CLIMATEGPT_MODEL = "climategpt4-moe36-int4"
CLIMATEGPT_BASE_URL = "https://models.climategpt.app/v1"
CLIMATEGPT_MAX_TOKENS = 200
CLIMATEGPT_TIMEOUT_S = 15
MIN_ANSWER_CHARS = 40  # shorter ClimateGPT answers are treated as missing

CACHE_TTL_S = 86400  # 24 h
