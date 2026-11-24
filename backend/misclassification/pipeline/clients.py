"""Thin clients for the two language-model providers."""

import logging

from openai import OpenAI

from .constants import (
    CLIMATEGPT_BASE_URL,
    CLIMATEGPT_MAX_TOKENS,
    CLIMATEGPT_MODEL,
    CLIMATEGPT_TIMEOUT_S,
    MIN_ANSWER_CHARS,
)

logger = logging.getLogger("climavar")


class LLMClient:
    """General-purpose model (GPT-4o-mini) used for auxiliary tasks and as backup."""

    def __init__(self, client: OpenAI, model: str, temperature: float = 0.2):
        self.client = client
        self.model = model
        self.temperature = temperature

    def invoke(self, prompt: str, system: str = None, temperature: float = None) -> str:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        res = self.client.chat.completions.create(
            model=self.model,
            temperature=self.temperature if temperature is None else temperature,
            messages=messages,
        )
        return res.choices[0].message.content.strip()


class ClimateGPTClient:
    """
    Client for ClimateGPT (Erasmus.AI), the domain-specific climate model.

    get_scientific_answer returns (answer, is_backup). is_backup is True when
    ClimateGPT is unavailable or returns no usable text (shorter than
    MIN_ANSWER_CHARS), and the pipeline then switches to the GPT-4o-mini
    backup path.
    """

    def __init__(self, api_key: str):
        self.api_key = api_key
        self.model = CLIMATEGPT_MODEL
        self.client = OpenAI(api_key=api_key or "missing", base_url=CLIMATEGPT_BASE_URL)

    def get_scientific_answer(self, query: str):
        try:
            response = self.client.chat.completions.create(
                model=self.model,
                max_tokens=CLIMATEGPT_MAX_TOKENS,
                messages=[{"role": "user", "content": query}],
                extra_headers={"x-litellm-api-key": self.api_key},
                timeout=CLIMATEGPT_TIMEOUT_S,
            )
            choice = response.choices[0]
            message = choice.message

            # climategpt4-moe36-int4 is a reasoning model. With a small token
            # budget it often spends most tokens reasoning and the final text
            # is cut short (finish_reason == "length"), e.g. "The" or half a
            # sentence, while the reasoning text holds the full explanation.
            # Rules: use the final text when it finished normally; when it was
            # cut, use whichever of final text and reasoning is longer. Texts
            # shorter than MIN_ANSWER_CHARS are not usable (backup path).
            extra = getattr(message, "model_extra", None) or {}
            content = (message.content or "").strip()
            reasoning = (
                getattr(message, "reasoning_content", None)
                or extra.get("reasoning_content")
                or extra.get("reasoning")
                or ""
            ).strip()
            truncated = choice.finish_reason == "length"
            if not truncated and len(content) >= MIN_ANSWER_CHARS:
                answer = content
            else:
                answer = max(content, reasoning, key=len)
            if len(answer) >= MIN_ANSWER_CHARS:
                return answer, False
            logger.warning(
                "ClimateGPT answer too short (content=%d chars, reasoning=%d chars, finish_reason=%s)",
                len(content), len(reasoning), choice.finish_reason,
            )
            return None, True

        except Exception as exc:  # network error, 5xx, timeout, auth
            logger.warning("ClimateGPT unavailable: %s: %s", type(exc).__name__, exc)
            return None, True
