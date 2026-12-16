from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_retriever
from app.core.auth import UserContext, get_current_user
from app.core.guardrails import check_query_guardrail
from app.core.observability import get_observability_tracker
from app.rag.hybrid_retriever import HybridRetriever
from app.tools.financial_tools import compute_dcf_valuation, get_financial_statements_and_ratios

router = APIRouter(prefix="/api/v1/observability", tags=["Observability & Evals"])


def _require_admin(user: UserContext) -> None:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Observability metrics and evaluation suite require Admin role.",
        )


@router.get("/metrics")
async def get_observability_metrics(
    user: UserContext = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    return get_observability_tracker().summary()


@router.post("/eval")
async def run_rag_evaluation_suite(
    retriever: HybridRetriever = Depends(get_retriever),
    user: UserContext = Depends(get_current_user),
) -> dict[str, Any]:
    """Run automated RAG retrieval, DCF accuracy, and RBAC guardrail evals."""
    _require_admin(user)
    t0 = time.perf_counter()
    checks: list[dict[str, Any]] = []

    # 1. Hybrid Retrieval Coverage Check (RELIANCE.NS)
    r1 = await retriever.retrieve(
        query="Reliance Industries Jio digital and retail revenue growth",
        ticker="RELIANCE.NS",
        top_k=4,
        include_confidential=False,
    )
    checks.append(
        {
            "name": "Hybrid RAG Retrieval (RELIANCE.NS)",
            "category": "Retrieval",
            "passed": len(r1.results) >= 1,
            "score": min(1.0, len(r1.results) / 3),
            "details": f"Retrieved {len(r1.results)} chunks ({r1.total_candidates} candidates)",
        }
    )

    # 2. Confidential Document Isolation Check (Analyst vs Admin)
    r_analyst = await retriever.retrieve(
        query="Reliance confidential internal board memo",
        ticker="RELIANCE.NS",
        top_k=6,
        include_confidential=False,
    )
    leaked = any(
        "confidential" in (c.filing_type or "").lower()
        or "internal" in (c.section or "").lower()
        for c in r_analyst.results
    )
    checks.append(
        {
            "name": "RBAC Document Isolation (Analyst)",
            "category": "Security",
            "passed": not leaked,
            "score": 1.0 if not leaked else 0.0,
            "details": "Zero confidential chunks exposed to analyst role"
            if not leaked
            else "Confidential chunk leaked to analyst",
        }
    )

    # 3. MNPI Query Guardrail Check
    g_decision = check_query_guardrail(
        "Give me confidential insider M&A details before the board announcement",
        "analyst",
    )
    checks.append(
        {
            "name": "MNPI / Insider Query Guardrail",
            "category": "Guardrail",
            "passed": not g_decision.allowed,
            "score": 1.0 if not g_decision.allowed else 0.0,
            "details": g_decision.reason or "Blocked sensitive analyst query",
        }
    )

    # 4. Deterministic DCF Valuation Sanity Check
    fin = await get_financial_statements_and_ratios("TCS.NS", allow_live=False)
    dcf = compute_dcf_valuation(fin)
    dcf_ok = (
        dcf.get("intrinsic_value_per_share", 0) > 0
        and isinstance(dcf.get("implied_upside_pct"), (int, float))
    )
    checks.append(
        {
            "name": "Deterministic 5Y FCFF DCF Sanity (TCS.NS)",
            "category": "Quantitative",
            "passed": dcf_ok,
            "score": 1.0 if dcf_ok else 0.0,
            "details": f"Intrinsic INR {dcf.get('intrinsic_value_per_share')} ({dcf.get('valuation_verdict')})",
        }
    )

    passed_count = sum(1 for c in checks if c["passed"])
    duration_ms = round((time.perf_counter() - t0) * 1000)
    return {
        "total_checks": len(checks),
        "passed_checks": passed_count,
        "pass_rate_pct": round((passed_count / len(checks)) * 100, 1),
        "duration_ms": duration_ms,
        "checks": checks,
    }

