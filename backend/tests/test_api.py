from fastapi.testclient import TestClient

from app.main import app


def test_api_health_documents_universe_and_research():
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        body = health.json()
        assert body["status"] == "ok"
        assert body["indexed_chunks"] > 0

        docs = client.get("/api/v1/documents")
        assert docs.status_code == 200
        assert len(docs.json()) >= 6

        universe = client.get("/api/v1/market/universe/search?q=TATA&exchange=NSE&limit=10")
        assert universe.status_code == 200
        u_data = universe.json()
        assert u_data["total_universe"] >= 50
        assert any(item["symbol"] == "TCS" or "TATA" in item["symbol"] for item in u_data["results"])

        login = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@equityiq.ai", "password": "admin123"},
        )
        assert login.status_code == 200
        admin_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        search = client.post(
            "/api/v1/documents/search",
            headers=admin_headers,
            json={"query": "BFSI GenAI order book EBIT margin", "ticker": "TCS.NS", "top_k": 3},
        )
        assert search.status_code == 200
        assert len(search.json()["results"]) >= 1

        market = client.get("/api/v1/market/HDFCBANK.NS?live=false")
        assert market.status_code == 200
        assert market.json()["ticker"] == "HDFCBANK.NS"
        assert market.json()["currency"] == "INR"

        research = client.post(
            "/api/v1/research",
            headers=admin_headers,
            json={
                "ticker": "RELIANCE.NS",
                "query": "Perform a complete institutional analysis of Reliance Industries",
                "include_live_market": False,
                "top_k_rag": 4,
            },
        )
        assert research.status_code == 200
        res_data = research.json()
        assert res_data["ticker"] == "RELIANCE.NS"
        assert len(res_data["trace"]) >= 12
        assert res_data["trace"][0]["agent"] == "Supervisor Agent"
        assert len(res_data["citations"]) >= 1
        assert res_data["evaluation"]["faithfulness_score"] > 0
        assert res_data["valuation"]["intrinsic_value_per_share"] > 0
        assert res_data["screening_results"]["match_count"] >= 1
        assert res_data["pdf_url"]

        pdf_resp = client.get(res_data["pdf_url"])
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"] == "application/pdf"
        assert len(pdf_resp.content) > 1000

        screener = client.get("/api/v1/market/screener?sector=IT&limit=5")
        assert screener.status_code == 200
        assert screener.json()["match_count"] >= 1

        chat = client.post(
            "/api/v1/chat",
            headers=admin_headers,
            json={
                "ticker": "INFY.NS",
                "messages": [{"role": "user", "content": "What is Infosys Topaz AI large deal TCV?"}],
                "include_live_market": False,
            },
        )
        assert chat.status_code == 200
        assert chat.json()["ticker"] == "INFY.NS"
        assert len(chat.json()["citations"]) >= 1
