from __future__ import annotations

import re

from rank_bm25 import BM25Okapi

from app.schemas.rag import DocumentChunk

FIN_TOKEN_RE = re.compile(r"[a-z0-9$%.\-/]+")


def tokenize_financial_text(text: str) -> list[str]:
    """Tokenize financial text while preserving numbers, percentages, tickers, and hyphenated terms (10-K)."""
    return [t.strip(".,;:\"'()[]{}") for t in FIN_TOKEN_RE.findall(text.lower()) if t.strip(".,;:\"'()[]{}")]


class BM25Retriever:
    """In-memory BM25 sparse retriever with metadata filtering."""

    def __init__(self) -> None:
        self._chunks: list[DocumentChunk] = []
        self._chunk_ids: set[str] = set()
        self._tokenized_corpus: list[list[str]] = []
        self._bm25: BM25Okapi | None = None

    def add_chunks(self, chunks: list[DocumentChunk]) -> int:
        added = 0
        for chunk in chunks:
            if chunk.chunk_id in self._chunk_ids:
                continue
            self._chunk_ids.add(chunk.chunk_id)
            self._chunks.append(chunk)
            enriched = f"{chunk.metadata.ticker} {chunk.metadata.filing_type} {chunk.metadata.section} {chunk.content}"
            self._tokenized_corpus.append(tokenize_financial_text(enriched))
            added += 1

        if self._tokenized_corpus:
            self._bm25 = BM25Okapi(self._tokenized_corpus)
        return added

    def search(
        self,
        query: str,
        top_k: int = 12,
        ticker: str | None = None,
        filing_type: str | None = None,
        fiscal_year: int | None = None,
        include_confidential: bool = False,
    ) -> list[tuple[DocumentChunk, float]]:
        if not self._bm25 or not self._chunks:
            return []

        tokens = tokenize_financial_text(query)
        if not tokens:
            return []

        raw_scores = self._bm25.get_scores(tokens)
        scored: list[tuple[DocumentChunk, float]] = []
        for chunk, score in zip(self._chunks, raw_scores):
            if not include_confidential and chunk.metadata.access_level == "confidential":
                continue
            if ticker and chunk.metadata.ticker.upper() != ticker.upper():
                continue
            if filing_type and chunk.metadata.filing_type != filing_type:
                continue
            if fiscal_year and chunk.metadata.fiscal_year != fiscal_year:
                continue
            if score > 0:
                scored.append((chunk, float(score)))

        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]

    @property
    def total_chunks(self) -> int:
        return len(self._chunks)

    def all_chunks(self) -> list[DocumentChunk]:
        return list(self._chunks)

