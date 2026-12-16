from __future__ import annotations

import hashlib
from collections import defaultdict

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.rag.bm25 import BM25Retriever
from app.rag.chunker import chunk_financial_document
from app.rag.embeddings import EmbeddingClient
from app.rag.reranker import reciprocal_rank_fusion, rerank_candidates
from app.rag.vector_store import QdrantVectorStore
from app.schemas.rag import (
    Citation,
    DocumentIngestRequest,
    DocumentSummary,
    FilingType,
    RetrievalResponse,
)

logger = get_logger(__name__)


class HybridRetriever:
    """
    Production Hybrid RAG engine combining:
    - Qdrant dense vector search with metadata filtering
    - BM25 sparse lexical search
    - Reciprocal Rank Fusion (RRF)
    - Financial cross-signal reranking
    """

    def __init__(
        self,
        settings: Settings | None = None,
        in_memory: bool = False,
    ) -> None:
        self.settings = settings or get_settings()
        self.embeddings = EmbeddingClient(self.settings)
        self.vector_store = QdrantVectorStore(
            settings=self.settings,
            vector_dim=self.embeddings.dim,
            in_memory=in_memory,
        )
        self.bm25 = BM25Retriever()
        self._hydrate_bm25()

    def _hydrate_bm25(self) -> None:
        """Load any persisted chunks from Qdrant into the BM25 index on startup."""
        existing = self.vector_store.scroll_all(limit=2000)
        if existing:
            self.bm25.add_chunks(existing)
            logger.info("bm25_hydrated_from_qdrant", chunk_count=len(existing))

    async def ingest_document(self, req: DocumentIngestRequest) -> DocumentSummary:
        doc_key = f"{req.metadata.ticker.upper()}:{req.metadata.filing_type}:{req.title}"
        doc_id = hashlib.sha256(doc_key.encode("utf-8")).hexdigest()[:16]

        norm_meta = req.metadata.model_copy(update={"ticker": req.metadata.ticker.upper()})
        chunks = chunk_financial_document(
            doc_id=doc_id,
            title=req.title,
            content=req.content,
            metadata=norm_meta,
        )
        if not chunks:
            return DocumentSummary(
                doc_id=doc_id,
                title=req.title,
                ticker=norm_meta.ticker,
                filing_type=norm_meta.filing_type,
                fiscal_year=norm_meta.fiscal_year,
                fiscal_quarter=norm_meta.fiscal_quarter,
                chunk_count=0,
                published_at=norm_meta.published_at,
                access_level=norm_meta.access_level,
            )

        vectors = await self.embeddings.embed_texts([c.content for c in chunks])
        self.vector_store.upsert_chunks(chunks, vectors)
        self.bm25.add_chunks(chunks)

        logger.info(
            "document_ingested",
            doc_id=doc_id,
            ticker=norm_meta.ticker,
            filing_type=norm_meta.filing_type,
            chunks=len(chunks),
        )
        return DocumentSummary(
            doc_id=doc_id,
            title=req.title,
            ticker=norm_meta.ticker,
            filing_type=norm_meta.filing_type,
            fiscal_year=norm_meta.fiscal_year,
            fiscal_quarter=norm_meta.fiscal_quarter,
            chunk_count=len(chunks),
            published_at=norm_meta.published_at,
            access_level=norm_meta.access_level,
        )

    async def retrieve(
        self,
        query: str,
        ticker: str | None = None,
        filing_type: FilingType | None = None,
        fiscal_year: int | None = None,
        top_k: int = 6,
        include_confidential: bool = False,
    ) -> RetrievalResponse:
        candidate_k = max(12, top_k * 3)
        norm_ticker = ticker.upper() if ticker else None

        query_vec = await self.embeddings.embed_query(query)
        dense_hits = self.vector_store.search(
            query_vector=query_vec,
            top_k=candidate_k,
            ticker=norm_ticker,
            filing_type=filing_type,
            fiscal_year=fiscal_year,
            include_confidential=include_confidential,
        )
        bm25_hits = self.bm25.search(
            query=query,
            top_k=candidate_k,
            ticker=norm_ticker,
            filing_type=filing_type,
            fiscal_year=fiscal_year,
            include_confidential=include_confidential,
        )

        # Cross-exchange fallback: if .BO or bare symbol has no chunks, check .NS equivalent
        if norm_ticker and not dense_hits and not bm25_hits:
            base_sym = norm_ticker.replace(".BO", "").replace(".NS", "")
            alt_ticker = f"{base_sym}.NS" if norm_ticker != f"{base_sym}.NS" else f"{base_sym}.BO"
            dense_hits = self.vector_store.search(
                query_vector=query_vec,
                top_k=candidate_k,
                ticker=alt_ticker,
                filing_type=filing_type,
                fiscal_year=fiscal_year,
                include_confidential=include_confidential,
            )
            bm25_hits = self.bm25.search(
                query=query,
                top_k=candidate_k,
                ticker=alt_ticker,
                filing_type=filing_type,
                fiscal_year=fiscal_year,
                include_confidential=include_confidential,
            )

        fused = reciprocal_rank_fusion(dense_hits, bm25_hits)
        reranked = rerank_candidates(query=query, candidates=fused, top_k=top_k)

        citations: list[Citation] = []
        for idx, cand in enumerate(reranked, start=1):
            c = cand.chunk
            citations.append(
                Citation(
                    citation_id=f"C{idx}",
                    chunk_id=c.chunk_id,
                    title=c.title,
                    ticker=c.metadata.ticker,
                    filing_type=c.metadata.filing_type,
                    fiscal_year=c.metadata.fiscal_year,
                    section=c.metadata.section,
                    excerpt=c.content,
                    dense_score=round(cand.dense_score, 4),
                    bm25_score=round(cand.bm25_score, 4),
                    rrf_score=round(cand.rrf_score, 4),
                    rerank_score=round(cand.rerank_score, 4),
                )
            )

        return RetrievalResponse(
            query=query,
            total_candidates=len(fused),
            results=citations,
            metadata_filters={
                k: v
                for k, v in {
                    "ticker": norm_ticker,
                    "filing_type": filing_type,
                    "fiscal_year": fiscal_year,
                }.items()
                if v is not None
            },
        )

    def list_documents(self, include_confidential: bool = True) -> list[DocumentSummary]:
        grouped: dict[str, list] = defaultdict(list)
        for chunk in self.bm25.all_chunks():
            if not include_confidential and chunk.metadata.access_level == "confidential":
                continue
            grouped[chunk.doc_id].append(chunk)

        summaries: list[DocumentSummary] = []
        for doc_id, chunks in grouped.items():
            first = chunks[0]
            summaries.append(
                DocumentSummary(
                    doc_id=doc_id,
                    title=first.title,
                    ticker=first.metadata.ticker,
                    filing_type=first.metadata.filing_type,
                    fiscal_year=first.metadata.fiscal_year,
                    fiscal_quarter=first.metadata.fiscal_quarter,
                    chunk_count=len(chunks),
                    published_at=first.metadata.published_at,
                    access_level=first.metadata.access_level,
                )
            )
        summaries.sort(key=lambda d: (d.ticker, d.fiscal_year, d.title))
        return summaries

