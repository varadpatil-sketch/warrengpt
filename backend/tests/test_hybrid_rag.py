import pytest

from app.core.config import Settings
from app.rag.hybrid_retriever import HybridRetriever
from app.rag.ingestion import seed_default_corpus
from app.schemas.rag import DocumentIngestRequest, DocumentMetadata


@pytest.mark.asyncio
async def test_hybrid_retriever_seed_and_search():
    settings = Settings(llm_provider="mock", embedding_provider="local_hash")
    retriever = HybridRetriever(settings=settings, in_memory=True)
    seeded = await seed_default_corpus(retriever)
    assert seeded >= 6
    assert retriever.bm25.total_chunks > 0

    res = await retriever.retrieve(
        query="Jio ARPU subscriber base EBITDA retail revenue",
        ticker="RELIANCE.NS",
        top_k=4,
    )
    assert len(res.results) > 0
    assert all(c.ticker == "RELIANCE.NS" for c in res.results)
    assert any("Jio" in c.excerpt or "EBITDA" in c.excerpt for c in res.results)
    scores = [c.rerank_score for c in res.results]
    assert scores == sorted(scores, reverse=True)

    # Cross-exchange fallback: querying .BO finds .NS filings
    bse_res = await retriever.retrieve(query="Jio ARPU", ticker="RELIANCE.BO", top_k=2)
    assert len(bse_res.results) > 0


@pytest.mark.asyncio
async def test_ingest_custom_document_and_filter():
    settings = Settings(llm_provider="mock", embedding_provider="local_hash")
    retriever = HybridRetriever(settings=settings, in_memory=True)

    summary = await retriever.ingest_document(
        DocumentIngestRequest(
            title="Zomato Q4 FY2025 Earnings — Blinkit Quick Commerce Expansion",
            metadata=DocumentMetadata(
                ticker="ZOMATO.NS",
                company_name="Zomato Limited",
                filing_type="10-Q",
                fiscal_year=2025,
                fiscal_quarter="Q4",
                section="Management Discussion",
            ),
            content=(
                "Management Discussion\n\n"
                "Blinkit quick commerce GOV surged 120% YoY with dark store count crossing 1,300.\n\n"
                "Food delivery adjusted EBITDA margins expanded to 4.1% of GOV."
            ),
        )
    )
    assert summary.ticker == "ZOMATO.NS"
    assert summary.chunk_count >= 1

    res = await retriever.retrieve(query="Blinkit dark store GOV", ticker="ZOMATO.NS", filing_type="10-Q")
    assert len(res.results) >= 1
    assert res.results[0].ticker == "ZOMATO.NS"
    assert "Blinkit" in res.results[0].excerpt
