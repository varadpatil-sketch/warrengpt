from __future__ import annotations

from pydantic import BaseModel, Field


class PriceBar(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int
    sma_20: float | None = None
    sma_50: float | None = None


class TechnicalIndicators(BaseModel):
    rsi_14: float | None = None
    macd: float | None = None
    macd_signal: float | None = None
    sma_20: float | None = None
    sma_50: float | None = None
    sma_200: float | None = None
    volatility_30d_pct: float | None = None
    bollinger_upper: float | None = None
    bollinger_lower: float | None = None
    trend_signal: str = "NEUTRAL"


class MarketSnapshot(BaseModel):
    ticker: str
    company_name: str
    sector: str = "Technology"
    currency: str = "USD"
    price: float
    change: float
    change_pct: float
    market_cap: float | None = None
    pe_ratio: float | None = None
    forward_pe: float | None = None
    price_to_sales: float | None = None
    revenue_growth_yoy: float | None = None
    profit_margin: float | None = None
    week_52_high: float | None = None
    week_52_low: float | None = None
    technicals: TechnicalIndicators = Field(default_factory=TechnicalIndicators)
    history: list[PriceBar] = Field(default_factory=list)
    data_source: str = "yfinance"

