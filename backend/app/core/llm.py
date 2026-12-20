from __future__ import annotations

import os
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import litellm

from app.core.config import Settings, get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

# Silence noisy litellm telemetry & drop unsupported params per-model (e.g. temperature on Gemini 3.5)
litellm.telemetry = False
litellm.drop_params = True


@dataclass
class LLMResponse:
    content: str
    model: str
    provider: str
    usage: dict[str, int]


class LLMClient:
    """Unified async LLM client supporting OpenAI, Anthropic, Gemini, Ollama, and deterministic mock fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.provider = self.settings.resolved_llm_provider()
        self._sync_env_keys()

    def _sync_env_keys(self) -> None:
        if self.settings.openai_api_key:
            os.environ.setdefault("OPENAI_API_KEY", self.settings.openai_api_key)
        if self.settings.anthropic_api_key:
            os.environ.setdefault("ANTHROPIC_API_KEY", self.settings.anthropic_api_key)
        if self.settings.gemini_api_key:
            os.environ.setdefault("GEMINI_API_KEY", self.settings.gemini_api_key)

    def _model_string(self) -> str:
        model = self.settings.llm_model
        if self.provider == "anthropic" and not model.startswith("anthropic/"):
            return f"anthropic/{model}" if "claude" in model else "anthropic/claude-3-5-sonnet-latest"
        if self.provider == "gemini" and not model.startswith("gemini/"):
            return f"gemini/{model}" if "gemini" in model else "gemini/gemini-3.5-flash-lite"
        if self.provider == "ollama" and not model.startswith("ollama/"):
            return f"ollama/{model}"
        return model

    async def complete(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = None,
        max_tokens: int | None = None,
        fallback_content: str = "",
    ) -> LLMResponse:
        """Execute an LLM completion with automatic graceful fallback."""
        if self.provider == "mock":
            return LLMResponse(
                content=fallback_content,
                model="alphalens-deterministic-synthesizer",
                provider="mock",
                usage={"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            )

        model = self._model_string()
        kwargs: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature if temperature is not None else self.settings.llm_temperature,
        }
        if max_tokens is not None:
            kwargs["max_tokens"] = max_tokens
        if self.provider == "ollama":
            kwargs["api_base"] = self.settings.ollama_base_url

        try:
            resp = await litellm.acompletion(**kwargs)
            content = resp.choices[0].message.content or ""
            usage = {
                "prompt_tokens": getattr(resp.usage, "prompt_tokens", 0) or 0,
                "completion_tokens": getattr(resp.usage, "completion_tokens", 0) or 0,
                "total_tokens": getattr(resp.usage, "total_tokens", 0) or 0,
            }
            return LLMResponse(
                content=content,
                model=model,
                provider=self.provider,
                usage=usage,
            )
        except Exception as exc:
            logger.warning("llm_call_failed_using_fallback", provider=self.provider, error=str(exc))
            return LLMResponse(
                content=fallback_content,
                model=f"{model} (fallback)",
                provider="mock_fallback",
                usage={"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            )

    async def stream(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = None,
        max_tokens: int | None = None,
        fallback_content: str = "",
    ) -> AsyncIterator[str]:
        """Stream token deltas from the configured LLM with graceful fallback."""
        if self.provider == "mock":
            if fallback_content:
                yield fallback_content
            return

        model = self._model_string()
        kwargs: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature if temperature is not None else self.settings.llm_temperature,
            "stream": True,
        }
        if max_tokens is not None:
            kwargs["max_tokens"] = max_tokens
        if self.provider == "ollama":
            kwargs["api_base"] = self.settings.ollama_base_url

        emitted = False
        try:
            resp = await litellm.acompletion(**kwargs)
            async for chunk in resp:
                delta = ""
                if chunk.choices:
                    delta = getattr(chunk.choices[0].delta, "content", "") or ""
                if delta:
                    emitted = True
                    yield delta
        except Exception as exc:
            logger.warning("llm_stream_failed_using_fallback", provider=self.provider, error=str(exc))
            if not emitted and fallback_content:
                yield fallback_content

