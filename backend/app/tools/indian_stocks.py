from __future__ import annotations

import csv
import io
import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

NSE_EQUITY_CSV_URL = "https://archives.nseindia.com/content/equities/EQUITY_L.csv"
BSE_SCRIP_RE = re.compile(r"^\d{6}$")


@dataclass
class IndianStock:
    symbol: str          # Base symbol, e.g. RELIANCE
    name: str            # Company name
    nse_ticker: str      # e.g. RELIANCE.NS
    bse_ticker: str      # e.g. RELIANCE.BO
    isin: str = ""
    sector: str = "Indian Equities"


# Built-in curated Nifty 50 / BSE Sensex / Major Midcap fallback (used immediately if offline)
BUILTIN_INDIAN_STOCKS: list[tuple[str, str, str]] = [
    ("RELIANCE", "Reliance Industries Limited", "Energy & Telecom"),
    ("TCS", "Tata Consultancy Services Limited", "IT Services"),
    ("HDFCBANK", "HDFC Bank Limited", "Banking & Financial Services"),
    ("ICICIBANK", "ICICI Bank Limited", "Banking & Financial Services"),
    ("INFY", "Infosys Limited", "IT Services"),
    ("BHARTIARTL", "Bharti Airtel Limited", "Telecommunications"),
    ("SBIN", "State Bank of India", "Banking & Financial Services"),
    ("LICI", "Life Insurance Corporation of India", "Insurance"),
    ("ITC", "ITC Limited", "FMCG"),
    ("HINDUNILVR", "Hindustan Unilever Limited", "FMCG"),
    ("LT", "Larsen & Toubro Limited", "Infrastructure & Engineering"),
    ("BAJFINANCE", "Bajaj Finance Limited", "NBFC"),
    ("HCLTECH", "HCL Technologies Limited", "IT Services"),
    ("MARUTI", "Maruti Suzuki India Limited", "Automobiles"),
    ("SUNPHARMA", "Sun Pharmaceutical Industries Limited", "Pharmaceuticals"),
    ("TATAMOTORS", "Tata Motors Limited", "Automobiles"),
    ("KOTAKBANK", "Kotak Mahindra Bank Limited", "Banking & Financial Services"),
    ("AXISBANK", "Axis Bank Limited", "Banking & Financial Services"),
    ("WIPRO", "Wipro Limited", "IT Services"),
    ("ULTRACEMCO", "UltraTech Cement Limited", "Cement & Materials"),
    ("TITAN", "Titan Company Limited", "Consumer Discretionary"),
    ("ASIANPAINT", "Asian Paints Limited", "Consumer & Paints"),
    ("NTPC", "NTPC Limited", "Power & Utilities"),
    ("POWERGRID", "Power Grid Corporation of India Limited", "Power & Utilities"),
    ("ONGC", "Oil and Natural Gas Corporation Limited", "Energy"),
    ("COALINDIA", "Coal India Limited", "Metals & Mining"),
    ("TATASTEEL", "Tata Steel Limited", "Metals & Mining"),
    ("JSWSTEEL", "JSW Steel Limited", "Metals & Mining"),
    ("HINDALCO", "Hindalco Industries Limited", "Metals & Mining"),
    ("ADANIENT", "Adani Enterprises Limited", "Conglomerate"),
    ("ADANIPORTS", "Adani Ports and Special Economic Zone Limited", "Infrastructure"),
    ("BAJAJFINSV", "Bajaj Finserv Limited", "Financial Services"),
    ("BAJAJ-AUTO", "Bajaj Auto Limited", "Automobiles"),
    ("M&M", "Mahindra & Mahindra Limited", "Automobiles"),
    ("TECHM", "Tech Mahindra Limited", "IT Services"),
    ("NESTLEIND", "Nestle India Limited", "FMCG"),
    ("BRITANNIA", "Britannia Industries Limited", "FMCG"),
    ("DRREDDY", "Dr. Reddy's Laboratories Limited", "Pharmaceuticals"),
    ("CIPLA", "Cipla Limited", "Pharmaceuticals"),
    ("DIVISLAB", "Divi's Laboratories Limited", "Pharmaceuticals"),
    ("APOLLOHOSP", "Apollo Hospitals Enterprise Limited", "Healthcare"),
    ("EICHERMOT", "Eicher Motors Limited", "Automobiles"),
    ("HEROMOTOCO", "Hero MotoCorp Limited", "Automobiles"),
    ("GRASIM", "Grasim Industries Limited", "Materials"),
    ("INDUSINDBK", "IndusInd Bank Limited", "Banking & Financial Services"),
    ("SBILIFE", "SBI Life Insurance Company Limited", "Insurance"),
    ("HDFCLIFE", "HDFC Life Insurance Company Limited", "Insurance"),
    ("TATACONSUM", "Tata Consumer Products Limited", "FMCG"),
    ("BPCL", "Bharat Petroleum Corporation Limited", "Energy"),
    ("TRENT", "Trent Limited", "Retail"),
    ("BEL", "Bharat Electronics Limited", "Defence & Aerospace"),
    ("HAL", "Hindustan Aeronautics Limited", "Defence & Aerospace"),
    ("ZOMATO", "Zomato Limited", "Consumer Tech"),
    ("DMART", "Avenue Supermarts Limited", "Retail"),
    ("PIDILITIND", "Pidilite Industries Limited", "Chemicals"),
    ("SIEMENS", "Siemens Limited", "Industrial Manufacturing"),
    ("ABB", "ABB India Limited", "Industrial Manufacturing"),
    ("DIXON", "Dixon Technologies (India) Limited", "Electronics Manufacturing"),
    ("JIOFIN", "Jio Financial Services Limited", "Financial Services"),
    ("VEDL", "Vedanta Limited", "Metals & Mining"),
]

# Approximate market capitalization (INR Crores) for major NSE/BSE constituents
BUILTIN_MCAP_CR: dict[str, float] = {
    "RELIANCE": 1738000,
    "TCS": 1499000,
    "HDFCBANK": 1368000,
    "BHARTIARTL": 965000,
    "ICICIBANK": 924000,
    "INFY": 796000,
    "SBIN": 742000,
    "LICI": 584000,
    "ITC": 595000,
    "HINDUNILVR": 568000,
    "LT": 508000,
    "BAJFINANCE": 432000,
    "HCLTECH": 498000,
    "MARUTI": 382000,
    "SUNPHARMA": 438000,
    "TATAMOTORS": 298000,
    "KOTAKBANK": 356000,
    "AXISBANK": 362000,
    "WIPRO": 298000,
    "ULTRACEMCO": 334000,
    "TITAN": 304000,
    "ASIANPAINT": 236000,
    "NTPC": 365000,
    "POWERGRID": 294000,
    "ONGC": 318000,
    "COALINDIA": 264000,
    "TATASTEEL": 196000,
    "JSWSTEEL": 248000,
    "HINDALCO": 148000,
    "ADANIENT": 284000,
    "ADANIPORTS": 272000,
    "BAJAJFINSV": 268000,
    "BAJAJ-AUTO": 256000,
    "M&M": 374000,
    "TECHM": 168000,
    "NESTLEIND": 218000,
    "BRITANNIA": 118000,
    "DRREDDY": 106000,
    "CIPLA": 124000,
    "DIVISLAB": 156000,
    "APOLLOHOSP": 102000,
    "EICHERMOT": 136000,
    "HEROMOTOCO": 94000,
    "GRASIM": 178000,
    "INDUSINDBK": 78000,
    "SBILIFE": 146000,
    "HDFCLIFE": 138000,
    "TATACONSUM": 92000,
    "BPCL": 132000,
    "TRENT": 244000,
    "BEL": 216000,
    "HAL": 286000,
    "ZOMATO": 238000,
    "DMART": 242000,
    "PIDILITIND": 154000,
    "SIEMENS": 262000,
    "ABB": 148000,
    "DIXON": 98000,
    "JIOFIN": 204000,
    "VEDL": 182000,
}


class IndianStockUniverse:
    """Manages the full NSE & BSE listed equity universe with local disk cache + live NSE master sync."""

    def __init__(self) -> None:
        self._stocks: list[IndianStock] = []
        self._by_symbol: dict[str, IndianStock] = {}
        self._load_builtin()

    def _load_builtin(self) -> None:
        stocks: list[IndianStock] = []
        for sym, name, sector in BUILTIN_INDIAN_STOCKS:
            stocks.append(
                IndianStock(
                    symbol=sym,
                    name=name,
                    nse_ticker=f"{sym}.NS",
                    bse_ticker=f"{sym}.BO",
                    sector=sector,
                )
            )
        self._set_stocks(stocks)

    def _set_stocks(self, stocks: list[IndianStock]) -> None:
        self._stocks = stocks
        self._by_symbol = {s.symbol.upper(): s for s in stocks}

    def _cache_path(self) -> Path:
        settings = get_settings()
        return settings.data_dir / "indian_stocks_universe.json"

    def load_from_cache(self) -> bool:
        path = self._cache_path()
        if not path.exists():
            return False
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, list) and len(raw) > 50:
                self._set_stocks([IndianStock(**item) for item in raw])
                logger.info("indian_universe_loaded_from_cache", count=len(self._stocks))
                return True
        except Exception as exc:
            logger.warning("indian_universe_cache_load_failed", error=str(exc))
        return False

    async def sync_nse_master(self) -> int:
        """Fetch the full NSE equity master CSV (2,000+ stocks) and cache locally."""
        if self.load_from_cache():
            return len(self._stocks)

        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "text/csv,application/xhtml+xml,*/*",
        }
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                resp = await client.get(NSE_EQUITY_CSV_URL, headers=headers)
                resp.raise_for_status()
                text = resp.text

            reader = csv.DictReader(io.StringIO(text))
            sector_lookup = {sym: sec for sym, _, sec in BUILTIN_INDIAN_STOCKS}
            parsed: list[IndianStock] = []
            seen: set[str] = set()

            for row in reader:
                sym = (row.get("SYMBOL") or "").strip().upper()
                name = (row.get("NAME OF COMPANY") or "").strip()
                series = (row.get(" SERIES") or row.get("SERIES") or "").strip().upper()
                isin = (row.get(" ISIN NUMBER") or row.get("ISIN NUMBER") or "").strip()
                if not sym or not name or sym in seen:
                    continue
                if series and series not in {"EQ", "BE", "BZ"}:
                    continue
                seen.add(sym)
                parsed.append(
                    IndianStock(
                        symbol=sym,
                        name=name,
                        nse_ticker=f"{sym}.NS",
                        bse_ticker=f"{sym}.BO",
                        isin=isin,
                        sector=sector_lookup.get(sym, "Indian Equities (NSE/BSE)"),
                    )
                )

            if len(parsed) > 100:
                self._set_stocks(parsed)
                self._cache_path().write_text(
                    json.dumps([asdict(s) for s in parsed]),
                    encoding="utf-8",
                )
                logger.info("nse_master_synced", count=len(parsed))
        except Exception as exc:
            logger.warning("nse_master_sync_fallback_to_builtin", error=str(exc))

        return len(self._stocks)

    def search(
        self,
        query: str = "",
        exchange: str = "ALL",
        limit: int = 25,
        sort: str = "alpha_asc",
    ) -> list[dict]:
        from app.tools.market_data import FALLBACK_PROFILES

        def _mcap_cr(sym: str) -> float | None:
            prof = FALLBACK_PROFILES.get(sym)
            if prof and prof.get("market_cap"):
                return round(float(prof["market_cap"]) / 1e7, 0)
            return BUILTIN_MCAP_CR.get(sym)

        q = query.strip().upper()
        if not q:
            candidates = list(self._stocks)
        else:
            # Exact / prefix symbol matches first, then substring name/symbol matches
            prefix = [s for s in self._stocks if s.symbol.startswith(q)]
            other = [
                s
                for s in self._stocks
                if not s.symbol.startswith(q) and (q in s.symbol or q in s.name.upper())
            ]
            candidates = prefix + other

        if sort == "alpha_desc":
            candidates.sort(key=lambda s: s.symbol, reverse=True)
        elif sort == "mcap_desc":
            candidates.sort(
                key=lambda s: (_mcap_cr(s.symbol) is None, -(_mcap_cr(s.symbol) or 0.0), s.symbol)
            )
        elif sort == "mcap_asc":
            candidates.sort(
                key=lambda s: (_mcap_cr(s.symbol) is None, _mcap_cr(s.symbol) or 0.0, s.symbol)
            )
        elif not q:
            candidates.sort(key=lambda s: s.symbol)

        matches = candidates[:limit]

        results: list[dict] = []
        ex = exchange.upper()
        for s in matches:
            mcap_cr = _mcap_cr(s.symbol)
            if ex == "BSE":
                results.append(
                    {
                        "symbol": s.symbol,
                        "ticker": s.bse_ticker,
                        "name": s.name,
                        "exchange": "BSE",
                        "sector": s.sector,
                        "market_cap_cr": mcap_cr,
                    }
                )
            elif ex == "NSE":
                results.append(
                    {
                        "symbol": s.symbol,
                        "ticker": s.nse_ticker,
                        "name": s.name,
                        "exchange": "NSE",
                        "sector": s.sector,
                        "market_cap_cr": mcap_cr,
                    }
                )
            else:
                results.append(
                    {
                        "symbol": s.symbol,
                        "ticker": s.nse_ticker,
                        "bse_ticker": s.bse_ticker,
                        "name": s.name,
                        "exchange": "NSE/BSE",
                        "sector": s.sector,
                        "market_cap_cr": mcap_cr,
                    }
                )
        return results

    def lookup(self, ticker: str) -> IndianStock | None:
        base = ticker.upper().replace(".NS", "").replace(".BO", "").strip()
        return self._by_symbol.get(base)

    @property
    def total_count(self) -> int:
        return len(self._stocks)


_universe = IndianStockUniverse()


def get_indian_universe() -> IndianStockUniverse:
    return _universe


def normalize_indian_ticker(ticker: str, default_exchange: str = "NSE") -> str:
    """Normalize a stock symbol to NSE (.NS) or BSE (.BO) yfinance format."""
    t = ticker.strip().upper()
    if not t:
        return "RELIANCE.NS"
    if t.endswith(".NS") or t.endswith(".BO"):
        return t
    if BSE_SCRIP_RE.match(t) or default_exchange.upper() == "BSE":
        return f"{t}.BO"
    return f"{t}.NS"


def detect_ticker_from_message(text: str, fallback_ticker: str) -> str:
    """Detect an NSE/BSE ticker or company name mentioned inside a user query."""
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

    # Also check synced universe stocks for longer company names
    for st in get_indian_universe()._stocks:
        if re.search(rf"\b{re.escape(st.symbol)}\b", upper) and len(st.symbol) >= 4:
            return st.nse_ticker

    return normalize_indian_ticker(fallback_ticker)

