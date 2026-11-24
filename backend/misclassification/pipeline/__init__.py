"""ClimaVAR text fact-checking pipeline."""

import os
from functools import lru_cache

from openai import OpenAI

from .clients import ClimateGPTClient, LLMClient
from .constants import OPENAI_MODEL
from .orchestrator import CheckResult, PipelineRejection, run_check


@lru_cache(maxsize=1)
def get_clients():
    """Create the model clients once per process (lazily, so imports never fail)."""
    llm = LLMClient(OpenAI(api_key=os.getenv("OPENAI_API_KEY")), model=OPENAI_MODEL)
    climategpt = ClimateGPTClient(api_key=os.getenv("CLIMATEGPT_API_KEY"))
    return llm, climategpt


__all__ = ["CheckResult", "PipelineRejection", "get_clients", "run_check"]
