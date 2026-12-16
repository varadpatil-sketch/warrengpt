from __future__ import annotations

import asyncio
import html
import io
import re
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from urllib.parse import quote_plus

import httpx
import yfinance as yf
from pypdf import PdfReader

from app.core.logging import get_logger
from app.rag.hybrid_retriever import HybridRetriever
from app.schemas.rag import DocumentIngestRequest, DocumentMetadata, DocumentSummary
from app.tools.indian_stocks import BUILTIN_INDIAN_STOCKS, get_indian_universe, normalize_indian_ticker

logger = get_logger(__name__)

NSE_BASE_URL = "https://www.nseindia.com"
NSE_ANNOUNCEMENTS_URL = "https://www.nseindia.com/api/corporate-announcements"
TAG_RE = re.compile(r"<[^>]+>")


def extract_pdf_text(pdf_bytes: bytes, max_pages: int = 12) -> str:
    """Extract clean text from the first N pages of a corporate filing PDF."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages: list[str] = []
    for page in reader.pages[:max_pages]:
        txt = page.extract_text() or ""
        if txt.strip():
            pages.append(txt.strip())
    return "\n\n".join(pages).strip()


def parse_rss_items(xml_text: str, limit: int = 8) -> list[dict[str, str]]:
    """Parse RSS XML items into title, pub_date, link, and cleaned summary."""
    root = ET.fromstring(xml_text)
    items: list[dict[str, str]] = []
    for item in root.findall("./channel/item")[:limit]:
        title = (item.findtext("title") or "").strip()
        pub_date = (item.findtext("pubDate") or "").strip()
        link = (item.findtext("link") or "").strip()
        raw_desc = item.findtext("description") or ""
        clean_desc = html.unescape(TAG_RE.sub(" ", raw_desc)).strip()
        clean_desc = re.sub(r"\s+", " ", clean_desc)
        if title:
            items.append(
                {
                    "title": title,
                    "pub_date": pub_date,
                    "link": link,
                    "summary": clean_desc,
                }
            )
    return items


async def _fetch_nse_announcements(symbol: str, limit: int = 3) -> list[dict[str, str]]:
    """Attempt to fetch recent NSE corporate announcements and PDF attachments."""
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "application/json,text/plain,*/*",
        "Referer": "https://www.nseindia.com/companies-listing/corporate-filings-announcements",
    }
    results: list[dict[str, str]] = []
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            await client.get(NSE_BASE_URL, headers=headers)
            resp = await client.get(
                NSE_ANNOUNCEMENTS_URL,
                params={"index": "equities", "symbol": symbol},
                headers=headers,
            )
            resp.raise_for_status()
            rows = resp.json()
            if not isinstance(rows, list):
                return []

            for row in rows[:limit]:
                desc = (row.get("desc") or row.get("attchmntText") or "Corporate Announcement").strip()
                an_dt = (row.get("an_dt") or "").strip()
                pdf_url = (row.get("attchmntFile") or "").strip()
                text_body = (row.get("attchmntText") or desc).strip()

                if pdf_url and pdf_url.lower().endswith(".pdf"):
                    try:
                        pdf_resp = await client.get(pdf_url, headers=headers)
                        if pdf_resp.status_code == 200 and len(pdf_resp.content) > 500:
                            extracted = await asyncio.to_thread(extract_pdf_text, pdf_resp.content, 8)
                            if len(extracted) > 100:
                                text_body = extracted[:12000]
                    except Exception as pdf_exc:
                        logger.warning("nse_pdf_extract_failed", url=pdf_url, error=str(pdf_exc))

                results.append(
                    {
                        "title": f"{symbol} NSE Filing — {desc[:90]}",
                        "content": text_body,
                        "published_at": an_dt[:10] if an_dt else datetime.now(UTC).date().isoformat(),
                        "source_url": pdf_url or NSE_BASE_URL,
                    }
                )
    except Exception as exc:
        logger.warning("nse_announcements_unavailable", symbol=symbol, error=str(exc))
    return results


async def _fetch_google_news_rss(company_name: str, symbol: str, limit: int = 8) -> list[dict[str, str]]:
    """Fetch live Indian equity news via Google News India RSS feed."""
    q = quote_plus(f'"{company_name}" OR "{symbol}" NSE BSE stock')
    url = f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en"
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
            resp.raise_for_status()
            return parse_rss_items(resp.text, limit=limit)
    except Exception as exc:
        logger.warning("google_news_rss_failed", symbol=symbol, error=str(exc))
        return []


def _fetch_yfinance_news_sync(ticker: str, limit: int = 6) -> list[dict[str, str]]:
    try:
        raw_news = yf.Ticker(ticker).news or []
        items: list[dict[str, str]] = []
        for n in raw_news[:limit]:
            content = n.get("content") if isinstance(n.get("content"), dict) else n
            title = (content.get("title") or n.get("title") or "").strip()
            summary = (content.get("summary") or content.get("description") or "").strip()
            pub = (content.get("pubDate") or "").strip()
            if title:
                items.append({"title": title, "summary": summary, "pub_date": pub})
        return items
    except Exception:
        return []


async def sync_indian_corporate_filings(
    ticker: str,
    retriever: HybridRetriever,
    limit: int = 4,
) -> dict:
    """
    Live ingestion pipeline for Indian NSE/BSE stocks:
    1. Attempts NSE Corporate Announcements + PDF extraction (pypdf)
    2. Pulls live Google News India RSS & yfinance ticker news
    3. Chunks, embeds, and upserts into Qdrant + BM25 idempotently
    """
    norm_ticker = normalize_indian_ticker(ticker)
    base_symbol = norm_ticker.replace(".NS", "").replace(".BO", "")
    stock_info = get_indian_universe().lookup(base_symbol)
    company_name = stock_info.name if stock_info else base_symbol
    current_year = datetime.now(UTC).year
    today_iso = datetime.now(UTC).date().isoformat()

    nse_task = _fetch_nse_announcements(base_symbol, limit=limit)
    rss_task = _fetch_google_news_rss(company_name, base_symbol, limit=8)
    yf_task = asyncio.to_thread(_fetch_yfinance_news_sync, norm_ticker, 6)

    nse_filings, rss_items, yf_items = await asyncio.gather(nse_task, rss_task, yf_task)

    ingested_docs: list[DocumentSummary] = []
    sources_used: list[str] = []

    for filing in nse_filings:
        if len(filing["content"]) < 30:
            continue
        summary = await retriever.ingest_document(
            DocumentIngestRequest(
                title=filing["title"],
                content=filing["content"],
                metadata=DocumentMetadata(
                    ticker=norm_ticker,
                    company_name=company_name,
                    filing_type="8-K",
                    fiscal_year=current_year,
                    section="NSE Corporate Announcement",
                    source_url=filing["source_url"],
                    published_at=filing["published_at"],
                ),
            )
        )
        ingested_docs.append(summary)
        if "nse_announcements" not in sources_used:
            sources_used.append("nse_announcements")

    combined_news = rss_items + [
        {"title": y["title"], "pub_date": y["pub_date"], "summary": y["summary"], "link": ""}
        for y in yf_items
        if y["title"] not in {r["title"] for r in rss_items}
    ]

    if combined_news:
        lines = ["Live Market & Corporate Developments\n"]
        for item in combined_news[:10]:
            date_tag = f" ({item['pub_date'][:16]})" if item.get("pub_date") else ""
            snippet = f" — {item['summary']}" if item.get("summary") else ""
            lines.append(f"- {item['title']}{date_tag}{snippet}")

        news_summary = await retriever.ingest_document(
            DocumentIngestRequest(
                title=f"{base_symbol} Live Market News & Filings Digest ({today_iso})",
                content="\n\n".join(lines),
                metadata=DocumentMetadata(
                    ticker=norm_ticker,
                    company_name=company_name,
                    filing_type="ANALYST_NOTE",
                    fiscal_year=current_year,
                    section="Live Market Intelligence",
                    published_at=today_iso,
                ),
            )
        )
        ingested_docs.append(news_summary)
        if rss_items:
            sources_used.append("google_news_india_rss")
        if yf_items:
            sources_used.append("yfinance_news")

    return {
        "ticker": norm_ticker,
        "company_name": company_name,
        "synced_documents": len(ingested_docs),
        "sources_used": sources_used,
        "documents": ingested_docs,
    }


async def sync_top_indian_stocks(
    retriever: HybridRetriever,
    stock_count: int = 50,
    filings_per_stock: int = 1,
    concurrency: int = 6,
) -> dict:
    """Concurrently sync live NSE announcements & market news for the top N Indian NSE/BSE stocks."""
    targets = [f"{sym}.NS" for sym, _, _ in BUILTIN_INDIAN_STOCKS[:stock_count]]
    sem = asyncio.Semaphore(concurrency)

    async def _worker(ticker: str) -> dict:
        async with sem:
            try:
                return await asyncio.wait_for(
                    sync_indian_corporate_filings(ticker=ticker, retriever=retriever, limit=filings_per_stock),
                    timeout=25.0,
                )
            except Exception as exc:
                logger.warning("batch_sync_stock_failed", ticker=ticker, error=str(exc))
                return {"ticker": ticker, "synced_documents": 0, "sources_used": [], "documents": []}

    results = await asyncio.gather(*[_worker(t) for t in targets])
    total_docs = sum(r["synced_documents"] for r in results)
    succeeded = sum(1 for r in results if r["synced_documents"] > 0)

    return {
        "requested_stocks": len(targets),
        "stocks_with_new_data": succeeded,
        "total_synced_documents": total_docs,
        "total_indexed_chunks": retriever.bm25.total_chunks,
        "total_indexed_documents": len(retriever.list_documents()),
    }

