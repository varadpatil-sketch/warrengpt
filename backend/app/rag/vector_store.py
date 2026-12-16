from __future__ import annotations

import uuid

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    MatchValue,
    PointStruct,
    VectorParams,
)

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.schemas.rag import DocumentChunk, DocumentMetadata

logger = get_logger(__name__)


class QdrantVectorStore:
    """Qdrant vector store supporting remote server, local disk persistence, or in-memory mode."""

    def __init__(
        self,
        settings: Settings | None = None,
        vector_dim: int = 384,
        in_memory: bool = False,
    ) -> None:
        self.settings = settings or get_settings()
        self.collection_name = self.settings.qdrant_collection
        self.vector_dim = vector_dim

        if in_memory:
            self.client = QdrantClient(location=":memory:")
        elif self.settings.qdrant_url:
            self.client = QdrantClient(
                url=self.settings.qdrant_url,
                api_key=self.settings.qdrant_api_key or None,
            )
        else:
            qdrant_path = self.settings.data_dir / "qdrant"
            qdrant_path.mkdir(parents=True, exist_ok=True)
            self.client = QdrantClient(path=str(qdrant_path))

        self._ensure_collection()

    def _ensure_collection(self) -> None:
        existing = {c.name for c in self.client.get_collections().collections}
        if self.collection_name not in existing:
            self.client.create_collection(
                collection_name=self.collection_name,
                vectors_config=VectorParams(size=self.vector_dim, distance=Distance.COSINE),
            )
            logger.info("qdrant_collection_created", collection=self.collection_name, dim=self.vector_dim)

    def upsert_chunks(self, chunks: list[DocumentChunk], vectors: list[list[float]]) -> int:
        if not chunks:
            return 0

        if vectors and len(vectors[0]) != self.vector_dim:
            # Recreate collection if embedding dimension changed (e.g., switching from hash to OpenAI)
            self.vector_dim = len(vectors[0])
            self.client.delete_collection(self.collection_name)
            self._ensure_collection()

        points: list[PointStruct] = []
        for chunk, vec in zip(chunks, vectors):
            point_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, chunk.chunk_id))
            payload = {
                "chunk_id": chunk.chunk_id,
                "doc_id": chunk.doc_id,
                "title": chunk.title,
                "content": chunk.content,
                "chunk_index": chunk.chunk_index,
                "token_estimate": chunk.token_estimate,
                "ticker": chunk.metadata.ticker.upper(),
                "company_name": chunk.metadata.company_name,
                "filing_type": chunk.metadata.filing_type,
                "fiscal_year": chunk.metadata.fiscal_year,
                "fiscal_quarter": chunk.metadata.fiscal_quarter,
                "section": chunk.metadata.section,
                "source_url": chunk.metadata.source_url,
                "published_at": chunk.metadata.published_at,
                "access_level": chunk.metadata.access_level,
            }
            points.append(PointStruct(id=point_id, vector=vec, payload=payload))

        self.client.upsert(collection_name=self.collection_name, points=points)
        return len(points)

    def search(
        self,
        query_vector: list[float],
        top_k: int = 12,
        ticker: str | None = None,
        filing_type: str | None = None,
        fiscal_year: int | None = None,
        include_confidential: bool = False,
    ) -> list[tuple[DocumentChunk, float]]:
        conditions: list[FieldCondition] = []
        if ticker:
            conditions.append(FieldCondition(key="ticker", match=MatchValue(value=ticker.upper())))
        if filing_type:
            conditions.append(FieldCondition(key="filing_type", match=MatchValue(value=filing_type)))
        if fiscal_year:
            conditions.append(FieldCondition(key="fiscal_year", match=MatchValue(value=fiscal_year)))

        query_filter = Filter(must=conditions) if conditions else None
        fetch_limit = top_k * 2 if not include_confidential else top_k
        response = self.client.query_points(
            collection_name=self.collection_name,
            query=query_vector,
            query_filter=query_filter,
            limit=fetch_limit,
            with_payload=True,
        )

        results: list[tuple[DocumentChunk, float]] = []
        for point in response.points:
            p = point.payload or {}
            access_level = p.get("access_level", "public")
            if not include_confidential and access_level == "confidential":
                continue
            chunk = DocumentChunk(
                chunk_id=p["chunk_id"],
                doc_id=p["doc_id"],
                title=p["title"],
                content=p["content"],
                chunk_index=p.get("chunk_index", 0),
                token_estimate=p.get("token_estimate", 0),
                metadata=DocumentMetadata(
                    ticker=p["ticker"],
                    company_name=p.get("company_name", ""),
                    filing_type=p["filing_type"],
                    fiscal_year=p["fiscal_year"],
                    fiscal_quarter=p.get("fiscal_quarter", ""),
                    section=p.get("section", "General"),
                    source_url=p.get("source_url", ""),
                    published_at=p.get("published_at", ""),
                    access_level=access_level,
                ),
            )
            results.append((chunk, float(point.score)))
            if len(results) >= top_k:
                break
        return results

    def scroll_all(self, limit: int = 1000) -> list[DocumentChunk]:
        points, _ = self.client.scroll(
            collection_name=self.collection_name,
            limit=limit,
            with_payload=True,
            with_vectors=False,
        )
        chunks: list[DocumentChunk] = []
        for point in points:
            p = point.payload or {}
            chunks.append(
                DocumentChunk(
                    chunk_id=p["chunk_id"],
                    doc_id=p["doc_id"],
                    title=p["title"],
                    content=p["content"],
                    chunk_index=p.get("chunk_index", 0),
                    token_estimate=p.get("token_estimate", 0),
                    metadata=DocumentMetadata(
                        ticker=p["ticker"],
                        company_name=p.get("company_name", ""),
                        filing_type=p["filing_type"],
                        fiscal_year=p["fiscal_year"],
                        fiscal_quarter=p.get("fiscal_quarter", ""),
                        section=p.get("section", "General"),
                        source_url=p.get("source_url", ""),
                        published_at=p.get("published_at", ""),
                        access_level=p.get("access_level", "public"),
                    ),
                )
            )
        return chunks

