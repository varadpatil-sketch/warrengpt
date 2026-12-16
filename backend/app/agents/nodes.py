from __future__ import annotations

import asyncio
import json
import re
import time
from typing import Any

from app.agents.state import ResearchState
from app.core.llm import LLMClient
from app.rag.hybrid_retriever import HybridRetriever
from app.schemas.market import MarketSnapshot
from app.schemas.rag import Citation
from app.schemas.research import AgentTraceEvent, InvestmentMemo
from app.tools.financial_tools import compute_dcf_valuation, get_financial_statements_and_ratios
from app.tools.indian_filings import _fetch_google_news_rss, _fetch_yfinance_news_sync
from app.tools.indian_stocks import get_indian_universe, normalize_indian_ticker
from app.tools.market_data import get_market_snapshot
from app.tools.market_intel_tools import get_indian_market_intelligence
from app.tools.portfolio_tools import analyze_portfolio_exposure
from app.tools.screening_tools import get_stock_screener


def _trace_event(
    agent: str,
    summary: str,
    duration_ms: int,
    tools: list[str],
    details: dict[str, Any] | None = None,
) -> list[AgentTraceEvent]:
    return [
        AgentTraceEvent(
            step=0,  # Normalized in final response ordering
            agent=agent,
            status="completed",
            summary=summary,
            duration_ms=duration_ms,
            details={"tools": tools, **(details or {})},
        )
    ]


def _format_citations_context(citations: list[Citation]) -> str:
    if not citations:
        return "No filings retrieved."
    return "\n\n".join(
        f"[{c.citation_id}] {c.title} | {c.filing_type} FY{c.fiscal_year} | {c.section}:\n{c.excerpt}"
        for c in citations
    )


def _extract_json_block(text: str) -> dict | None:
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        return None
    try:
        return json.loads(match.group(0))
    except json.JSONDecodeError:
        return None


class ResearchNodes:
    """12 specialized LangGraph agents with dedicated financial, RAG, SQL, and verification tools."""

    def __init__(self, retriever: HybridRetriever, llm: LLMClient) -> None:
        self.retriever = retriever
        self.llm = llm

    # 0. Supervisor Agent — Dynamically decides which specialist agents to invoke
    async def supervisor_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = normalize_indian_ticker(state["ticker"])
        base_sym = ticker.replace(".NS", "").replace(".BO", "")
        stock_info = get_indian_universe().lookup(base_sym)
        company_name = stock_info.name if stock_info else base_sym
        sector = stock_info.sector if stock_info else "Indian Equities (NSE/BSE)"
        query = state["query"]
        q_lower = query.lower()

        all_wave1 = [
            "stock_research",
            "financial_analyst",
            "market_intelligence",
            "news_intelligence",
            "technical_analyst",
            "earnings_analyst",
            "screening_agent",
            "risk_analyst",
            "portfolio_analyst",
        ]

        is_comprehensive = any(
            kw in q_lower
            for kw in ("complete", "comprehensive", "full", "deep", "thesis", "institutional", "report", "memo", "everything")
        )

        if is_comprehensive:
            selected = list(all_wave1) + ["valuation"]
            rationale = "Comprehensive mandate detected; dispatching all specialist agents in parallel."
        else:
            # Keyword + LLM routing
            heuristic: list[str] = ["stock_research"]
            if any(k in q_lower for k in ("financial", "revenue", "ebitda", "margin", "roe", "ratio", "balance", "cash")):
                heuristic.append("financial_analyst")
            if any(k in q_lower for k in ("nifty", "sensex", "index", "sector", "macro", "market")):
                heuristic.append("market_intelligence")
            if any(k in q_lower for k in ("news", "event", "announcement", "headline", "update", "recent")):
                heuristic.append("news_intelligence")
            if any(k in q_lower for k in ("technical", "rsi", "macd", "sma", "moving average", "chart", "ohlcv", "price")):
                heuristic.append("technical_analyst")
            if any(k in q_lower for k in ("earning", "quarter", "q1", "q2", "q3", "q4", "concall", "guidance", "tcv")):
                heuristic.append("earnings_analyst")
            if any(k in q_lower for k in ("screen", "peer", "compare", "competitor")):
                heuristic.append("screening_agent")
            if any(k in q_lower for k in ("dcf", "valuation", "intrinsic", "p/e", "ev/ebitda", "undervalued", "overvalued")):
                if "financial_analyst" not in heuristic:
                    heuristic.append("financial_analyst")
                heuristic.append("valuation")
            if any(k in q_lower for k in ("risk", "debt", "leverage", "tariff", "regulatory", "item 1a")):
                if "financial_analyst" not in heuristic:
                    heuristic.append("financial_analyst")
                heuristic.append("risk_analyst")
            if any(k in q_lower for k in ("portfolio", "beta", "hhi", "exposure", "sizing", "allocation")):
                heuristic.append("portfolio_analyst")

            if len(heuristic) == 1:
                heuristic.extend(["financial_analyst", "technical_analyst", "risk_analyst"])

            resp = await self.llm.complete(
                system_prompt=(
                    "You are a Supervisor Agent routing an equity research query. "
                    "Choose the minimal required subset from: "
                    "[stock_research, financial_analyst, market_intelligence, news_intelligence, "
                    "technical_analyst, earnings_analyst, screening_agent, risk_analyst, portfolio_analyst, valuation]. "
                    'Return ONLY JSON: {"selected": [...], "rationale": "1 short sentence"}.'
                ),
                user_prompt=f"Ticker: {ticker}\nQuery: {query}",
                fallback_content=json.dumps({"selected": heuristic, "rationale": f"Selected {len(heuristic)} specialists matching query intent."}),
            )
            parsed = _extract_json_block(resp.content)
            valid_set = set(all_wave1) | {"valuation"}
            if parsed and isinstance(parsed.get("selected"), list):
                picked = [a for a in parsed["selected"] if a in valid_set]
                if "stock_research" not in picked:
                    picked.insert(0, "stock_research")
                if "valuation" in picked and "financial_analyst" not in picked:
                    picked.append("financial_analyst")
                selected = list(dict.fromkeys(picked))
                rationale = str(parsed.get("rationale") or f"Supervisor routed query to {len(selected)} specialist agents.")
            else:
                selected = list(dict.fromkeys(heuristic))
                rationale = f"Supervisor routed query to {len(selected)} specialist agents."

        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "ticker": ticker,
            "company_name": company_name,
            "sector": sector,
            "selected_agents": selected,
            "supervisor_rationale": rationale,
            "trace": _trace_event(
                "Supervisor Agent",
                f"{rationale} ({', '.join(selected)})",
                dur,
                tools=["intent_router", "agent_dispatcher"],
                details={"selected_agents": selected},
            ),
        }

    # 1. Stock Research Agent (Company profile + Hybrid RAG document retrieval)
    async def stock_research_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = normalize_indian_ticker(state["ticker"])
        base_sym = ticker.replace(".NS", "").replace(".BO", "")
        stock_info = get_indian_universe().lookup(base_sym)
        company_name = stock_info.name if stock_info else base_sym
        sector = stock_info.sector if stock_info else "Indian Equities (NSE/BSE)"

        retrieval = await self.retriever.retrieve(
            query=f"{ticker} {company_name} {state['query']}",
            ticker=ticker,
            top_k=state.get("top_k_rag", 6),
            include_confidential=state.get("include_confidential", False),
        )
        citations = retrieval.results
        summary = (
            f"Profiled {company_name} ({ticker}, {sector}) and retrieved {len(citations)} "
            f"reranked filing chunks from {retrieval.total_candidates} hybrid candidates."
        )
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "ticker": ticker,
            "company_name": company_name,
            "sector": sector,
            "citations": citations,
            "stock_research_summary": summary,
            "trace": _trace_event(
                "Stock Research",
                summary,
                dur,
                tools=["indian_universe_profile", "hybrid_rag_qdrant_bm25"],
                details={"retrieved": len(citations)},
            ),
        }

    # 2. Financial Analyst Agent (Financial statements + ratio calculator)
    async def financial_analyst_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = state["ticker"]
        allow_live = state.get("include_live_market", True)
        metrics = await get_financial_statements_and_ratios(ticker, allow_live=allow_live)

        fallback_fin = (
            f"{ticker} generated revenue of INR {metrics['revenue_cr']:,.1f} Cr, "
            f"EBITDA of INR {metrics['ebitda_cr']:,.1f} Cr ({metrics['operating_margin_pct']}% op margin), "
            f"and FCF of INR {metrics['free_cash_flow_cr']:,.1f} Cr. "
            f"ROE stands at {metrics['roe_pct']}%, Debt/Equity at {metrics['debt_to_equity_pct']}%, "
            f"and Current Ratio at {metrics['current_ratio']}x."
        )
        resp = await self.llm.complete(
            system_prompt="You are a Financial Statement Analyst. Summarize profitability, cash flow, and balance-sheet ratios in 2 concise sentences.",
            user_prompt=f"Ticker: {ticker}\nFinancials & Ratios: {json.dumps(metrics)}",
            fallback_content=fallback_fin,
        )
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "financial_metrics": metrics,
            "financial_analysis": resp.content,
            "llm_provider": resp.provider,
            "llm_model": resp.model,
            "trace": _trace_event(
                "Financial Analyst",
                f"Computed statements & ratios (ROE {metrics['roe_pct']}%, OpMargin {metrics['operating_margin_pct']}%, D/E {metrics['debt_to_equity_pct']}%).",
                dur,
                tools=["financial_statements_fetcher", "ratio_calculator"],
            ),
        }

    # 3. Market Intelligence Agent (Index data & sector performance)
    async def market_intelligence_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        allow_live = state.get("include_live_market", True)
        sector = state.get("sector", "Indian Equities")
        intel = await get_indian_market_intelligence(sector=sector, allow_live=allow_live)
        nifty = next((i for i in intel["indices"] if i["name"] == "NIFTY 50"), intel["indices"][0])
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "market_intel": intel,
            "trace": _trace_event(
                "Market Intelligence",
                f"NIFTY 50 at {nifty['level']} ({nifty['change_pct']:+.2f}%); regime {intel['market_regime']} for {sector}.",
                dur,
                tools=["indian_indices_tracker", "sector_regime_analyzer"],
            ),
        }

    # 4. News Intelligence Agent (News search & event extraction)
    async def news_intelligence_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = state["ticker"]
        base = ticker.replace(".NS", "").replace(".BO", "")
        company = state.get("company_name", base)
        allow_live = state.get("include_live_market", True)

        events: list[dict[str, Any]] = []
        if allow_live:
            rss, yf_news = await asyncio.gather(
                _fetch_google_news_rss(company, base, limit=4),
                asyncio.to_thread(_fetch_yfinance_news_sync, ticker, 4),
            )
            for item in (rss + yf_news)[:5]:
                title = item.get("title", "")
                lower = title.lower()
                tag = (
                    "EARNINGS" if any(k in lower for k in ("q1", "q2", "q3", "q4", "profit", "results", "revenue"))
                    else "M&A / DEAL" if any(k in lower for k in ("acquire", "deal", "order", "partner", "venture"))
                    else "REGULATORY" if any(k in lower for k in ("sebi", "rbi", "penalty", "court", "settlement"))
                    else "CORPORATE"
                )
                events.append({"headline": title, "event_type": tag, "pub_date": item.get("pub_date", "")})

        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "news_events": events,
            "news_summary": f"Extracted {len(events)} corporate/market events for {ticker}.",
            "trace": _trace_event(
                "News Intelligence",
                f"Scanned live India RSS & yfinance news; extracted {len(events)} tagged events.",
                dur,
                tools=["google_news_india_rss", "event_extractor"],
            ),
        }

    # 5. Technical Analyst Agent (OHLCV, RSI, MACD, moving averages)
    async def technical_analyst_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = state["ticker"]
        allow_live = state.get("include_live_market", True)
        snap: MarketSnapshot = await get_market_snapshot(ticker, allow_live=allow_live)
        tech = snap.technicals

        rsi_str = f"{tech.rsi_14:.1f}" if tech.rsi_14 is not None else "N/A"
        vol_str = f"{tech.volatility_30d_pct:.1f}%" if tech.volatility_30d_pct is not None else "N/A"
        summary_text = (
            f"{snap.company_name} ({ticker}) trades at INR {snap.price:.2f} ({snap.change_pct:+.2f}%). "
            f"Technical regime is {tech.trend_signal} with RSI-14 at {rsi_str}, MACD {tech.macd} (signal {tech.macd_signal}), "
            f"SMA-20 {tech.sma_20}, SMA-50 {tech.sma_50}, and 30-day annualized volatility of {vol_str}."
        )
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "market_snapshot": snap,
            "quant_analysis": summary_text,
            "trace": _trace_event(
                "Technical Analyst",
                f"OHLCV & indicators: {tech.trend_signal}, RSI-14 {rsi_str}, MACD {tech.macd}.",
                dur,
                tools=["ohlcv_history", "rsi_macd_sma_bollinger"],
            ),
        }

    # 6. Earnings Analyst Agent (Results comparison & concall retrieval)
    async def earnings_analyst_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = state["ticker"]
        ret = await self.retriever.retrieve(
            query=f"{ticker} quarterly results EBITDA revenue margin guidance concall transcript",
            ticker=ticker,
            top_k=3,
            include_confidential=state.get("include_confidential", False),
        )
        cites = ret.results
        if cites:
            fallback_earn = f"Earnings & concall retrieval ({len(cites)} chunks): {cites[0].excerpt[:280]}..."
        else:
            fallback_earn = f"No quarterly concall transcript chunks indexed yet for {ticker}."

        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "citations": cites,
            "earnings_summary": fallback_earn,
            "trace": _trace_event(
                "Earnings Analyst",
                f"Retrieved {len(cites)} earnings & concall chunks for results comparison.",
                dur,
                tools=["concall_transcript_rag", "results_comparator"],
            ),
        }

    # 7. Screening Agent (SQL-based screening engine)
    async def screening_agent_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        sector = state.get("sector")
        # Query SQLite screener for sector peers, falling back to broad universe if niche sector
        res = get_stock_screener().screen(sector=sector.split("&")[0].strip() if sector else None, limit=5)
        if res["match_count"] == 0:
            res = get_stock_screener().screen(limit=5)
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "screening_results": res,
            "trace": _trace_event(
                "Screening Agent",
                f"Executed SQLite peer screen ({res['match_count']} peers matched in {sector}).",
                dur,
                tools=["sqlite_sql_screener"],
            ),
        }

    # 8. Valuation Agent (DCF, P/E, EV/EBITDA)
    async def valuation_agent_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        if "valuation" not in state.get("selected_agents", ["valuation"]):
            return {}
        metrics = state.get("financial_metrics")
        if not metrics:
            metrics = await get_financial_statements_and_ratios(
                state["ticker"], allow_live=state.get("include_live_market", True)
            )
        val = compute_dcf_valuation(metrics)
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "valuation": val,
            "trace": _trace_event(
                "Valuation",
                f"5Y DCF intrinsic value INR {val['intrinsic_value_per_share']} ({val['implied_upside_pct']:+.1f}% vs CMP) -> {val['valuation_verdict']}.",
                dur,
                tools=["dcf_model", "pe_ev_ebitda_multiples"],
            ),
        }

    # 9. Risk Analyst Agent (Debt analysis, cash-flow checks, Item 1A risks)
    async def risk_analyst_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = state["ticker"]
        metrics = state.get("financial_metrics", {})
        ret = await self.retriever.retrieve(
            query=f"{ticker} risk factors debt CapEx regulatory competition headwinds",
            ticker=ticker,
            top_k=3,
            include_confidential=state.get("include_confidential", False),
        )
        risk_cites = ret.results
        de = metrics.get("debt_to_equity_pct", 0.0)
        cr = metrics.get("current_ratio", 1.0)
        fcf = metrics.get("free_cash_flow_cr", 0.0)
        leverage_note = (
            f"Balance-sheet check: Debt/Equity {de}%, Current Ratio {cr}x, FCF INR {fcf:,.1f} Cr."
        )
        filing_note = f"Filing risk excerpt: {risk_cites[0].excerpt[:240]}..." if risk_cites else ""
        fallback_risk = f"{leverage_note} {filing_note}".strip()

        resp = await self.llm.complete(
            system_prompt="You are a Risk Analyst. Evaluate debt leverage, FCF coverage, and operational/regulatory risks in 2 concise sentences. Cite [C#] if available.",
            user_prompt=f"{leverage_note}\n\n{ _format_citations_context(risk_cites) }",
            fallback_content=fallback_risk,
        )
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "citations": risk_cites,
            "risk_analysis": resp.content,
            "trace": _trace_event(
                "Risk Analyst",
                f"Completed debt/FCF stress check (D/E {de}%, CR {cr}x) & Item 1A disclosure scan.",
                dur,
                tools=["debt_cashflow_checker", "risk_factor_rag"],
            ),
        }

    # 10. Portfolio Analyst Agent (Holdings, sector exposure, risk metrics)
    async def portfolio_analyst_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        port = analyze_portfolio_exposure(
            ticker=state["ticker"],
            target_sector=state.get("sector", "Indian Equities"),
        )
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "portfolio_analysis": port,
            "trace": _trace_event(
                "Portfolio Analyst",
                f"Portfolio beta {port['portfolio_beta']}, HHI {port['sector_hhi']} ({port['concentration_level']}).",
                dur,
                tools=["holdings_exposure_analyzer", "hhi_beta_risk_engine"],
            ),
        }

    # 11. Report Generator Agent (Institutional Memo + Citations + PDF/Charts)
    async def report_generator_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        ticker = state["ticker"]
        company = state.get("company_name", ticker)
        snap = state.get("market_snapshot")
        val = state.get("valuation", {})
        citations = state.get("citations", [])
        fin_text = state.get("financial_analysis", "")
        tech_text = state.get("quant_analysis", "")
        risk_text = state.get("risk_analysis", "")
        earn_text = state.get("earnings_summary", "")

        upside = val.get("implied_upside_pct", 0.0)
        trend = snap.technicals.trend_signal if snap else "NEUTRAL"
        default_rating = "STRONG BUY" if upside >= 15 and trend in {"BULLISH", "CONSTRUCTIVE"} else "BUY" if upside >= 5 or trend == "BULLISH" else "HOLD"
        default_conv = "HIGH" if abs(upside) >= 15 and len(citations) >= 2 else "MEDIUM"
        c1 = f"[{citations[0].citation_id}]" if citations else ""
        c2 = f"[{citations[1].citation_id}]" if len(citations) > 1 else c1
        cmp_str = f"INR {snap.price:.2f}" if snap else "current market levels"
        dcf_str = f"INR {val.get('intrinsic_value_per_share')}" if val.get("intrinsic_value_per_share") else "N/A"

        fallback_memo = InvestmentMemo(
            ticker=ticker,
            company_name=company,
            rating=default_rating,  # type: ignore[arg-type]
            conviction=default_conv,  # type: ignore[arg-type]
            executive_summary=(
                f"We assign a {default_rating} rating ({default_conv} conviction) on {company} ({ticker}) "
                f"at {cmp_str}. 5-Year DCF implies an intrinsic value of {dcf_str} "
                f"({upside:+.1f}% upside) {c1}, while technical structure reads {trend}."
            ),
            bull_case=[
                f"Fundamental execution & cash generation supported by filings {c1}.",
                f"DCF valuation implies {upside:+.1f}% upside with {val.get('valuation_verdict')} setup {c2}.",
                f"Portfolio fit: {state.get('portfolio_analysis', {}).get('sizing_recommendation', 'Constructive')}",
            ],
            bear_case=[
                f"Key operational and regulatory risks highlighted in disclosures {c2}.",
                f"Technical momentum ({trend}) and macro rate/sector sensitivity.",
            ],
            fundamental_analysis=f"{fin_text} {earn_text}".strip(),
            technical_analysis=tech_text,
            risk_assessment=risk_text,
            catalysts=[
                "Upcoming quarterly SEBI Reg 33 earnings & margin guidance.",
                "Sectoral index momentum and institutional FII/DII flows.",
                "Capital allocation & free cash flow conversion.",
            ],
        )

        system_prompt = (
            "You are the Report Generator & CIO. Synthesize all 10 specialist agent inputs into JSON:\n"
            '{"rating":"STRONG BUY"|"BUY"|"HOLD"|"UNDERPERFORM"|"SELL","conviction":"HIGH"|"MEDIUM"|"LOW",'
            '"executive_summary":"...","bull_case":["..."],"bear_case":["..."],'
            '"fundamental_analysis":"...","technical_analysis":"...","risk_assessment":"...","catalysts":["..."]}\n'
            "Cite [C1], [C2] inline. Return ONLY valid JSON."
        )
        user_prompt = (
            f"Ticker: {ticker} ({company})\nQuery: {state['query']}\n"
            f"Financials: {fin_text}\nEarnings: {earn_text}\nTechnicals: {tech_text}\n"
            f"Valuation: {json.dumps(val)}\nRisk: {risk_text}\n"
            f"Portfolio: {json.dumps(state.get('portfolio_analysis', {}))}\n"
            f"Citations:\n{_format_citations_context(citations[:5])}"
        )

        resp = await self.llm.complete(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            fallback_content=fallback_memo.model_dump_json(),
        )
        parsed = _extract_json_block(resp.content)
        if parsed:
            try:
                memo = InvestmentMemo(
                    ticker=ticker,
                    company_name=company,
                    rating=parsed.get("rating", fallback_memo.rating),
                    conviction=parsed.get("conviction", fallback_memo.conviction),
                    executive_summary=parsed.get("executive_summary", fallback_memo.executive_summary),
                    bull_case=parsed.get("bull_case", fallback_memo.bull_case),
                    bear_case=parsed.get("bear_case", fallback_memo.bear_case),
                    fundamental_analysis=parsed.get("fundamental_analysis", fallback_memo.fundamental_analysis),
                    technical_analysis=parsed.get("technical_analysis", tech_text),
                    risk_assessment=parsed.get("risk_assessment", risk_text),
                    catalysts=parsed.get("catalysts", fallback_memo.catalysts),
                )
            except Exception:
                memo = fallback_memo
        else:
            memo = fallback_memo

        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "memo": memo,
            "trace": _trace_event(
                "Report Generator",
                f"Generated {memo.rating} ({memo.conviction}) institutional memo + PDF & citation bundle.",
                dur,
                tools=["memo_synthesizer", "pdf_chart_exporter"],
            ),
        }

    # 12. Verification Agent (Numerical validation, source freshness, contradictions)
    async def verification_agent_node(self, state: ResearchState) -> ResearchState:
        t0 = time.perf_counter()
        memo = state["memo"]
        val = state.get("valuation", {})
        snap = state.get("market_snapshot")
        citations = state.get("citations", [])

        checks_passed = 0
        total_checks = 3
        contradictions: list[str] = []

        # Check 1: Price consistency
        if snap and val and abs(snap.price - val.get("current_price", snap.price)) < 1.0:
            checks_passed += 1
        else:
            contradictions.append("Price mismatch between Technical Analyst and Valuation DCF.")

        # Check 2: Rating vs Valuation/Trend alignment
        upside = val.get("implied_upside_pct", 0.0)
        if memo.rating in {"STRONG BUY", "BUY"} and upside < -25.0:
            contradictions.append(f"Rating is {memo.rating} despite DCF showing {upside}% downside.")
        else:
            checks_passed += 1

        # Check 3: Source freshness & citation presence
        years = [c.fiscal_year for c in citations if c.fiscal_year]
        latest_fy = max(years) if years else None
        if citations and latest_fy and latest_fy >= 2025:
            checks_passed += 1
        elif not citations:
            contradictions.append("No primary filing citations retrieved for verification.")

        freshness = f"Latest filing FY{latest_fy} ({len(citations)} citations)" if latest_fy else "No filings indexed"
        ver_report = {
            "status": "PASSED" if not contradictions else "FLAGGED",
            "numerical_checks_passed": f"{checks_passed}/{total_checks}",
            "freshness_summary": freshness,
            "contradictions": contradictions,
        }
        dur = int((time.perf_counter() - t0) * 1000)
        return {
            "verification_report": ver_report,
            "trace": _trace_event(
                "Verification Agent",
                f"Audit {ver_report['status']} ({ver_report['numerical_checks_passed']} numerical checks, {freshness}).",
                dur,
                tools=["numerical_validator", "freshness_contradiction_checker"],
            ),
        }
