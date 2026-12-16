from fastapi import APIRouter, Depends

from app.api.deps import get_retriever
from app.core.audit import get_audit_log
from app.core.auth import UserContext, get_current_user, require_admin
from app.rag.hybrid_retriever import HybridRetriever
from app.schemas.rag import (
    DocumentIngestRequest,
    DocumentSummary,
    RetrievalRequest,
    RetrievalResponse,
)
from app.tools.indian_filings import sync_indian_corporate_filings, sync_top_indian_stocks
from app.tools.sec_edgar import fetch_recent_sec_filings_metadata

router = APIRouter(prefix="/api/v1/documents", tags=["Documents & Hybrid RAG"])


@router.get("", response_model=list[DocumentSummary])
async def list_documents(
    retriever: HybridRetriever = Depends(get_retriever),
    user: UserContext = Depends(get_current_user),
) -> list[DocumentSummary]:
    return retriever.list_documents(include_confidential=(user.role == "admin"))


@router.post("/ingest", response_model=DocumentSummary)
async def ingest_document(
    payload: DocumentIngestRequest,
    retriever: HybridRetriever = Depends(get_retriever),
    user: UserContext = Depends(get_current_user),
) -> DocumentSummary:
    require_admin(user)
    summary = await retriever.ingest_document(payload)
    get_audit_log().record(
        user_email=user.email,
        role=user.role,
        action="INGEST_DOCUMENT",
        status="ALLOWED",
        ticker=summary.ticker,
        details=f"Ingested '{summary.title}' ({summary.access_level})",
    )
    return summary


@router.post("/search", response_model=RetrievalResponse)
async def search_documents(
    payload: RetrievalRequest,
    retriever: HybridRetriever = Depends(get_retriever),
    user: UserContext = Depends(get_current_user),
) -> RetrievalResponse:
    require_admin(user)
    return await retriever.retrieve(
        query=payload.query,
        ticker=payload.ticker,
        filing_type=payload.filing_type,
        fiscal_year=payload.fiscal_year,
        top_k=payload.top_k,
        include_confidential=True,
    )


@router.post("/sync/india/batch")
async def sync_india_batch_filings(
    stocks: int = 50,
    filings_per_stock: int = 1,
    retriever: HybridRetriever = Depends(get_retriever),
    user: UserContext = Depends(get_current_user),
) -> dict:
    """Batch-sync live NSE filings & news for the top N Indian NSE/BSE stocks (Admin only)."""
    require_admin(user)
    return await sync_top_indian_stocks(
        retriever=retriever,
        stock_count=min(max(1, stocks), 60),
        filings_per_stock=min(max(1, filings_per_stock), 3),
    )


@router.post("/sync/india/{ticker}")
async def sync_india_live_filings(
    ticker: str,
    limit: int = 3,
    retriever: HybridRetriever = Depends(get_retriever),
    user: UserContext = Depends(get_current_user),
) -> dict:
    """Fetch live NSE corporate announcements (PDFs) & Indian market news into the Hybrid RAG store (Admin only)."""
    require_admin(user)
    return await sync_indian_corporate_filings(ticker=ticker, retriever=retriever, limit=limit)


@router.get("/edgar/{ticker}")
async def get_sec_edgar_filings(ticker: str, limit: int = 5) -> dict:
    filings = await fetch_recent_sec_filings_metadata(ticker=ticker, limit=limit)
    return {"ticker": ticker.upper(), "filings": filings}
