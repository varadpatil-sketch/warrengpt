from __future__ import annotations

import operator
from typing import Annotated, Any, TypedDict

from app.schemas.market import MarketSnapshot
from app.schemas.rag import Citation
from app.schemas.research import AgentTraceEvent, InvestmentMemo


def _merge_citations(left: list[Citation], right: list[Citation]) -> list[Citation]:
    """Merge citations from parallel LangGraph branches without duplicating chunk_ids."""
    merged = list(left or [])
    seen = {c.chunk_id for c in merged}
    for c in right or []:
        if c.chunk_id not in seen:
            next_idx = len(merged) + 1
            merged.append(c.model_copy(update={"citation_id": f"C{next_idx}"}))
            seen.add(c.chunk_id)
    return merged


class ResearchState(TypedDict, total=False):
    ticker: str
    query: str
    top_k_rag: int
    include_live_market: bool
    include_confidential: bool
    selected_agents: list[str]
    supervisor_rationale: str
    company_name: str
    sector: str
    citations: Annotated[list[Citation], _merge_citations]
    stock_research_summary: str
    financial_metrics: dict[str, Any]
    financial_analysis: str
    market_intel: dict[str, Any]
    news_events: list[dict[str, Any]]
    news_summary: str
    market_snapshot: MarketSnapshot
    quant_analysis: str
    earnings_summary: str
    screening_results: dict[str, Any]
    valuation: dict[str, Any]
    risk_analysis: str
    portfolio_analysis: dict[str, Any]
    memo: InvestmentMemo
    verification_report: dict[str, Any]
    trace: Annotated[list[AgentTraceEvent], operator.add]
    llm_provider: str
    llm_model: str
