from __future__ import annotations

import json
import os
from collections.abc import AsyncIterator
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


@dataclass
class LLMResponse:
    content: str
    model: str
    provider: str
    usage: dict[str, int]


class LLMClient:
    """Lightweight async LLM client supporting Gemini, OpenAI, Anthropic, Ollama, and deterministic mock fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.provider = self.settings.resolved_llm_provider()

    def _model_string(self) -> str:
        model = self.settings.llm_model
        for prefix in ("gemini/", "openai/", "anthropic/", "ollama/"):
            if model.startswith(prefix):
                return model[len(prefix):]
        return model

    async def _gemini_complete(
        self, system_prompt: str, user_prompt: str, temperature: float, max_tokens: int | None
    ) -> tuple[str, dict[str, int]]:
        model = self._model_string()
        api_key = self.settings.gemini_api_key or os.getenv("GEMINI_API_KEY", "")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        gen_cfg: dict[str, Any] = {"temperature": temperature}
        if max_tokens is not None:
            gen_cfg["maxOutputTokens"] = max_tokens
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": gen_cfg,
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            r = await client.post(url, json=payload)
            r.raise_for_status()
            data = r.json()
        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts)
        meta = data.get("usageMetadata", {})
        usage = {
            "prompt_tokens": int(meta.get("promptTokenCount", 0) or 0),
            "completion_tokens": int(meta.get("candidatesTokenCount", 0) or 0),
            "total_tokens": int(meta.get("totalTokenCount", 0) or 0),
        }
        return text, usage

    async def _openai_complete(
        self, system_prompt: str, user_prompt: str, temperature: float, max_tokens: int | None
    ) -> tuple[str, dict[str, int]]:
        model = self._model_string()
        api_key = self.settings.openai_api_key or os.getenv("OPENAI_API_KEY", "")
        payload: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
        }
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        async with httpx.AsyncClient(timeout=45.0) as client:
            r = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json=payload,
            )
            r.raise_for_status()
            data = r.json()
        text = data["choices"][0]["message"]["content"] or ""
        u = data.get("usage", {})
        return text, {
            "prompt_tokens": int(u.get("prompt_tokens", 0) or 0),
            "completion_tokens": int(u.get("completion_tokens", 0) or 0),
            "total_tokens": int(u.get("total_tokens", 0) or 0),
        }

    async def _anthropic_complete(
        self, system_prompt: str, user_prompt: str, temperature: float, max_tokens: int | None
    ) -> tuple[str, dict[str, int]]:
        model = self._model_string()
        api_key = self.settings.anthropic_api_key or os.getenv("ANTHROPIC_API_KEY", "")
        payload = {
            "model": model,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
            "temperature": temperature,
            "max_tokens": max_tokens or 1024,
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            r = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": api_key, "anthropic-version": "2023-06-01"},
                json=payload,
            )
            r.raise_for_status()
            data = r.json()
        text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        u = data.get("usage", {})
        pt = int(u.get("input_tokens", 0) or 0)
        ct = int(u.get("output_tokens", 0) or 0)
        return text, {"prompt_tokens": pt, "completion_tokens": ct, "total_tokens": pt + ct}

    async def _ollama_complete(
        self, system_prompt: str, user_prompt: str, temperature: float
    ) -> tuple[str, dict[str, int]]:
        model = self._model_string()
        url = f"{self.settings.ollama_base_url.rstrip('/')}/api/chat"
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "options": {"temperature": temperature},
        }
        async with httpx.AsyncClient(timeout=45.0) as client:
            r = await client.post(url, json=payload)
            r.raise_for_status()
            data = r.json()
        text = data.get("message", {}).get("content", "")
        return text, {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0}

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

        temp = temperature if temperature is not None else self.settings.llm_temperature
        model = self._model_string()
        try:
            if self.provider == "gemini":
                content, usage = await self._gemini_complete(system_prompt, user_prompt, temp, max_tokens)
            elif self.provider == "openai":
                content, usage = await self._openai_complete(system_prompt, user_prompt, temp, max_tokens)
            elif self.provider == "anthropic":
                content, usage = await self._anthropic_complete(system_prompt, user_prompt, temp, max_tokens)
            elif self.provider == "ollama":
                content, usage = await self._ollama_complete(system_prompt, user_prompt, temp)
            else:
                return LLMResponse(
                    content=fallback_content,
                    model="alphalens-deterministic-synthesizer",
                    provider="mock",
                    usage={"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
                )
            return LLMResponse(content=content, model=model, provider=self.provider, usage=usage)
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
        """Stream token deltas directly from Gemini/OpenAI or fall back gracefully."""
        if self.provider == "mock":
            if fallback_content:
                yield fallback_content
            return

        temp = temperature if temperature is not None else self.settings.llm_temperature
        model = self._model_string()
        emitted = False

        try:
            if self.provider == "gemini":
                api_key = self.settings.gemini_api_key or os.getenv("GEMINI_API_KEY", "")
                url = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{model}:streamGenerateContent?alt=sse&key={api_key}"
                )
                gen_cfg: dict[str, Any] = {"temperature": temp}
                if max_tokens is not None:
                    gen_cfg["maxOutputTokens"] = max_tokens
                payload = {
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    "generationConfig": gen_cfg,
                }
                async with httpx.AsyncClient(timeout=45.0) as client:
                    async with client.stream("POST", url, json=payload) as resp:
                        resp.raise_for_status()
                        async for line in resp.aiter_lines():
                            if not line.startswith("data: "):
                                continue
                            raw = line[6:].strip()
                            if not raw or raw == "[DONE]":
                                continue
                            data = json.loads(raw)
                            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
                            delta = "".join(p.get("text", "") for p in parts)
                            if delta:
                                emitted = True
                                yield delta
                return

            # Non-Gemini providers: complete and yield
            res = await self.complete(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                temperature=temp,
                max_tokens=max_tokens,
                fallback_content=fallback_content,
            )
            if res.content:
                yield res.content
        except Exception as exc:
            logger.warning("llm_stream_failed_using_fallback", provider=self.provider, error=str(exc))
            if not emitted and fallback_content:
                yield fallback_content
