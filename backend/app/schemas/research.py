from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.market import MarketSnapshot
from app.schemas.rag import Citation


class ResearchRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=20)
    query: str = Field(
        default="Provide a comprehensive institutional investment thesis, fundamental drivers, technical setup, and key risks.",
        min_length=5,
    )
    include_live_market: bool = True
    top_k_rag: int = Field(default=6, ge=2, le=15)


class AgentTraceEvent(BaseModel):
    step: int
    agent: str
    status: Literal["started", "completed", "error"]
    summary: str
    duration_ms: int = 0
    details: dict[str, Any] = Field(default_factory=dict)


class EvaluationMetrics(BaseModel):
    citation_coverage: float = Field(ge=0.0, le=1.0)
    faithfulness_score: float = Field(ge=0.0, le=1.0)
    retrieval_precision_proxy: float = Field(ge=0.0, le=1.0)
    verified_claims: int
    total_claims: int
    notes: str = ""


class InvestmentMemo(BaseModel):
    ticker: str
    company_name: str
    rating: Literal["STRONG BUY", "BUY", "HOLD", "UNDERPERFORM", "SELL"]
    conviction: Literal["HIGH", "MEDIUM", "LOW"]
    executive_summary: str
    bull_case: list[str]
    bear_case: list[str]
    fundamental_analysis: str
    technical_analysis: str
    risk_assessment: str
    catalysts: list[str]


class ResearchResponse(BaseModel):
    request_id: str
    ticker: str
    query: str
    llm_provider: str
    llm_model: str
    memo: InvestmentMemo
    citations: list[Citation]
    market_snapshot: MarketSnapshot | None = None
    trace: list[AgentTraceEvent]
    evaluation: EvaluationMetrics
    total_duration_ms: int
    # Specialized 12-agent structured outputs
    financial_metrics: dict[str, Any] = Field(default_factory=dict)
    market_intel: dict[str, Any] = Field(default_factory=dict)
    news_events: list[dict[str, Any]] = Field(default_factory=list)
    valuation: dict[str, Any] = Field(default_factory=dict)
    portfolio_analysis: dict[str, Any] = Field(default_factory=dict)
    earnings_summary: str = ""
    screening_results: dict[str, Any] = Field(default_factory=dict)
    verification_report: dict[str, Any] = Field(default_factory=dict)
    pdf_url: str | None = None
    selected_agents: list[str] = Field(default_factory=list)
    supervisor_rationale: str = ""
