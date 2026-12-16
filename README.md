# AlphaLens AI — Institutional Stock Market Hybrid RAG & Multi-Agent Research Platform

**AlphaLens AI** is a production-ready, full-stack equity research terminal combining **Hybrid RAG** (Qdrant dense vector search + BM25 sparse lexical search + Reciprocal Rank Fusion + cross-signal financial reranking) with a **5-agent LangGraph** orchestration pipeline, live market technicals (`yfinance`), and automated **citation faithfulness evaluation**.

---

## Architecture

```
Next.js 15 Dashboard (SSE Streaming Terminal, SVG Price/SMA Chart, Citation Inspector)
        │
        ▼
FastAPI Backend (CORS, Structlog JSON logging, SSE /stream, OpenAPI)
        │
        ├──► LangGraph Multi-Agent StateGraph
        │       1. Supervisor & Query Planner (sub-query decomposition)
        │       2. Fundamental & SEC RAG Analyst (Hybrid RAG + [C#] citations)
        │       3. Quant & Technical Strategist (yfinance + RSI-14, MACD, SMA-20/50, Vol)
        │       4. Risk & Bear-Case Analyst (Item 1A disclosures + volatility)
        │       5. CIO Synthesizer (Structured Investment Memo + Rating/Conviction)
        │
        ├──► Hybrid RAG Engine
        │       • Financial Section-Aware Chunker (10-K, 10-Q, 8-K, Earnings Transcripts)
        │       • Qdrant Vector Store (local disk, :memory:, or Qdrant server)
        │       • BM25Okapi Sparse Retriever (financial tokenizer)
        │       • Reciprocal Rank Fusion (RRF) + Cross-Signal Reranker
        │
        └──► Evaluation & Observability
                • Citation Coverage, Claim Faithfulness Proxy, Mean Rerank Precision
```

---

## Quickstart (Local Development)

### 1. Configure Environment
```bash
cp .env.example .env
# Optional: add OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY.
# Without API keys, AlphaLens runs in deterministic offline synthesis mode out of the box.
```

### 2. Run Backend (FastAPI + LangGraph + Qdrant)
```bash
cd backend
uv venv .venv
uv pip install --python .venv/Scripts/python.exe -e ".[dev]"
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

### 3. Run Frontend (Next.js 15)
```bash
cd frontend
npm install
npm run dev
```
Dashboard: `http://localhost:3000`

---

## Docker Compose (Production Stack)
```bash
docker compose up --build
```
Starts **Qdrant** (`:6333`), **FastAPI Backend** (`:8000`), and **Next.js Frontend** (`:3000`).

---

## Running Tests
```bash
cd backend
.venv\Scripts\python.exe -m pytest -v
```

