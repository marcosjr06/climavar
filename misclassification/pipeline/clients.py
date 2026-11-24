"""Thin clients for the two language-model providers."""

import logging

from openai import OpenAI

from .constants import (
    CLIMATEGPT_BASE_URL,
    CLIMATEGPT_MAX_TOKENS,
    CLIMATEGPT_MODEL,
    CLIMATEGPT_TIMEOUT_S,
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
    ClimateGPT is unavailable or returns nothing, and the pipeline then
    switches to the GPT-4o-mini backup path.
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

            # climategpt4-moe36-int4 is a reasoning model: with a small token
            # budget the scientific text often arrives in "reasoning_content"
            # and "content" is empty, so both are accepted.
            extra = getattr(message, "model_extra", None) or {}
            answer = (
                message.content
                or getattr(message, "reasoning_content", None)
                or extra.get("reasoning_content")
                or extra.get("reasoning")
            )
            if not answer or not answer.strip():
                logger.warning("ClimateGPT empty answer (finish_reason=%s)", choice.finish_reason)
                return None, True
            return answer.strip(), False

        except Exception as exc:  # network error, 5xx, timeout, auth
            logger.warning("ClimateGPT unavailable: %s: %s", type(exc).__name__, exc)
            return None, True
