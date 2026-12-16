from __future__ import annotations

import httpx

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

# Common CIK map for instant SEC EDGAR lookup without extra roundtrips
COMMON_CIKS: dict[str, str] = {
    "NVDA": "0001045810",
    "AAPL": "0000320193",
    "MSFT": "0000789019",
    "AMZN": "0001018724",
    "GOOGL": "0001652044",
    "META": "0001326801",
    "TSLA": "0001318605",
    "AMD": "0000002488",
}


async def fetch_recent_sec_filings_metadata(ticker: str, limit: int = 5) -> list[dict[str, str]]:
    """
    Fetch recent 10-K / 10-Q / 8-K metadata from SEC EDGAR submissions API.
    Respects SEC fair-access User-Agent requirement.
    """
    t = ticker.upper()
    cik = COMMON_CIKS.get(t)
    if not cik:
        return []

    settings = get_settings()
    url = f"https://data.sec.gov/submissions/CIK{cik}.json"
    headers = {"User-Agent": settings.sec_user_agent, "Accept": "application/json"}

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        recent = data.get("filings", {}).get("recent", {})
        forms = recent.get("form", [])
        dates = recent.get("filingDate", [])
        accessions = recent.get("accessionNumber", [])
        primary_docs = recent.get("primaryDocument", [])

        filings: list[dict[str, str]] = []
        for form, fdate, acc, doc in zip(forms, dates, accessions, primary_docs):
            if form in {"10-K", "10-Q", "8-K"}:
                acc_clean = acc.replace("-", "")
                cik_int = str(int(cik))
                filings.append(
                    {
                        "ticker": t,
                        "form": form,
                        "filing_date": fdate,
                        "accession": acc,
                        "url": f"https://www.sec.gov/Archives/edgar/data/{cik_int}/{acc_clean}/{doc}",
                    }
                )
            if len(filings) >= limit:
                break
        return filings
    except Exception as exc:
        logger.warning("sec_edgar_lookup_failed", ticker=t, error=str(exc))
        return []

