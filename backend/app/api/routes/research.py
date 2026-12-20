from __future__ import annotations

import json
import time
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sse_starlette.sse import EventSourceResponse

from app.api.deps import get_llm_client, get_research_graph
from app.core.audit import get_audit_log
from app.core.auth import UserContext, get_current_user
from app.core.guardrails import check_query_guardrail, sanitize_output_for_analyst
from app.core.llm import LLMClient
from app.eval.evaluator import evaluate_research_output
from app.schemas.research import AgentTraceEvent, ResearchRequest, ResearchResponse
from app.tools.indian_stocks import detect_ticker_from_message, normalize_indian_ticker
from app.tools.pdf_report import generate_investment_memo_pdf

router = APIRouter(prefix="/api/v1/research", tags=["Multi-Agent Research"])

# In-memory bounded cache of generated PDF reports (request_id -> pdf bytes)
REPORT_PDF_CACHE: dict[str, bytes] = {}


def _cache_pdf(req_id: str, pdf_bytes: bytes) -> None:
    if len(REPORT_PDF_CACHE) >= 50:
        oldest = next(iter(REPORT_PDF_CACHE))
        REPORT_PDF_CACHE.pop(oldest, None)
    REPORT_PDF_CACHE[req_id] = pdf_bytes


def _normalize_trace(raw_trace: list[AgentTraceEvent]) -> list[AgentTraceEvent]:
    return [t.model_copy(update={"step": idx}) for idx, t in enumerate(raw_trace, start=1)]


def _build_research_response(
    req_id: str,
    norm_ticker: str,
    query: str,
    state: dict,
    llm: LLMClient,
    total_ms: int,
) -> ResearchResponse:
    memo = state["memo"]
    citations = state.get("citations", [])
    evaluation = evaluate_research_output(memo=memo, citations=citations)
    trace = _normalize_trace(state.get("trace", []))

    pdf_bytes = generate_investment_memo_pdf(
        memo=memo,
        valuation=state.get("valuation"),
        verification=state.get("verification_report"),
        citations=citations,
    )
    _cache_pdf(req_id, pdf_bytes)

    return ResearchResponse(
        request_id=req_id,
        ticker=norm_ticker,
        query=query,
        llm_provider=state.get("llm_provider", llm.provider),
        llm_model=state.get("llm_model", "alphalens-deterministic-synthesizer"),
        memo=memo,
        citations=citations,
        market_snapshot=state.get("market_snapshot"),
        trace=trace,
        evaluation=evaluation,
        total_duration_ms=total_ms,
        financial_metrics=state.get("financial_metrics", {}),
        market_intel=state.get("market_intel", {}),
        news_events=state.get("news_events", []),
        valuation=state.get("valuation", {}),
        portfolio_analysis=state.get("portfolio_analysis", {}),
        earnings_summary=state.get("earnings_summary", ""),
        screening_results=state.get("screening_results", {}),
        verification_report=state.get("verification_report", {}),
        pdf_url=f"/api/v1/research/{req_id}/pdf",
        selected_agents=state.get("selected_agents", []),
        supervisor_rationale=state.get("supervisor_rationale", ""),
    )


@router.post("", response_model=ResearchResponse)
async def run_research(
    payload: ResearchRequest,
    graph=Depends(get_research_graph),
    llm: LLMClient = Depends(get_llm_client),
    user: UserContext = Depends(get_current_user),
) -> ResearchResponse:
    t0 = time.perf_counter()
    req_id = str(uuid.uuid4())[:12]
    norm_ticker = detect_ticker_from_message(payload.query, payload.ticker)

    decision = check_query_guardrail(payload.query, user.role)
    if not decision.allowed:
        get_audit_log().record(
            user_email=user.email,
            role=user.role,
            action="AGENT_WORKFLOW",
            status="BLOCKED",
            ticker=norm_ticker,
            details=decision.reason,
        )
        raise HTTPException(status_code=403, detail=decision.reason)

    is_admin = user.role == "admin"
    final_state = await graph.ainvoke(
        {
            "ticker": norm_ticker,
            "query": payload.query,
            "top_k_rag": payload.top_k_rag,
            "include_live_market": payload.include_live_market,
            "include_confidential": is_admin,
            "trace": [],
            "citations": [],
        }
    )

    if not is_admin:
        memo = final_state["memo"]
        final_state["memo"] = memo.model_copy(
            update={
                "executive_summary": sanitize_output_for_analyst(memo.executive_summary, "analyst"),
                "fundamental_analysis": sanitize_output_for_analyst(memo.fundamental_analysis, "analyst"),
                "risk_assessment": sanitize_output_for_analyst(memo.risk_assessment, "analyst"),
            }
        )
        final_state["citations"] = []

    get_audit_log().record(
        user_email=user.email,
        role=user.role,
        action="AGENT_WORKFLOW",
        status="ALLOWED",
        ticker=norm_ticker,
        details=f"12-agent workflow completed ({user.role})",
    )

    total_ms = int((time.perf_counter() - t0) * 1000)
    return _build_research_response(req_id, norm_ticker, payload.query, final_state, llm, total_ms)


@router.post("/stream")
async def stream_research(
    payload: ResearchRequest,
    graph=Depends(get_research_graph),
    llm: LLMClient = Depends(get_llm_client),
    user: UserContext = Depends(get_current_user),
):
    """Stream 12-agent LangGraph node progress and final ResearchResponse over SSE."""
    norm_ticker = detect_ticker_from_message(payload.query, payload.ticker)
    decision = check_query_guardrail(payload.query, user.role)
    if not decision.allowed:
        get_audit_log().record(
            user_email=user.email,
            role=user.role,
            action="AGENT_WORKFLOW_STREAM",
            status="BLOCKED",
            ticker=norm_ticker,
            details=decision.reason,
        )
        raise HTTPException(status_code=403, detail=decision.reason)

    is_admin = user.role == "admin"

    async def event_generator():
        t0 = time.perf_counter()
        req_id = str(uuid.uuid4())[:12]
        accumulated: dict = {
            "ticker": norm_ticker,
            "query": payload.query,
            "top_k_rag": payload.top_k_rag,
            "include_live_market": payload.include_live_market,
            "include_confidential": is_admin,
            "trace": [],
            "citations": [],
        }

        yield {
            "event": "started",
            "data": json.dumps({"request_id": req_id, "ticker": norm_ticker}),
        }

        step_counter = 0
        async for chunk in graph.astream(accumulated, stream_mode="updates"):
            for node_name, node_output in chunk.items():
                # Merge list reducers (trace, citations) properly
                for k, v in node_output.items():
                    if k == "trace":
                        accumulated["trace"] = accumulated.get("trace", []) + v
                    elif k == "citations":
                        existing = {c.chunk_id for c in accumulated.get("citations", [])}
                        merged = list(accumulated.get("citations", []))
                        for c in v:
                            if c.chunk_id not in existing:
                                merged.append(c.model_copy(update={"citation_id": f"C{len(merged) + 1}"}))
                                existing.add(c.chunk_id)
                        accumulated["citations"] = merged
                    else:
                        accumulated[k] = v

                trace_list = node_output.get("trace", [])
                if trace_list:
                    step_counter += 1
                    latest_trace = trace_list[-1].model_copy(update={"step": step_counter}).model_dump()
                else:
                    latest_trace = {"agent": node_name}

                yield {
                    "event": "agent_step",
                    "data": json.dumps({"node": node_name, "trace": latest_trace}),
                }

        if not is_admin:
            memo = accumulated["memo"]
            accumulated["memo"] = memo.model_copy(
                update={
                    "executive_summary": sanitize_output_for_analyst(memo.executive_summary, "analyst"),
                    "fundamental_analysis": sanitize_output_for_analyst(memo.fundamental_analysis, "analyst"),
                    "risk_assessment": sanitize_output_for_analyst(memo.risk_assessment, "analyst"),
                }
            )
            accumulated["citations"] = []

        get_audit_log().record(
            user_email=user.email,
            role=user.role,
            action="AGENT_WORKFLOW_STREAM",
            status="ALLOWED",
            ticker=norm_ticker,
            details=f"12-agent SSE completed ({user.role})",
        )

        total_ms = int((time.perf_counter() - t0) * 1000)
        response = _build_research_response(req_id, norm_ticker, payload.query, accumulated, llm, total_ms)
        yield {
            "event": "completed",
            "data": response.model_dump_json(),
        }

    return EventSourceResponse(event_generator())


@router.get("/{request_id}/pdf")
async def download_research_pdf(request_id: str) -> Response:
    """Download the generated institutional Investment Memo PDF for a research run."""
    pdf_bytes = REPORT_PDF_CACHE.get(request_id)
    if not pdf_bytes:
        raise HTTPException(status_code=404, detail="PDF report not found or expired")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="AlphaLens_Memo_{request_id}.pdf"'},
    )
