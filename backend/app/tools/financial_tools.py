from __future__ import annotations

import asyncio
import time
from typing import Any

import yfinance as yf

from app.core.logging import get_logger
from app.tools.indian_stocks import normalize_indian_ticker
from app.tools.market_data import FALLBACK_PROFILES, get_market_snapshot

logger = get_logger(__name__)


def _safe_float(val: Any) -> float | None:
    try:
        if val is None:
            return None
        f = float(val)
        return None if f != f else f  # NaN guard
    except Exception:
        return None


def _fetch_statements_sync(ticker: str) -> dict[str, Any]:
    tk = yf.Ticker(ticker)
    info = tk.info or {}
    inc = tk.financials
    bs = tk.balance_sheet
    cf = tk.cashflow

    revenue = operating_income = net_income = ebitda = None
    total_debt = total_cash = equity = current_assets = current_liabilities = None
    ocf = capex = fcf = None

    if inc is not None and not inc.empty:
        col = inc.columns[0]
        for key in ("Total Revenue", "Operating Revenue"):
            if key in inc.index:
                revenue = _safe_float(inc.loc[key, col])
                break
        for key in ("Operating Income", "EBIT"):
            if key in inc.index:
                operating_income = _safe_float(inc.loc[key, col])
                break
        if "Net Income" in inc.index:
            net_income = _safe_float(inc.loc["Net Income", col])
        if "EBITDA" in inc.index:
            ebitda = _safe_float(inc.loc["EBITDA", col])

    if bs is not None and not bs.empty:
        col = bs.columns[0]
        if "Total Debt" in bs.index:
            total_debt = _safe_float(bs.loc["Total Debt", col])
        for key in ("Cash And Cash Equivalents", "Cash Cash Equivalents And Short Term Investments"):
            if key in bs.index:
                total_cash = _safe_float(bs.loc[key, col])
                break
        for key in ("Stockholders Equity", "Total Equity Gross Minority Interest"):
            if key in bs.index:
                equity = _safe_float(bs.loc[key, col])
                break
        if "Current Assets" in bs.index:
            current_assets = _safe_float(bs.loc["Current Assets", col])
        if "Current Liabilities" in bs.index:
            current_liabilities = _safe_float(bs.loc["Current Liabilities", col])

    if cf is not None and not cf.empty:
        col = cf.columns[0]
        if "Operating Cash Flow" in cf.index:
            ocf = _safe_float(cf.loc["Operating Cash Flow", col])
        if "Capital Expenditure" in cf.index:
            capex = _safe_float(cf.loc["Capital Expenditure", col])
        if "Free Cash Flow" in cf.index:
            fcf = _safe_float(cf.loc["Free Cash Flow", col])
        elif ocf is not None and capex is not None:
            fcf = ocf - abs(capex)

    fin_currency = (info.get("financialCurrency") or "").upper()
    trade_currency = (info.get("currency") or "INR").upper()
    fx = 85.5 if (fin_currency == "USD" and trade_currency == "INR") else 1.0

    def _fx(val: float | None) -> float | None:
        return val * fx if val is not None else None

    return {
        "revenue": _fx(revenue),
        "operating_income": _fx(operating_income),
        "net_income": _fx(net_income),
        "ebitda": _fx(ebitda or _safe_float(info.get("ebitda"))),
        "total_debt": _fx(total_debt or _safe_float(info.get("totalDebt"))),
        "total_cash": _fx(total_cash or _safe_float(info.get("totalCash"))),
        "equity": _fx(equity),
        "current_assets": _fx(current_assets),
        "current_liabilities": _fx(current_liabilities),
        "operating_cash_flow": _fx(ocf or _safe_float(info.get("operatingCashflow"))),
        "free_cash_flow": _fx(fcf or _safe_float(info.get("freeCashflow"))),
        "enterprise_value": _fx(_safe_float(info.get("enterpriseValue"))),
        "shares_outstanding": _safe_float(info.get("sharesOutstanding")),
        "book_value_per_share": _safe_float(info.get("bookValue")),
        "roe": _safe_float(info.get("returnOnEquity")),
        "roa": _safe_float(info.get("returnOnAssets")),
        "debt_to_equity": _safe_float(info.get("debtToEquity")),
        "current_ratio": _safe_float(info.get("currentRatio")),
    }


_FINANCIALS_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_FINANCIALS_TTL_SECONDS = 180


async def get_financial_statements_and_ratios(ticker: str, allow_live: bool = True) -> dict[str, Any]:
    """Retrieve financial statements and compute institutional profitability, leverage, and liquidity ratios."""
    norm = normalize_indian_ticker(ticker)
    cache_key = f"{norm}|{allow_live}"
    now = time.monotonic()
    cached = _FINANCIALS_CACHE.get(cache_key)
    if cached and now < cached[0]:
        return cached[1]

    base = norm.replace(".NS", "").replace(".BO", "")
    snap = await get_market_snapshot(norm, allow_live=allow_live)

    stmt: dict[str, Any] = {}
    if allow_live:
        try:
            stmt = await asyncio.wait_for(asyncio.to_thread(_fetch_statements_sync, norm), timeout=7.0)
        except Exception as exc:
            logger.warning("financial_statements_fallback", ticker=norm, error=str(exc))

    prof = FALLBACK_PROFILES.get(base, {})
    mcap = snap.market_cap or prof.get("market_cap") or 500_000_000_000
    margin = snap.profit_margin or prof.get("profit_margin") or 0.14
    pe = snap.pe_ratio or prof.get("pe_ratio") or 24.0
    ps = snap.price_to_sales or prof.get("price_to_sales") or 3.5

    revenue = stmt.get("revenue") or (mcap / ps if ps else mcap * 0.3)
    net_income = stmt.get("net_income") or (mcap / pe if pe else revenue * margin)
    ebitda = stmt.get("ebitda") or (revenue * max(margin * 1.45, 0.18))
    fcf = stmt.get("free_cash_flow") or (net_income * 0.85)
    total_debt = stmt.get("total_debt") or (mcap * 0.12)
    total_cash = stmt.get("total_cash") or (mcap * 0.08)
    equity = stmt.get("equity") or (net_income / 0.16)
    ev = stmt.get("enterprise_value") or (mcap + total_debt - total_cash)

    roe = stmt.get("roe")
    if roe is None and equity:
        roe = net_income / equity

    roa = stmt.get("roa")
    if roa is None and (equity + total_debt):
        roa = net_income / (equity + total_debt)

    d_to_e = stmt.get("debt_to_equity")
    if d_to_e is None and equity:
        d_to_e = (total_debt / equity) * 100.0
    elif d_to_e is not None and d_to_e < 5:
        d_to_e = d_to_e * 100.0

    current_ratio = stmt.get("current_ratio")
    if current_ratio is None and stmt.get("current_assets") and stmt.get("current_liabilities"):
        current_ratio = stmt["current_assets"] / max(1.0, stmt["current_liabilities"])
    current_ratio = current_ratio or 1.45

    operating_margin = (stmt["operating_income"] / revenue) if stmt.get("operating_income") and revenue else max(margin * 1.25, 0.12)
    ev_to_ebitda = (ev / ebitda) if ebitda and ebitda > 0 else None
    fcf_yield_pct = (fcf / mcap) * 100.0 if mcap else None

    result = {
        "ticker": norm,
        "currency": snap.currency,
        "revenue_cr": round(revenue / 1e7, 1),
        "ebitda_cr": round(ebitda / 1e7, 1),
        "net_income_cr": round(net_income / 1e7, 1),
        "free_cash_flow_cr": round(fcf / 1e7, 1),
        "total_debt_cr": round(total_debt / 1e7, 1),
        "total_cash_cr": round(total_cash / 1e7, 1),
        "net_debt_cr": round((total_debt - total_cash) / 1e7, 1),
        "enterprise_value_cr": round(ev / 1e7, 1),
        "roe_pct": round(roe * 100, 2) if roe is not None else 16.5,
        "roa_pct": round(roa * 100, 2) if roa is not None else 8.4,
        "operating_margin_pct": round(operating_margin * 100, 2),
        "net_margin_pct": round(margin * 100, 2),
        "debt_to_equity_pct": round(d_to_e, 1) if d_to_e is not None else 35.0,
        "current_ratio": round(current_ratio, 2),
        "ev_to_ebitda": round(ev_to_ebitda, 2) if ev_to_ebitda else 15.8,
        "fcf_yield_pct": round(fcf_yield_pct, 2) if fcf_yield_pct else 3.2,
        "pe_ratio": round(pe, 2) if pe else None,
        "forward_pe": round(snap.forward_pe, 2) if snap.forward_pe else None,
        "price": snap.price,
        "market_cap": mcap,
        "shares_outstanding": stmt.get("shares_outstanding") or (mcap / max(1.0, snap.price)),
    }
    _FINANCIALS_CACHE[cache_key] = (time.monotonic() + _FINANCIALS_TTL_SECONDS, result)
    return result


def compute_dcf_valuation(
    financials: dict[str, Any],
    wacc: float = 0.115,
    terminal_growth: float = 0.045,
    projection_years: int = 5,
) -> dict[str, Any]:
    """Run a 5-year Discounted Cash Flow (DCF) intrinsic value model for Indian equities (WACC 11.5%)."""
    fcf = financials["free_cash_flow_cr"] * 1e7
    if fcf <= 0:
        fcf = max(1e8, financials["net_income_cr"] * 1e7 * 0.75)

    growth_rate = 0.12
    pv_fcfs = 0.0
    curr = fcf
    for yr in range(1, projection_years + 1):
        # Taper growth slightly toward terminal rate
        yr_g = growth_rate - (yr - 1) * 0.01
        curr = curr * (1.0 + yr_g)
        pv_fcfs += curr / ((1.0 + wacc) ** yr)

    terminal_val = (curr * (1.0 + terminal_growth)) / max(0.01, wacc - terminal_growth)
    pv_terminal = terminal_val / ((1.0 + wacc) ** projection_years)

    enterprise_val = pv_fcfs + pv_terminal
    net_debt = financials["net_debt_cr"] * 1e7
    equity_val = max(1e7, enterprise_val - net_debt)

    shares = max(1.0, financials["shares_outstanding"])
    intrinsic_price = round(equity_val / shares, 2)
    current_price = financials["price"]
    upside_pct = round(((intrinsic_price - current_price) / max(0.01, current_price)) * 100.0, 2)

    return {
        "model": "5-Year FCFF DCF",
        "wacc_pct": round(wacc * 100, 2),
        "terminal_growth_pct": round(terminal_growth * 100, 2),
        "intrinsic_value_per_share": intrinsic_price,
        "current_price": current_price,
        "implied_upside_pct": upside_pct,
        "pe_ratio": financials.get("pe_ratio"),
        "forward_pe": financials.get("forward_pe"),
        "ev_to_ebitda": financials.get("ev_to_ebitda"),
        "valuation_verdict": (
            "UNDERVALUED" if upside_pct >= 12 else "OVERVALUED" if upside_pct <= -12 else "FAIRLY VALUED"
        ),
    }

