from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


FilingType = Literal["10-K", "10-Q", "8-K", "EARNINGS_TRANSCRIPT", "ANALYST_NOTE"]


class DocumentMetadata(BaseModel):
    ticker: str
    company_name: str = ""
    filing_type: FilingType = "10-K"
    fiscal_year: int = 2025
    fiscal_quarter: str = ""
    section: str = "General"
    source_url: str = ""
    published_at: str = ""
    access_level: Literal["public", "confidential"] = "public"


class DocumentIngestRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    content: str = Field(..., min_length=20)
    metadata: DocumentMetadata


class DocumentChunk(BaseModel):
    chunk_id: str
    doc_id: str
    title: str
    content: str
    metadata: DocumentMetadata
    chunk_index: int
    token_estimate: int = 0


class Citation(BaseModel):
    citation_id: str
    chunk_id: str
    title: str
    ticker: str
    filing_type: str
    fiscal_year: int
    section: str
    excerpt: str
    dense_score: float = 0.0
    bm25_score: float = 0.0
    rrf_score: float = 0.0
    rerank_score: float = 0.0


class RetrievalRequest(BaseModel):
    query: str = Field(..., min_length=2)
    ticker: str | None = None
    filing_type: FilingType | None = None
    fiscal_year: int | None = None
    top_k: int = Field(default=6, ge=1, le=25)


class RetrievalResponse(BaseModel):
    query: str
    total_candidates: int
    results: list[Citation]
    metadata_filters: dict[str, Any] = Field(default_factory=dict)


class DocumentSummary(BaseModel):
    doc_id: str
    title: str
    ticker: str
    filing_type: str
    fiscal_year: int
    fiscal_quarter: str
    chunk_count: int
    published_at: str
    access_level: Literal["public", "confidential"] = "public"

