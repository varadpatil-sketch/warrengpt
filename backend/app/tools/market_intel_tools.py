from __future__ import annotations

import asyncio
from typing import Any

import yfinance as yf

from app.core.logging import get_logger

logger = get_logger(__name__)

INDIAN_INDICES: dict[str, str] = {
    "^NSEI": "NIFTY 50",
    "^BSESN": "BSE SENSEX",
    "^NSEBANK": "NIFTY BANK",
    "^CNXIT": "NIFTY IT",
}

FALLBACK_INDICES: list[dict[str, Any]] = [
    {"symbol": "^NSEI", "name": "NIFTY 50", "level": 24685.40, "change_pct": 0.42},
    {"symbol": "^BSESN", "name": "BSE SENSEX", "level": 81542.15, "change_pct": 0.39},
    {"symbol": "^NSEBANK", "name": "NIFTY BANK", "level": 53120.80, "change_pct": 0.55},
    {"symbol": "^CNXIT", "name": "NIFTY IT", "level": 43890.25, "change_pct": 0.78},
]


def _fetch_indices_sync() -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    for sym, label in INDIAN_INDICES.items():
        hist = yf.Ticker(sym).history(period="5d", interval="1d")
        if hist is not None and len(hist) >= 2:
            last_c = float(hist["Close"].iloc[-1])
            prev_c = float(hist["Close"].iloc[-2])
            chg_pct = ((last_c - prev_c) / prev_c) * 100.0 if prev_c else 0.0
            results.append(
                {
                    "symbol": sym,
                    "name": label,
                    "level": round(last_c, 2),
                    "change_pct": round(chg_pct, 2),
                }
            )
    if not results:
        raise ValueError("No index data returned")
    return results


async def get_indian_market_intelligence(sector: str, allow_live: bool = True) -> dict[str, Any]:
    """Fetch Indian benchmark index levels (NIFTY 50, SENSEX, NIFTY BANK, NIFTY IT) and sector context."""
    indices = FALLBACK_INDICES
    source = "fallback"
    if allow_live:
        try:
            indices = await asyncio.wait_for(asyncio.to_thread(_fetch_indices_sync), timeout=6.0)
            source = "yfinance"
        except Exception as exc:
            logger.warning("indian_indices_fallback", error=str(exc))

    avg_chg = sum(i["change_pct"] for i in indices) / max(1, len(indices))
    regime = "RISK-ON" if avg_chg > 0.25 else "RISK-OFF" if avg_chg < -0.25 else "CONSOLIDATING"

    return {
        "indices": indices,
        "target_sector": sector,
        "market_regime": regime,
        "data_source": source,
    }

