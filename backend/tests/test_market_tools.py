import pytest

from app.tools.indian_stocks import get_indian_universe, normalize_indian_ticker
from app.tools.market_data import get_market_snapshot


@pytest.mark.asyncio
async def test_synthetic_indian_market_snapshot_and_technicals():
    assert normalize_indian_ticker("RELIANCE") == "RELIANCE.NS"
    assert normalize_indian_ticker("500325") == "500325.BO"
    assert normalize_indian_ticker("TCS.BO") == "TCS.BO"

    snap = await get_market_snapshot("TCS", allow_live=False)
    assert snap.ticker == "TCS.NS"
    assert snap.currency == "INR"
    assert snap.price > 0
    assert snap.data_source == "synthetic_fallback"
    assert len(snap.history) > 20
    assert snap.technicals.rsi_14 is not None
    assert 0 <= snap.technicals.rsi_14 <= 100
    assert snap.technicals.sma_20 is not None
    assert snap.technicals.trend_signal in {"BULLISH", "BEARISH", "CONSTRUCTIVE", "NEUTRAL"}


def test_indian_universe_search():
    universe = get_indian_universe()
    assert universe.total_count >= 50
    nse_hits = universe.search("HDFC", exchange="NSE", limit=5)
    assert any(h["ticker"] == "HDFCBANK.NS" for h in nse_hits)
    bse_hits = universe.search("RELIANCE", exchange="BSE", limit=5)
    assert any(h["ticker"] == "RELIANCE.BO" for h in bse_hits)
