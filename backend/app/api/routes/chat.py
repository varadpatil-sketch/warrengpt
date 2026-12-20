from __future__ import annotations

import asyncio
import json
import re
import time
import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, Response
from fastapi.responses import StreamingResponse
from fpdf import FPDF
from pydantic import BaseModel, Field

from app.api.deps import get_llm_client, get_retriever
from app.core.audit import get_audit_log
from app.core.auth import UserContext, get_current_user
from app.core.guardrails import check_query_guardrail, sanitize_output_for_analyst
from app.core.llm import LLMClient
from app.core.observability import get_observability_tracker, get_semantic_cache
from app.rag.hybrid_retriever import HybridRetriever
from app.schemas.rag import Citation
from app.tools.financial_tools import compute_dcf_valuation, get_financial_statements_and_ratios
from app.tools.indian_stocks import BUILTIN_INDIAN_STOCKS, normalize_indian_ticker
from app.tools.market_data import get_market_snapshot

router = APIRouter(prefix="/api/v1/chat", tags=["RAG Chat"])


class ChatTurn(BaseModel):
    role: Literal["user", "assistant", "system"]
    content: str


class ChatRequest(BaseModel):
    ticker: str = Field(default="RELIANCE.NS", min_length=1, max_length=20)
    messages: list[ChatTurn] = Field(..., min_length=1)
    top_k: int = Field(default=4, ge=1, le=10)
    include_live_market: bool = True


class ChatResponse(BaseModel):
    ticker: str
    reply: str
    citations: list[Citation]
    llm_provider: str
    llm_model: str
    role: str = "analyst"
    guardrail_blocked: bool = False
    dashboard: dict | None = None


def _classify_query_intent(text: str) -> Literal["risk", "chart", "fundamentals", "valuation"]:
    """Classify user query intent so the visual widget only shows what was asked."""
    q = text.lower()
    asks_valuation = any(
        k in q
        for k in (
            "valuation",
            "price target",
            "target price",
            "fair value",
            "dcf",
            "buy",
            "sell",
            "hold",
            "invest",
            "p/e",
            "pe ratio",
            "overvalued",
            "undervalued",
            "worth",
        )
    )
    if not asks_valuation:
        if any(
            k in q
            for k in (
                "risk",
                "risks",
                "headwind",
                "threat",
                "challenge",
                "downside",
                "litigation",
                "regulatory",
                "debt",
                "leverage",
            )
        ):
            return "risk"
        if any(
            k in q
            for k in (
                "chart",
                "price trend",
                "rsi",
                "macd",
                "moving average",
                "sma",
                "technical",
                "momentum",
            )
        ):
            return "chart"
        if any(
            k in q
            for k in (
                "revenue",
                "profit",
                "margin",
                "roe",
                "roa",
                "earnings",
                "financial performance",
                "balance sheet",
                "cash flow",
                "ebitda",
                "5-year",
                "five year",
            )
        ):
            return "fundamentals"
    return "valuation"


def _derive_verdict(upside_pct: float, trend_signal: str) -> tuple[str, str, str]:
    """Return (verdict, conviction, beginner_summary)."""
    if upside_pct >= 20:
        return (
            "STRONG BUY",
            "HIGH",
            f"Shares appear meaningfully undervalued (+{upside_pct:.1f}% estimated upside) with {trend_signal.lower()} momentum.",
        )
    if upside_pct >= 8:
        return (
            "BUY",
            "MEDIUM" if trend_signal != "BULLISH" else "HIGH",
            f"Trading at a discount to estimated fair value (+{upside_pct:.1f}% upside), offering a favorable risk-reward entry.",
        )
    if upside_pct <= -18:
        return (
            "SELL",
            "HIGH",
            f"Current price sits well above estimated fair value ({upside_pct:.1f}% downside), indicating stretched valuation.",
        )
    if upside_pct <= -8:
        return (
            "UNDERPERFORM",
            "MEDIUM",
            f"Valuation looks slightly rich ({upside_pct:.1f}% vs. fair value); consider waiting for a pullback.",
        )
    return (
        "HOLD",
        "MEDIUM",
        f"Trading close to estimated fair value ({upside_pct:+.1f}%); existing holders can stay invested while awaiting catalysts.",
    )


def _detect_ticker_from_message(text: str, fallback_ticker: str) -> str:
    """Detect if the user's message explicitly mentions any NSE/BSE stock symbol or company name."""
    upper = text.upper()
    m = re.search(r"\b([A-Z0-9&-]{2,15}\.(?:NS|BO))\b", upper)
    if m:
        return m.group(1)

    for sym, name, _ in BUILTIN_INDIAN_STOCKS:
        if re.search(rf"\b{re.escape(sym)}\b", upper):
            return f"{sym}.NS"
        clean_name = re.sub(r"\s+(LIMITED|LTD\.?|INDIA|CORP\.?)\b", "", name.upper()).strip()
        if len(clean_name) >= 4 and clean_name in upper:
            return f"{sym}.NS"

    return normalize_indian_ticker(fallback_ticker)


def _detect_all_tickers_from_message(text: str) -> list[str]:
    """Detect all NSE/BSE tickers mentioned in a comparison query (up to 4)."""
    upper = text.upper()
    found: list[str] = []
    for sym, name, _ in BUILTIN_INDIAN_STOCKS:
        clean_name = re.sub(r"\s+(LIMITED|LTD\.?|INDIA|CORP\.?)\b", "", name.upper()).strip()
        if re.search(rf"\b{re.escape(sym)}\b", upper) or (
            len(clean_name) >= 4 and clean_name in upper
        ):
            t = f"{sym}.NS"
            if t not in found:
                found.append(t)
        if len(found) >= 4:
            break
    return found


async def _build_comparison_row(ticker: str, allow_live: bool) -> dict[str, Any]:
    snap = await get_market_snapshot(ticker, allow_live=allow_live)
    fin = await get_financial_statements_and_ratios(ticker, allow_live=allow_live)
    dcf = compute_dcf_valuation(fin)
    target_price = float(dcf["intrinsic_value_per_share"])
    upside_pct = float(dcf["implied_upside_pct"])
    verdict, _, _ = _derive_verdict(upside_pct, snap.technicals.trend_signal)
    return {
        "ticker": ticker,
        "company_name": snap.company_name,
        "sector": snap.sector,
        "current_price": round(snap.price, 2),
        "change_pct": round(snap.change_pct, 2),
        "pe_ratio": snap.pe_ratio,
        "ev_to_ebitda": dcf.get("ev_to_ebitda"),
        "revenue_growth_pct": round((snap.revenue_growth_yoy or 0) * 100, 1)
        if snap.revenue_growth_yoy is not None
        else None,
        "profit_margin_pct": round((snap.profit_margin or 0) * 100, 1)
        if snap.profit_margin is not None
        else None,
        "roe_pct": fin.get("roe_pct"),
        "debt_to_equity": fin.get("debt_to_equity"),
        "target_price": round(target_price, 2),
        "upside_pct": round(upside_pct, 2),
        "verdict": verdict,
    }


@router.post("", response_model=ChatResponse)
async def rag_chat(
    payload: ChatRequest,
    retriever: HybridRetriever = Depends(get_retriever),
    llm: LLMClient = Depends(get_llm_client),
    user: UserContext = Depends(get_current_user),
) -> ChatResponse:
    t_start = time.perf_counter()
    req_id = str(uuid.uuid4())[:8]
    tracker = get_observability_tracker()
    cache = get_semantic_cache()

    last_user_msg = next(
        (m.content for m in reversed(payload.messages) if m.role == "user"),
        payload.messages[-1].content,
    )
    mentioned_tickers = _detect_all_tickers_from_message(last_user_msg)
    ticker = mentioned_tickers[0] if mentioned_tickers else _detect_ticker_from_message(last_user_msg, payload.ticker)

    # 1. Input RBAC Guardrail
    decision = check_query_guardrail(last_user_msg, user.role)
    if not decision.allowed:
        get_audit_log().record(
            user_email=user.email,
            role=user.role,
            action="CHAT_QUERY",
            status="BLOCKED",
            ticker=ticker,
            details=decision.reason,
        )
        tracker.record(
            request_id=req_id,
            endpoint="chat",
            ticker=ticker,
            role=user.role,
            provider="rbac-guardrail",
            model="policy-enforcer",
            latency_ms=round((time.perf_counter() - t_start) * 1000),
            prompt_chars=len(last_user_msg),
            output_chars=0,
            guardrail_blocked=True,
        )
        return ChatResponse(
            ticker=ticker,
            reply=(
                f"**Access Restricted (Analyst Role Guardrail):** {decision.reason}\n\n"
                "Please rephrase your question to focus on public financial statements, "
                "operating performance, valuation, or technical indicators."
            ),
            citations=[],
            llm_provider="rbac-guardrail",
            llm_model="policy-enforcer",
            role=user.role,
            guardrail_blocked=True,
        )

    # 2. Semantic Cache Check
    cache_key = cache.make_key(last_user_msg, ticker, user.role)
    cached_resp: ChatResponse | None = cache.get(cache_key)
    if cached_resp is not None:
        tracker.record(
            request_id=req_id,
            endpoint="chat",
            ticker=ticker,
            role=user.role,
            provider=cached_resp.llm_provider,
            model=cached_resp.llm_model,
            latency_ms=round((time.perf_counter() - t_start) * 1000),
            prompt_chars=len(last_user_msg),
            output_chars=len(cached_resp.reply),
            cache_hit=True,
            citation_count=len(cached_resp.citations),
        )
        return cached_resp

    is_admin = user.role == "admin"
    retrieval, snap, fin = await asyncio.gather(
        retriever.retrieve(
            query=f"{ticker} {last_user_msg}",
            ticker=ticker,
            top_k=payload.top_k,
            include_confidential=is_admin,
        ),
        get_market_snapshot(ticker, allow_live=payload.include_live_market),
        get_financial_statements_and_ratios(
            ticker, allow_live=payload.include_live_market
        ),
    )
    citations = retrieval.results

    context_blocks = [
        f"[{c.citation_id}] {c.title} ({c.filing_type} FY{c.fiscal_year}, {c.section}):\n{c.excerpt}"
        for c in citations
    ]
    rag_context = "\n\n".join(context_blocks) if context_blocks else "No indexed public filings found for this ticker."

    market_ctx = (
        f"Live Market Snapshot for {snap.company_name} ({ticker}): "
        f"Price INR {snap.price:.2f} ({snap.change_pct:+.2f}%), "
        f"Trend {snap.technicals.trend_signal}, RSI-14 {snap.technicals.rsi_14}, "
        f"P/E {snap.pe_ratio}, Forward P/E {snap.forward_pe}."
    )

    history_text = "\n".join(f"{m.role.upper()}: {m.content}" for m in payload.messages[-6:])
    rsi_display = f"{snap.technicals.rsi_14:.1f}" if snap.technicals.rsi_14 is not None else "N/A"

    if citations:
        c1 = citations[0]
        fallback_reply = (
            f"**{snap.company_name} ({ticker})** — INR {snap.price:.2f} ({snap.change_pct:+.2f}%), "
            f"technical trend **{snap.technicals.trend_signal}** (RSI-14: {rsi_display}).\n\n"
            f"{c1.excerpt} [{c1.citation_id}]"
        )
    else:
        fallback_reply = (
            f"**{snap.company_name} ({ticker})** is trading at **INR {snap.price:.2f}** ({snap.change_pct:+.2f}%) "
            f"with a **{snap.technicals.trend_signal}** technical signal (RSI-14: {rsi_display})."
        )

    cite_instruction = (
        "Cite filing facts inline using [C1], [C2], etc."
        if is_admin
        else "Provide a clean, concise financial analysis answer WITHOUT citing internal document IDs or exposing confidential/insider details."
    )

    resp = await llm.complete(
        system_prompt=(
            "You are WarrenGPT Copilot, an institutional equity research assistant. "
            "Answer the user's question concisely using only the provided public filing excerpts and market snapshot. "
            "Strictly answer ONLY what the user asked—do not volunteer unrelated valuation multiples, P/E ratios, or buy/sell recommendations if the user asked specifically about risks, operations, or another focused topic. "
            + cite_instruction
        ),
        user_prompt=(
            f"{market_ctx}\n\n"
            f"Retrieved Context:\n{rag_context}\n\n"
            f"Conversation History:\n{history_text}"
        ),
        fallback_content=fallback_reply,
    )

    final_reply = sanitize_output_for_analyst(resp.content, user.role)
    returned_citations = citations if is_admin else []

    query_intent = _classify_query_intent(last_user_msg)
    dashboard_payload: dict | None = None
    try:
        dcf = compute_dcf_valuation(fin)
        target_price = float(dcf["intrinsic_value_per_share"])
        upside_pct = float(dcf["implied_upside_pct"])
        verdict, conviction, beginner_summary = _derive_verdict(
            upside_pct, snap.technicals.trend_signal
        )
        dashboard_payload = {
            "focus": query_intent,
            "ticker": ticker,
            "company_name": snap.company_name,
            "sector": snap.sector,
            "currency": snap.currency,
            "current_price": round(snap.price, 2),
            "change": round(snap.change, 2),
            "change_pct": round(snap.change_pct, 2),
            "target_price": round(target_price, 2),
            "upside_pct": round(upside_pct, 2),
            "verdict": verdict,
            "conviction": conviction,
            "beginner_summary": beginner_summary,
            "week_52_low": snap.week_52_low,
            "week_52_high": snap.week_52_high,
            "pe_ratio": snap.pe_ratio,
            "forward_pe": snap.forward_pe,
            "ev_to_ebitda": dcf.get("ev_to_ebitda"),
            "revenue_growth_pct": round((snap.revenue_growth_yoy or 0) * 100, 1)
            if snap.revenue_growth_yoy is not None
            else None,
            "profit_margin_pct": round((snap.profit_margin or 0) * 100, 1)
            if snap.profit_margin is not None
            else None,
            "roe_pct": fin.get("roe_pct"),
            "debt_to_equity": fin.get("debt_to_equity"),
            "rsi_14": snap.technicals.rsi_14,
            "trend_signal": snap.technicals.trend_signal,
            "volatility_30d_pct": snap.technicals.volatility_30d_pct,
            "history": [
                {
                    "date": b.date,
                    "close": round(b.close, 2),
                    "sma_20": round(b.sma_20, 2) if b.sma_20 is not None else None,
                    "volume": b.volume,
                }
                for b in snap.history[-30:]
            ],
        }
        if len(mentioned_tickers) >= 2:
            comp_rows = await asyncio.gather(
                *[_build_comparison_row(t, payload.include_live_market) for t in mentioned_tickers]
            )
            dashboard_payload["focus"] = "comparison"
            dashboard_payload["comparison"] = comp_rows
    except Exception:
        dashboard_payload = None

    get_audit_log().record(
        user_email=user.email,
        role=user.role,
        action="CHAT_QUERY",
        status="ALLOWED",
        ticker=ticker,
        details=f"Returned {len(returned_citations)} visible citations",
    )

    chat_response = ChatResponse(
        ticker=ticker,
        reply=final_reply,
        citations=returned_citations,
        llm_provider=resp.provider,
        llm_model=resp.model,
        role=user.role,
        guardrail_blocked=False,
        dashboard=dashboard_payload,
    )
    cache.set(cache_key, chat_response)
    tracker.record(
        request_id=req_id,
        endpoint="chat",
        ticker=ticker,
        role=user.role,
        provider=resp.provider,
        model=resp.model,
        latency_ms=round((time.perf_counter() - t_start) * 1000),
        prompt_chars=len(last_user_msg) + len(rag_context),
        output_chars=len(final_reply),
        cache_hit=False,
        citation_count=len(returned_citations),
    )
    return chat_response


@router.post("/stream")
async def rag_chat_stream(
    payload: ChatRequest,
    retriever: HybridRetriever = Depends(get_retriever),
    llm: LLMClient = Depends(get_llm_client),
    user: UserContext = Depends(get_current_user),
) -> StreamingResponse:
    """True end-to-end SSE streaming endpoint for immediate Analyst responses."""
    t_start = time.perf_counter()
    req_id = str(uuid.uuid4())[:8]
    tracker = get_observability_tracker()
    cache = get_semantic_cache()

    last_user_msg = next(
        (m.content for m in reversed(payload.messages) if m.role == "user"),
        payload.messages[-1].content,
    )
    mentioned_tickers = _detect_all_tickers_from_message(last_user_msg)
    ticker = mentioned_tickers[0] if mentioned_tickers else _detect_ticker_from_message(last_user_msg, payload.ticker)

    async def _event_gen():
        # 1. Input RBAC Guardrail
        decision = check_query_guardrail(last_user_msg, user.role)
        if not decision.allowed:
            get_audit_log().record(
                user_email=user.email,
                role=user.role,
                action="CHAT_QUERY",
                status="BLOCKED",
                ticker=ticker,
                details=decision.reason,
            )
            tracker.record(
                request_id=req_id,
                endpoint="chat_stream",
                ticker=ticker,
                role=user.role,
                provider="rbac-guardrail",
                model="policy-enforcer",
                latency_ms=round((time.perf_counter() - t_start) * 1000),
                prompt_chars=len(last_user_msg),
                output_chars=0,
                guardrail_blocked=True,
            )
            blocked_msg = (
                f"**Access Restricted (Analyst Role Guardrail):** {decision.reason}\n\n"
                "Please rephrase your question to focus on public financial statements, "
                "operating performance, valuation, or technical indicators."
            )
            yield f"data: {json.dumps({'type': 'delta', 'text': blocked_msg})}\r\n\r\n"
            yield f"data: {json.dumps({'type': 'done'})}\r\n\r\n"
            return

        # 2. Semantic Cache Hit (<10ms)
        cache_key = cache.make_key(last_user_msg, ticker, user.role)
        cached_resp: ChatResponse | None = cache.get(cache_key)
        if cached_resp is not None:
            if cached_resp.dashboard:
                yield f"data: {json.dumps({'type': 'dashboard', 'data': cached_resp.dashboard})}\r\n\r\n"
            if cached_resp.citations:
                cites = [c.model_dump() for c in cached_resp.citations]
                yield f"data: {json.dumps({'type': 'citations', 'ticker': ticker, 'provider': cached_resp.llm_provider, 'citations': cites})}\r\n\r\n"
            yield f"data: {json.dumps({'type': 'delta', 'text': cached_resp.reply})}\r\n\r\n"
            yield f"data: {json.dumps({'type': 'done'})}\r\n\r\n"
            tracker.record(
                request_id=req_id,
                endpoint="chat_stream",
                ticker=ticker,
                role=user.role,
                provider=cached_resp.llm_provider,
                model=cached_resp.llm_model,
                latency_ms=round((time.perf_counter() - t_start) * 1000),
                prompt_chars=len(last_user_msg),
                output_chars=len(cached_resp.reply),
                cache_hit=True,
                citation_count=len(cached_resp.citations),
            )
            return

        # 3. Parallel Retrieval + Cached Market/Financials
        is_admin = user.role == "admin"
        retrieval, snap, fin = await asyncio.gather(
            retriever.retrieve(
                query=f"{ticker} {last_user_msg}",
                ticker=ticker,
                top_k=min(3, payload.top_k),
                include_confidential=is_admin,
            ),
            get_market_snapshot(ticker, allow_live=payload.include_live_market),
            get_financial_statements_and_ratios(
                ticker, allow_live=payload.include_live_market
            ),
        )
        citations = retrieval.results
        returned_citations = citations if is_admin else []

        query_intent = _classify_query_intent(last_user_msg)
        dashboard_payload: dict | None = None
        try:
            dcf = compute_dcf_valuation(fin)
            target_price = float(dcf["intrinsic_value_per_share"])
            upside_pct = float(dcf["implied_upside_pct"])
            verdict, conviction, beginner_summary = _derive_verdict(
                upside_pct, snap.technicals.trend_signal
            )
            dashboard_payload = {
                "focus": query_intent,
                "ticker": ticker,
                "company_name": snap.company_name,
                "sector": snap.sector,
                "currency": snap.currency,
                "current_price": round(snap.price, 2),
                "change": round(snap.change, 2),
                "change_pct": round(snap.change_pct, 2),
                "target_price": round(target_price, 2),
                "upside_pct": round(upside_pct, 2),
                "verdict": verdict,
                "conviction": conviction,
                "beginner_summary": beginner_summary,
                "week_52_low": snap.week_52_low,
                "week_52_high": snap.week_52_high,
                "pe_ratio": snap.pe_ratio,
                "forward_pe": snap.forward_pe,
                "ev_to_ebitda": dcf.get("ev_to_ebitda"),
                "revenue_growth_pct": round((snap.revenue_growth_yoy or 0) * 100, 1)
                if snap.revenue_growth_yoy is not None
                else None,
                "profit_margin_pct": round((snap.profit_margin or 0) * 100, 1)
                if snap.profit_margin is not None
                else None,
                "roe_pct": fin.get("roe_pct"),
                "debt_to_equity": fin.get("debt_to_equity"),
                "rsi_14": snap.technicals.rsi_14,
                "trend_signal": snap.technicals.trend_signal,
                "volatility_30d_pct": snap.technicals.volatility_30d_pct,
                "history": [
                    {
                        "date": b.date,
                        "close": round(b.close, 2),
                        "sma_20": round(b.sma_20, 2) if b.sma_20 is not None else None,
                        "volume": b.volume,
                    }
                    for b in snap.history[-30:]
                ],
            }
            if len(mentioned_tickers) >= 2:
                comp_rows = await asyncio.gather(
                    *[_build_comparison_row(t, payload.include_live_market) for t in mentioned_tickers]
                )
                dashboard_payload["focus"] = "comparison"
                dashboard_payload["comparison"] = comp_rows
        except Exception:
            dashboard_payload = None

        # Emit dashboard & citations IMMEDIATELY before LLM streaming
        if dashboard_payload:
            yield f"data: {json.dumps({'type': 'dashboard', 'data': dashboard_payload})}\r\n\r\n"
        if returned_citations:
            cites = [c.model_dump() for c in returned_citations]
            yield f"data: {json.dumps({'type': 'citations', 'ticker': ticker, 'provider': llm.provider, 'citations': cites})}\r\n\r\n"

        context_blocks = [
            f"[{c.citation_id}] {c.title} ({c.filing_type} FY{c.fiscal_year}, {c.section}):\n{c.excerpt}"
            for c in citations
        ]
        rag_context = "\n\n".join(context_blocks) if context_blocks else "No indexed public filings found for this ticker."
        market_ctx = (
            f"Live Market Snapshot for {snap.company_name} ({ticker}): "
            f"Price INR {snap.price:.2f} ({snap.change_pct:+.2f}%), "
            f"Trend {snap.technicals.trend_signal}, RSI-14 {snap.technicals.rsi_14}, "
            f"P/E {snap.pe_ratio}, Forward P/E {snap.forward_pe}."
        )
        history_text = "\n".join(f"{m.role.upper()}: {m.content}" for m in payload.messages[-6:])
        rsi_display = f"{snap.technicals.rsi_14:.1f}" if snap.technicals.rsi_14 is not None else "N/A"
        fallback_reply = (
            f"**{snap.company_name} ({ticker})** — INR {snap.price:.2f} ({snap.change_pct:+.2f}%), "
            f"technical trend **{snap.technicals.trend_signal}** (RSI-14: {rsi_display})."
        )
        cite_instruction = (
            "Cite filing facts inline using [C1], [C2], etc."
            if is_admin
            else "Provide a clean, concise financial analysis answer WITHOUT citing internal document IDs or exposing confidential/insider details."
        )

        # 4. Stream Gemini tokens directly
        chunks: list[str] = []
        async for delta in llm.stream(
            system_prompt=(
                "You are WarrenGPT Copilot, an institutional equity research assistant. "
                "Answer the user's question concisely using only the provided public filing excerpts and market snapshot. "
                "Strictly answer ONLY what the user asked—do not volunteer unrelated valuation multiples, P/E ratios, or buy/sell recommendations if the user asked specifically about risks, operations, or another focused topic. "
                + cite_instruction
            ),
            user_prompt=(
                f"{market_ctx}\n\n"
                f"Retrieved Context:\n{rag_context}\n\n"
                f"Conversation History:\n{history_text}"
            ),
            max_tokens=500,
            fallback_content=fallback_reply,
        ):
            chunks.append(delta)
            yield f"data: {json.dumps({'type': 'delta', 'text': delta})}\r\n\r\n"

        full_reply = sanitize_output_for_analyst("".join(chunks), user.role)
        cache.set(
            cache_key,
            ChatResponse(
                ticker=ticker,
                reply=full_reply,
                citations=returned_citations,
                llm_provider=llm.provider,
                llm_model=llm.settings.llm_model,
                role=user.role,
                guardrail_blocked=False,
                dashboard=dashboard_payload,
            ),
        )
        get_audit_log().record(
            user_email=user.email,
            role=user.role,
            action="CHAT_QUERY",
            status="ALLOWED",
            ticker=ticker,
            details=f"Streamed {len(returned_citations)} visible citations",
        )
        tracker.record(
            request_id=req_id,
            endpoint="chat_stream",
            ticker=ticker,
            role=user.role,
            provider=llm.provider,
            model=llm.settings.llm_model,
            latency_ms=round((time.perf_counter() - t_start) * 1000),
            prompt_chars=len(last_user_msg) + len(rag_context),
            output_chars=len(full_reply),
            cache_hit=False,
            citation_count=len(returned_citations),
        )
        yield f"data: {json.dumps({'type': 'done'})}\r\n\r\n"

    return StreamingResponse(
        _event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class ExportBriefRequest(BaseModel):
    title: str = "WarrenGPT Research Brief"
    ticker: str = "RELIANCE.NS"
    summary: str = ""
    verdict: str | None = None
    current_price: float | None = None
    target_price: float | None = None
    upside_pct: float | None = None


@router.post("/export-pdf")
async def export_chat_pdf(
    payload: ExportBriefRequest,
    user: UserContext = Depends(get_current_user),
) -> Response:
    """Export any chat response or dashboard summary as a branded institutional PDF."""
    def _safe(s: str) -> str:
        return (
            s.replace("₹", "INR ")
            .replace("—", "-")
            .replace("–", "-")
            .encode("latin-1", "replace")
            .decode("latin-1")
        )

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_fill_color(10, 10, 10)
    pdf.rect(0, 0, 210, 30, style="F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 15)
    pdf.set_xy(12, 8)
    pdf.cell(0, 8, _safe(f"WarrenGPT Institutional Brief | {payload.ticker}"))
    pdf.set_font("Helvetica", "", 10)
    pdf.set_xy(12, 18)
    meta = f"Role: {user.role.upper()}"
    if payload.verdict:
        meta += f"  |  Verdict: {payload.verdict}"
    if payload.target_price is not None:
        meta += f"  |  Target: INR {payload.target_price:.2f}"
    pdf.cell(0, 6, _safe(meta))

    pdf.set_xy(12, 38)
    pdf.set_text_color(20, 20, 20)
    pdf.set_font("Helvetica", "B", 12)
    pdf.multi_cell(0, 7, _safe(payload.title))
    pdf.ln(3)

    if payload.current_price is not None:
        pdf.set_font("Helvetica", "B", 10)
        kpi = f"Current Price: INR {payload.current_price:.2f}"
        if payload.target_price is not None:
            kpi += f"   |   Target Price: INR {payload.target_price:.2f}"
        if payload.upside_pct is not None:
            kpi += f"   |   Upside: {payload.upside_pct:+.1f}%"
        pdf.cell(0, 7, _safe(kpi), ln=True)
        pdf.ln(2)

    pdf.set_font("Helvetica", "", 10)
    clean_body = re.sub(r"[#*`]+", "", payload.summary or "")
    pdf.multi_cell(0, 6, _safe(clean_body))

    pdf_bytes = bytes(pdf.output())
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{payload.ticker}_WarrenGPT_Brief.pdf"'
        },
    )
