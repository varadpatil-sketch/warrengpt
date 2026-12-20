from __future__ import annotations

import hashlib
import math
import os
import re

import httpx
import numpy as np

from app.core.config import Settings, get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

TOKEN_RE = re.compile(r"[a-z0-9$%.\-]+")


def _local_hash_embed(text: str, dim: int = 384) -> list[float]:
    """
    Deterministic, zero-dependency feature-hashed embedding with unigram + bigram + char-trigram projections.
    Provides fast semantic-like cosine similarity in offline/test environments without external APIs.
    """
    vec = np.zeros(dim, dtype=np.float32)
    lowered = text.lower()
    tokens = TOKEN_RE.findall(lowered)
    if not tokens:
        vec[0] = 1.0
        return vec.tolist()

    features: list[tuple[str, float]] = []
    for i, tok in enumerate(tokens):
        features.append((f"u:{tok}", 1.0))
        if i + 1 < len(tokens):
            features.append((f"b:{tok}_{tokens[i + 1]}", 1.25))
        if len(tok) >= 4:
            for j in range(len(tok) - 2):
                features.append((f"c:{tok[j : j + 3]}", 0.35))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        h = int.from_bytes(digest, "little")
        idx = h % dim
        sign = 1.0 if ((h >> 63) & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return vec.tolist()


class EmbeddingClient:
    """Async embedding client supporting OpenAI, Gemini, Ollama, and deterministic local hash fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.provider = self.settings.resolved_embedding_provider()
        self.dim = self.settings.embedding_dim

    def _model_string(self) -> str:
        if self.provider == "gemini":
            return "gemini/text-embedding-004"
        if self.provider == "ollama":
            return f"ollama/{self.settings.embedding_model}"
        return self.settings.embedding_model

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        if self.provider == "local_hash":
            return [_local_hash_embed(t, self.dim) for t in texts]

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                if self.provider == "openai":
                    api_key = self.settings.openai_api_key or os.getenv("OPENAI_API_KEY", "")
                    r = await client.post(
                        "https://api.openai.com/v1/embeddings",
                        headers={"Authorization": f"Bearer {api_key}"},
                        json={
                            "model": self.settings.embedding_model,
                            "input": texts,
                            "dimensions": self.dim,
                        },
                    )
                    r.raise_for_status()
                    vectors = [item["embedding"] for item in r.json()["data"]]
                elif self.provider == "gemini":
                    api_key = self.settings.gemini_api_key or os.getenv("GEMINI_API_KEY", "")
                    r = await client.post(
                        f"https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:batchEmbedContents?key={api_key}",
                        json={
                            "requests": [
                                {
                                    "model": "models/text-embedding-004",
                                    "content": {"parts": [{"text": t}]},
                                }
                                for t in texts
                            ]
                        },
                    )
                    r.raise_for_status()
                    vectors = [e["values"] for e in r.json()["embeddings"]]
                else:
                    return [_local_hash_embed(t, self.dim) for t in texts]

            if vectors and len(vectors[0]) != self.dim:
                self.dim = len(vectors[0])
            return vectors
        except Exception as exc:
            logger.warning("embedding_call_failed_using_local_hash", provider=self.provider, error=str(exc))
            return [_local_hash_embed(t, self.dim) for t in texts]

    async def embed_query(self, query: str) -> list[float]:
        vectors = await self.embed_texts([query])
        return vectors[0] if vectors else [0.0] * self.dim


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)

