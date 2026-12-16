import pytest

from app.core.config import Settings
from app.rag.hybrid_retriever import HybridRetriever
from app.tools import indian_filings


SAMPLE_RSS = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Google News</title>
    <item>
      <title>Zomato expands Blinkit dark store network across Tier-1 cities</title>
      <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>
      <link>https://example.com/zomato</link>
      <description>&lt;p&gt;Blinkit order volume hit a record high in Q3.&lt;/p&gt;</description>
    </item>
  </channel>
</rss>"""


def test_parse_rss_items():
    items = indian_filings.parse_rss_items(SAMPLE_RSS, limit=5)
    assert len(items) == 1
    assert "Zomato" in items[0]["title"]
    assert "Blinkit order volume" in items[0]["summary"]


@pytest.mark.asyncio
async def test_sync_indian_corporate_filings_mocked(monkeypatch):
    settings = Settings(llm_provider="mock", embedding_provider="local_hash")
    retriever = HybridRetriever(settings=settings, in_memory=True)

    async def fake_nse(symbol: str, limit: int = 3):
        return [
            {
                "title": f"{symbol} NSE Filing — Q3 Financial Results",
                "content": "Consolidated revenue grew 24% YoY with EBITDA margin expanding 180 bps.",
                "published_at": "2026-12-14",
                "source_url": "https://www.nseindia.com/sample.pdf",
            }
        ]

    async def fake_rss(company_name: str, symbol: str, limit: int = 8):
        return indian_filings.parse_rss_items(SAMPLE_RSS, limit=limit)

    monkeypatch.setattr(indian_filings, "_fetch_nse_announcements", fake_nse)
    monkeypatch.setattr(indian_filings, "_fetch_google_news_rss", fake_rss)
    monkeypatch.setattr(indian_filings, "_fetch_yfinance_news_sync", lambda t, limit=6: [])

    res = await indian_filings.sync_indian_corporate_filings("ZOMATO.NS", retriever=retriever, limit=2)
    assert res["ticker"] == "ZOMATO.NS"
    assert res["synced_documents"] == 2
    assert "nse_announcements" in res["sources_used"]
    assert "google_news_india_rss" in res["sources_used"]

    hits = await retriever.retrieve("Blinkit dark store EBITDA", ticker="ZOMATO.NS", top_k=3)
    assert len(hits.results) >= 1

