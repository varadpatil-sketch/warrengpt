from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents.graph import build_research_graph
from app.api.routes import auth, chat, documents, health, market, observability, research
from app.core.config import get_settings
from app.core.llm import LLMClient
from app.core.logging import configure_logging, get_logger
from app.rag.hybrid_retriever import HybridRetriever
from app.rag.ingestion import seed_default_corpus
from app.tools.indian_stocks import get_indian_universe

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    import os

    settings = get_settings()
    configure_logging(settings.log_level)

    is_test = settings.app_env == "test" or bool(os.getenv("PYTEST_CURRENT_TEST"))
    use_in_memory = is_test or (bool(os.getenv("VERCEL")) and not settings.qdrant_url)
    retriever = HybridRetriever(settings=settings, in_memory=use_in_memory)
    await seed_default_corpus(retriever)
    await get_indian_universe().sync_nse_master()

    llm_client = LLMClient(settings=settings)
    research_graph = build_research_graph(retriever=retriever, llm=llm_client)

    app.state.retriever = retriever
    app.state.llm_client = llm_client
    app.state.research_graph = research_graph

    logger.info(
        "alphalens_backend_started",
        llm_provider=llm_client.provider,
        embedding_provider=retriever.embeddings.provider,
        indexed_chunks=retriever.bm25.total_chunks,
    )
    yield
    logger.info("alphalens_backend_shutdown")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="AlphaLens AI — Equity Research & Hybrid RAG API",
        version="0.1.0",
        description="Production-grade Stock Market Hybrid RAG (Qdrant + BM25 + RRF) & LangGraph Multi-Agent System",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(documents.router)
    app.include_router(market.router)
    app.include_router(research.router)
    app.include_router(chat.router)
    app.include_router(observability.router)
    return app


app = create_app()

