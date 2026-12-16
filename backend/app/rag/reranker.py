from __future__ import annotations

from dataclasses import dataclass

from app.rag.bm25 import tokenize_financial_text
from app.schemas.rag import DocumentChunk


@dataclass
class FusedCandidate:
    chunk: DocumentChunk
    dense_score: float = 0.0
    bm25_score: float = 0.0
    rrf_score: float = 0.0
    rerank_score: float = 0.0


def reciprocal_rank_fusion(
    dense_results: list[tuple[DocumentChunk, float]],
    bm25_results: list[tuple[DocumentChunk, float]],
    k: int = 60,
    dense_weight: float = 1.0,
    bm25_weight: float = 1.0,
) -> list[FusedCandidate]:
    """Combine dense vector and sparse BM25 rankings using Reciprocal Rank Fusion (RRF)."""
    candidates: dict[str, FusedCandidate] = {}

    for rank, (chunk, score) in enumerate(dense_results, start=1):
        cand = candidates.setdefault(chunk.chunk_id, FusedCandidate(chunk=chunk))
        cand.dense_score = max(cand.dense_score, score)
        cand.rrf_score += dense_weight * (1.0 / (k + rank))

    for rank, (chunk, score) in enumerate(bm25_results, start=1):
        cand = candidates.setdefault(chunk.chunk_id, FusedCandidate(chunk=chunk))
        cand.bm25_score = max(cand.bm25_score, score)
        cand.rrf_score += bm25_weight * (1.0 / (k + rank))

    fused = list(candidates.values())
    fused.sort(key=lambda c: c.rrf_score, reverse=True)
    return fused


def rerank_candidates(query: str, candidates: list[FusedCandidate], top_k: int = 6) -> list[FusedCandidate]:
    """
    Cross-signal financial reranker combining RRF score, query-term coverage,
    exact bigram phrase overlap, and section-relevance signals.
    """
    if not candidates:
        return []

    q_tokens = set(tokenize_financial_text(query))
    q_lower = query.lower()
    q_words = q_lower.split()
    q_bigrams = {f"{q_words[i]} {q_words[i + 1]}" for i in range(len(q_words) - 1)}

    max_rrf = max((c.rrf_score for c in candidates), default=1.0) or 1.0

    for cand in candidates:
        text_lower = cand.chunk.content.lower()
        doc_tokens = set(tokenize_financial_text(f"{cand.chunk.metadata.section} {cand.chunk.content}"))

        # 1. Normalized RRF base
        norm_rrf = cand.rrf_score / max_rrf

        # 2. Token overlap ratio
        overlap = len(q_tokens & doc_tokens) / max(1, len(q_tokens))

        # 3. Exact phrase / bigram match bonus
        bigram_hits = sum(1 for bg in q_bigrams if bg in text_lower)
        bigram_score = min(1.0, bigram_hits / max(1, len(q_bigrams))) if q_bigrams else 0.0

        # 4. Quantitative density bonus (financial figures like $, %, billion, margin, YoY)
        has_quant = 1.0 if any(sym in text_lower for sym in ("$", "%", "billion", "million", "yoy", "margin")) else 0.0

        cand.rerank_score = round(
            0.50 * norm_rrf + 0.30 * overlap + 0.12 * bigram_score + 0.08 * has_quant,
            4,
        )

    candidates.sort(key=lambda c: c.rerank_score, reverse=True)
    return candidates[:top_k]

