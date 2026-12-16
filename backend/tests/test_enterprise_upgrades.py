from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_observability_evals_comparison_and_pdf_export():
    async with app.router.lifespan_context(app):
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # Login as admin
            login = await client.post(
                "/api/v1/auth/login",
                json={"email": "admin@equityiq.ai", "password": "admin123"},
            )
            assert login.status_code == 200
            token = login.json()["access_token"]
            headers = {"Authorization": f"Bearer {token}"}

            # 1. Comparison query in chat triggers comparison dashboard + populates cache/metrics
            chat1 = await client.post(
                "/api/v1/chat",
                headers=headers,
                json={
                    "ticker": "HDFCBANK.NS",
                    "messages": [{"role": "user", "content": "Compare HDFC Bank and ICICI Bank"}],
                    "include_live_market": False,
                },
            )
            assert chat1.status_code == 200
            body1 = chat1.json()
            assert body1["dashboard"]["focus"] == "comparison"
            assert len(body1["dashboard"]["comparison"]) >= 2

            # 2. Second identical query hits semantic cache
            chat2 = await client.post(
                "/api/v1/chat",
                headers=headers,
                json={
                    "ticker": "HDFCBANK.NS",
                    "messages": [{"role": "user", "content": "Compare HDFC Bank and ICICI Bank"}],
                    "include_live_market": False,
                },
            )
            assert chat2.status_code == 200

            # 3. Observability metrics reflect requests + cache hit
            metrics = await client.get("/api/v1/observability/metrics", headers=headers)
            assert metrics.status_code == 200
            m = metrics.json()
            assert m["total_requests"] >= 2
            assert m["cache_hits"] >= 1

            # 4. Automated RAG & Guardrail Eval Suite passes
            ev = await client.post("/api/v1/observability/eval", headers=headers)
            assert ev.status_code == 200
            ev_data = ev.json()
            assert ev_data["passed_checks"] == ev_data["total_checks"]

            # 5. Institutional PDF export works
            pdf_resp = await client.post(
                "/api/v1/chat/export-pdf",
                headers=headers,
                json={
                    "title": "HDFC Bank Brief",
                    "ticker": "HDFCBANK.NS",
                    "summary": "Strong retail deposit franchise.",
                    "verdict": "BUY",
                    "current_price": 1796.4,
                    "target_price": 2050.0,
                    "upside_pct": 14.1,
                },
            )
            assert pdf_resp.status_code == 200
            assert pdf_resp.headers["content-type"] == "application/pdf"
            assert pdf_resp.content[:4] == b"%PDF"

