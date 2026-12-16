from __future__ import annotations

from typing import Any

from app.tools.indian_stocks import get_indian_universe, normalize_indian_ticker

# Model Indian institutional equity portfolio for exposure & concentration analysis
DEFAULT_MODEL_HOLDINGS: list[dict[str, Any]] = [
    {"ticker": "RELIANCE.NS", "sector": "Energy & Telecom", "weight_pct": 18.0, "beta": 1.05},
    {"ticker": "HDFCBANK.NS", "sector": "Banking & Financial Services", "weight_pct": 16.0, "beta": 0.95},
    {"ticker": "TCS.NS", "sector": "IT Services", "weight_pct": 14.0, "beta": 0.82},
    {"ticker": "ICICIBANK.NS", "sector": "Banking & Financial Services", "weight_pct": 13.0, "beta": 1.08},
    {"ticker": "INFY.NS", "sector": "IT Services", "weight_pct": 12.0, "beta": 0.88},
    {"ticker": "BHARTIARTL.NS", "sector": "Telecommunications", "weight_pct": 10.0, "beta": 0.92},
    {"ticker": "LT.NS", "sector": "Infrastructure & Engineering", "weight_pct": 9.0, "beta": 1.12},
    {"ticker": "TATAMOTORS.NS", "sector": "Automobiles", "weight_pct": 8.0, "beta": 1.28},
]


def analyze_portfolio_exposure(ticker: str, target_sector: str) -> dict[str, Any]:
    """Compute portfolio holdings weight, sector exposure, HHI concentration, and position sizing."""
    norm = normalize_indian_ticker(ticker)
    universe = get_indian_universe().lookup(norm)
    sector = target_sector or (universe.sector if universe else "Indian Equities")

    sector_exposure: dict[str, float] = {}
    portfolio_beta = 0.0
    current_weight = 0.0

    for h in DEFAULT_MODEL_HOLDINGS:
        sec = h["sector"]
        w = h["weight_pct"]
        sector_exposure[sec] = round(sector_exposure.get(sec, 0.0) + w, 2)
        portfolio_beta += (w / 100.0) * h["beta"]
        if h["ticker"] == norm:
            current_weight = w

    # Herfindahl-Hirschman Index (HHI) on sector weights (0 to 10,000)
    hhi = round(sum(w * w for w in sector_exposure.values()), 1)
    target_sector_weight = sector_exposure.get(sector, 0.0)

    if current_weight > 0:
        sizing_rec = f"Core holding ({current_weight:.1f}% weight); maintain or rebalance within ±2.5% band."
    elif target_sector_weight >= 25.0:
        sizing_rec = f"Sector ({sector}) already at {target_sector_weight:.1f}% exposure; cap starter position at 2.5%."
    else:
        sizing_rec = f"Low sector overlap ({target_sector_weight:.1f}%); suitable for 4.0%–5.0% tactical allocation."

    return {
        "target_ticker": norm,
        "current_holding_weight_pct": current_weight,
        "target_sector": sector,
        "target_sector_exposure_pct": target_sector_weight,
        "portfolio_beta": round(portfolio_beta, 2),
        "sector_hhi": hhi,
        "concentration_level": "HIGH" if hhi > 2200 else "MODERATE" if hhi > 1500 else "DIVERSIFIED",
        "sector_breakdown": sector_exposure,
        "sizing_recommendation": sizing_rec,
    }

