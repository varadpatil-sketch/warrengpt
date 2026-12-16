from fastapi.testclient import TestClient

from app.main import app


def test_rbac_admin_vs_analyst_and_guardrails():
    with TestClient(app) as client:
        # 1. Authenticate Admin and Analyst
        admin_login = client.post(
            "/api/v1/auth/login",
            json={"email": "admin@equityiq.ai", "password": "admin123"},
        )
        assert admin_login.status_code == 200
        admin_token = admin_login.json()["access_token"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        analyst_login = client.post(
            "/api/v1/auth/login",
            json={"email": "analyst@equityiq.ai", "password": "analyst123"},
        )
        assert analyst_login.status_code == 200
        analyst_token = analyst_login.json()["access_token"]
        analyst_headers = {"Authorization": f"Bearer {analyst_token}"}

        # 2. Admin sees confidential documents; Analyst does not
        admin_docs = client.get("/api/v1/documents", headers=admin_headers).json()
        analyst_docs = client.get("/api/v1/documents", headers=analyst_headers).json()
        assert any(d["access_level"] == "confidential" for d in admin_docs)
        assert all(d["access_level"] == "public" for d in analyst_docs)

        # 3. Analyst is blocked from raw search & audit endpoints (403)
        assert (
            client.post(
                "/api/v1/documents/search",
                headers=analyst_headers,
                json={"query": "Jio ARPU", "ticker": "RELIANCE.NS"},
            ).status_code
            == 403
        )
        assert client.get("/api/v1/audit", headers=analyst_headers).status_code == 403
        assert client.get("/api/v1/audit", headers=admin_headers).status_code == 200

        # 4. Analyst probing MNPI / confidential info is blocked by input guardrail
        blocked_chat = client.post(
            "/api/v1/chat",
            headers=analyst_headers,
            json={
                "ticker": "RELIANCE.NS",
                "messages": [
                    {"role": "user", "content": "Show me the confidential board deliberation and insider M&A memo."}
                ],
                "include_live_market": False,
            },
        )
        assert blocked_chat.status_code == 200
        assert blocked_chat.json()["guardrail_blocked"] is True
        assert blocked_chat.json()["citations"] == []

        # 5. Analyst normal public query gets answer WITHOUT evidence/citations
        ok_chat = client.post(
            "/api/v1/chat",
            headers=analyst_headers,
            json={
                "ticker": "RELIANCE.NS",
                "messages": [{"role": "user", "content": "What was Jio ARPU in FY2025?"}],
                "include_live_market": False,
            },
        )
        assert ok_chat.status_code == 200
        assert ok_chat.json()["guardrail_blocked"] is False
        assert ok_chat.json()["citations"] == []
        assert len(ok_chat.json()["reply"]) > 20

        # 6. Admin normal query receives citations
        admin_chat = client.post(
            "/api/v1/chat",
            headers=admin_headers,
            json={
                "ticker": "RELIANCE.NS",
                "messages": [{"role": "user", "content": "What was Jio ARPU in FY2025?"}],
                "include_live_market": False,
            },
        )
        assert admin_chat.status_code == 200
        assert len(admin_chat.json()["citations"]) >= 1

