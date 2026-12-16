from fastapi import APIRouter, Query

from app.schemas.market import MarketSnapshot
from app.tools.financial_tools import compute_dcf_valuation, get_financial_statements_and_ratios
from app.tools.indian_stocks import get_indian_universe, normalize_indian_ticker
from app.tools.market_data import get_market_snapshot
from app.tools.screening_tools import get_stock_screener

router = APIRouter(prefix="/api/v1/market", tags=["Market Data"])


@router.get("/universe/search")
async def search_stock_universe(
    q: str = Query(default="", description="Search symbol or company name"),
    exchange: str = Query(default="ALL", description="ALL, NSE, or BSE"),
    limit: int = Query(default=25, ge=1, le=5000),
    sort: str = Query(default="alpha_asc", description="alpha_asc, alpha_desc, mcap_desc, or mcap_asc"),
) -> dict:
    universe = get_indian_universe()
    return {
        "total_universe": universe.total_count,
        "exchange": exchange.upper(),
        "sort": sort,
        "results": universe.search(query=q, exchange=exchange, limit=limit, sort=sort),
    }


@router.get("/screener")
async def sql_stock_screener(
    sector: str | None = Query(default=None),
    max_pe: float | None = Query(default=None),
    min_margin_pct: float | None = Query(default=None),
    min_growth_pct: float | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
) -> dict:
    return get_stock_screener().screen(
        sector=sector,
        max_pe=max_pe,
        min_margin_pct=min_margin_pct,
        min_growth_pct=min_growth_pct,
        limit=limit,
    )


@router.get("/fundamentals/{ticker}")
async def get_ticker_fundamentals(
    ticker: str,
    live: bool = True,
    wacc: float = Query(default=0.115, ge=0.06, le=0.20),
    terminal_growth: float = Query(default=0.045, ge=0.01, le=0.08),
) -> dict:
    norm = normalize_indian_ticker(ticker)
    fin = await get_financial_statements_and_ratios(norm, allow_live=live)
    dcf = compute_dcf_valuation(fin, wacc=wacc, terminal_growth=terminal_growth)
    return {"ticker": norm, "financials": fin, "valuation": dcf}


@router.get("/{ticker}", response_model=MarketSnapshot)
async def get_ticker_market_data(ticker: str, live: bool = True) -> MarketSnapshot:
    norm = normalize_indian_ticker(ticker)
    return await get_market_snapshot(ticker=norm, allow_live=live)
