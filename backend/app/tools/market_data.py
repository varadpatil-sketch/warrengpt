from __future__ import annotations

import asyncio
import math
import time
from datetime import UTC, datetime, timedelta

import numpy as np
import yfinance as yf

from app.core.logging import get_logger
from app.schemas.market import MarketSnapshot, PriceBar, TechnicalIndicators
from app.tools.indian_stocks import get_indian_universe, normalize_indian_ticker

logger = get_logger(__name__)

# Deterministic INR fallback profiles if yfinance is offline or rate-limited
FALLBACK_PROFILES: dict[str, dict] = {
    "RELIANCE": {
        "company_name": "Reliance Industries Limited",
        "sector": "Energy & Telecom",
        "price": 1284.50,
        "change": 18.20,
        "market_cap": 17_380_000_000_000,
        "pe_ratio": 25.4,
        "forward_pe": 22.1,
        "price_to_sales": 1.85,
        "revenue_growth_yoy": 0.085,
        "profit_margin": 0.078,
    },
    "TCS": {
        "company_name": "Tata Consultancy Services Limited",
        "sector": "IT Services",
        "price": 4142.80,
        "change": 34.60,
        "market_cap": 14_990_000_000_000,
        "pe_ratio": 31.2,
        "forward_pe": 27.6,
        "price_to_sales": 5.9,
        "revenue_growth_yoy": 0.064,
        "profit_margin": 0.194,
    },
    "HDFCBANK": {
        "company_name": "HDFC Bank Limited",
        "sector": "Banking & Financial Services",
        "price": 1796.40,
        "change": 14.90,
        "market_cap": 13_680_000_000_000,
        "pe_ratio": 19.8,
        "forward_pe": 17.4,
        "price_to_sales": 4.2,
        "revenue_growth_yoy": 0.145,
        "profit_margin": 0.215,
    },
    "INFY": {
        "company_name": "Infosys Limited",
        "sector": "IT Services",
        "price": 1918.25,
        "change": 22.10,
        "market_cap": 7_960_000_000_000,
        "pe_ratio": 28.9,
        "forward_pe": 25.2,
        "price_to_sales": 4.9,
        "revenue_growth_yoy": 0.058,
        "profit_margin": 0.172,
    },
    "ICICIBANK": {
        "company_name": "ICICI Bank Limited",
        "sector": "Banking & Financial Services",
        "price": 1312.75,
        "change": 11.40,
        "market_cap": 9_240_000_000_000,
        "pe_ratio": 19.2,
        "forward_pe": 16.9,
        "price_to_sales": 4.4,
        "revenue_growth_yoy": 0.162,
        "profit_margin": 0.241,
    },
    "TATAMOTORS": {
        "company_name": "Tata Motors Limited",
        "sector": "Automobiles",
        "price": 788.60,
        "change": 9.85,
        "market_cap": 2_900_000_000_000,
        "pe_ratio": 9.4,
        "forward_pe": 10.2,
        "price_to_sales": 0.65,
        "revenue_growth_yoy": 0.072,
        "profit_margin": 0.068,
    },
}


def _compute_technicals(closes: list[float]) -> TechnicalIndicators:
    if len(closes) < 15:
        return TechnicalIndicators()

    arr = np.array(closes, dtype=float)

    # RSI-14
    deltas = np.diff(arr)
    gains = np.where(deltas > 0, deltas, 0.0)
    losses = np.where(deltas < 0, -deltas, 0.0)
    avg_gain = float(np.mean(gains[-14:]))
    avg_loss = float(np.mean(losses[-14:]))
    if avg_loss == 0:
        rsi_14 = 100.0
    else:
        rs = avg_gain / avg_loss
        rsi_14 = round(100.0 - (100.0 / (1.0 + rs)), 2)

    sma_20 = round(float(np.mean(arr[-20:])), 2) if len(arr) >= 20 else None
    sma_50 = round(float(np.mean(arr[-50:])), 2) if len(arr) >= 50 else None
    sma_200 = round(float(np.mean(arr[-200:])), 2) if len(arr) >= 200 else None

    # EMA helper for MACD (12, 26, 9)
    def _ema(data: np.ndarray, span: int) -> np.ndarray:
        alpha = 2.0 / (span + 1.0)
        out = np.empty_like(data)
        out[0] = data[0]
        for i in range(1, len(data)):
            out[i] = alpha * data[i] + (1.0 - alpha) * out[i - 1]
        return out

    ema_12 = _ema(arr, 12)
    ema_26 = _ema(arr, 26)
    macd_line = ema_12 - ema_26
    signal_line = _ema(macd_line, 9)
    macd = round(float(macd_line[-1]), 3)
    macd_signal = round(float(signal_line[-1]), 3)

    # 30d annualized volatility
    returns = np.diff(np.log(arr[-31:])) if len(arr) >= 31 else np.diff(np.log(arr))
    vol_30d = round(float(np.std(returns) * math.sqrt(252) * 100), 2) if len(returns) > 1 else None

    # Bollinger Bands (20, 2)
    bb_upper = bb_lower = None
    if len(arr) >= 20:
        std_20 = float(np.std(arr[-20:]))
        mean_20 = float(np.mean(arr[-20:]))
        bb_upper = round(mean_20 + 2.0 * std_20, 2)
        bb_lower = round(mean_20 - 2.0 * std_20, 2)

    last_price = float(arr[-1])
    trend = "NEUTRAL"
    if sma_20 and sma_50:
        if last_price > sma_20 > sma_50 and macd > macd_signal:
            trend = "BULLISH"
        elif last_price < sma_20 < sma_50 and macd < macd_signal:
            trend = "BEARISH"
        elif last_price > sma_20:
            trend = "CONSTRUCTIVE"

    return TechnicalIndicators(
        rsi_14=rsi_14,
        macd=macd,
        macd_signal=macd_signal,
        sma_20=sma_20,
        sma_50=sma_50,
        sma_200=sma_200,
        volatility_30d_pct=vol_30d,
        bollinger_upper=bb_upper,
        bollinger_lower=bb_lower,
        trend_signal=trend,
    )


def _synthetic_snapshot(ticker: str) -> MarketSnapshot:
    t = normalize_indian_ticker(ticker)
    base_sym = t.replace(".NS", "").replace(".BO", "")
    universe_entry = get_indian_universe().lookup(base_sym)

    prof = FALLBACK_PROFILES.get(
        base_sym,
        {
            "company_name": universe_entry.name if universe_entry else f"{base_sym} Ltd.",
            "sector": universe_entry.sector if universe_entry else "Indian Equities (NSE/BSE)",
            "price": 850.00 + (sum(ord(c) for c in base_sym) % 1200),
            "change": 8.45,
            "market_cap": 450_000_000_000,
            "pe_ratio": 24.5,
            "forward_pe": 20.8,
            "price_to_sales": 3.4,
            "revenue_growth_yoy": 0.12,
            "profit_margin": 0.14,
        },
    )
    base_price = prof["price"]
    bars: list[PriceBar] = []
    closes: list[float] = []
    today = datetime.now(UTC).date()
    seed = sum(ord(c) for c in t)

    for i in range(90):
        day = today - timedelta(days=90 - i)
        if day.weekday() >= 5:
            continue
        wave = math.sin((i + seed) * 0.22) * 0.035 + (i - 45) * 0.0018
        close = round(base_price * (0.91 + wave + 0.08 * (i / 90)), 2)
        closes.append(close)
        sma20 = round(float(np.mean(closes[-20:])), 2) if len(closes) >= 20 else None
        sma50 = round(float(np.mean(closes[-50:])), 2) if len(closes) >= 50 else None
        bars.append(
            PriceBar(
                date=day.isoformat(),
                open=round(close * 0.994, 2),
                high=round(close * 1.012, 2),
                low=round(close * 0.986, 2),
                close=close,
                volume=int(6_500_000 + (i % 7) * 850_000),
                sma_20=sma20,
                sma_50=sma50,
            )
        )

    last_close = closes[-1] if closes else base_price
    prev_close = closes[-2] if len(closes) >= 2 else last_close - prof["change"]
    change = round(last_close - prev_close, 2)
    change_pct = round((change / prev_close) * 100, 2) if prev_close else 0.0

    return MarketSnapshot(
        ticker=t,
        company_name=prof["company_name"],
        sector=prof["sector"],
        currency="INR",
        price=last_close,
        change=change,
        change_pct=change_pct,
        market_cap=prof["market_cap"],
        pe_ratio=prof["pe_ratio"],
        forward_pe=prof["forward_pe"],
        price_to_sales=prof["price_to_sales"],
        revenue_growth_yoy=prof["revenue_growth_yoy"],
        profit_margin=prof["profit_margin"],
        week_52_high=round(max(closes) * 1.04, 2) if closes else None,
        week_52_low=round(min(closes) * 0.92, 2) if closes else None,
        technicals=_compute_technicals(closes),
        history=bars[-60:],
        data_source="synthetic_fallback",
    )


def _fetch_yfinance_sync(ticker: str) -> MarketSnapshot:
    t = normalize_indian_ticker(ticker)
    base_sym = t.replace(".NS", "").replace(".BO", "")
    universe_entry = get_indian_universe().lookup(base_sym)

    tk = yf.Ticker(t)
    hist = tk.history(period="6mo", interval="1d")
    if hist is None or hist.empty:
        raise ValueError(f"No historical price data returned for {t}")

    info = {}
    try:
        info = tk.info or {}
    except Exception:
        info = {}

    closes = [float(x) for x in hist["Close"].tolist()]
    bars: list[PriceBar] = []
    running_closes: list[float] = []
    for idx, row in hist.iterrows():
        c = round(float(row["Close"]), 2)
        running_closes.append(c)
        sma20 = round(float(np.mean(running_closes[-20:])), 2) if len(running_closes) >= 20 else None
        sma50 = round(float(np.mean(running_closes[-50:])), 2) if len(running_closes) >= 50 else None
        bars.append(
            PriceBar(
                date=idx.strftime("%Y-%m-%d"),
                open=round(float(row["Open"]), 2),
                high=round(float(row["High"]), 2),
                low=round(float(row["Low"]), 2),
                close=c,
                volume=int(row["Volume"]),
                sma_20=sma20,
                sma_50=sma50,
            )
        )

    last_close = closes[-1]
    prev_close = closes[-2] if len(closes) >= 2 else last_close
    change = round(last_close - prev_close, 2)
    change_pct = round((change / prev_close) * 100, 2) if prev_close else 0.0

    fallback_prof = FALLBACK_PROFILES.get(base_sym, {})
    return MarketSnapshot(
        ticker=t,
        company_name=(
            info.get("shortName")
            or info.get("longName")
            or fallback_prof.get("company_name")
            or (universe_entry.name if universe_entry else t)
        ),
        sector=(
            info.get("sector")
            or fallback_prof.get("sector")
            or (universe_entry.sector if universe_entry else "Indian Equities (NSE/BSE)")
        ),
        currency=info.get("currency", "INR"),
        price=round(last_close, 2),
        change=change,
        change_pct=change_pct,
        market_cap=info.get("marketCap"),
        pe_ratio=info.get("trailingPE"),
        forward_pe=info.get("forwardPE"),
        price_to_sales=info.get("priceToSalesTrailing12Months"),
        revenue_growth_yoy=info.get("revenueGrowth"),
        profit_margin=info.get("profitMargins"),
        week_52_high=info.get("fiftyTwoWeekHigh") or round(max(closes), 2),
        week_52_low=info.get("fiftyTwoWeekLow") or round(min(closes), 2),
        technicals=_compute_technicals(closes),
        history=bars[-60:],
        data_source="yfinance",
    )


_SNAPSHOT_CACHE: dict[str, tuple[float, MarketSnapshot]] = {}
_SNAPSHOT_TTL_SECONDS = 180


async def get_market_snapshot(ticker: str, allow_live: bool = True) -> MarketSnapshot:
    """Fetch live yfinance market snapshot & technicals for NSE/BSE stocks with 3-min TTL cache."""
    if not allow_live:
        return _synthetic_snapshot(ticker)
    norm = normalize_indian_ticker(ticker)
    now = time.monotonic()
    cached = _SNAPSHOT_CACHE.get(norm)
    if cached and now < cached[0]:
        return cached[1]
    try:
        snap = await asyncio.wait_for(asyncio.to_thread(_fetch_yfinance_sync, norm), timeout=8.0)
        _SNAPSHOT_CACHE[norm] = (now + _SNAPSHOT_TTL_SECONDS, snap)
        return snap
    except Exception as exc:
        logger.warning("yfinance_fetch_fallback", ticker=norm, error=str(exc))
        return _synthetic_snapshot(norm)
