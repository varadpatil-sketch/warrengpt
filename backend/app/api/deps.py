from fastapi import Request

from app.core.llm import LLMClient
from app.rag.hybrid_retriever import HybridRetriever


def get_retriever(request: Request) -> HybridRetriever:
    return request.app.state.retriever


def get_llm_client(request: Request) -> LLMClient:
    return request.app.state.llm_client


def get_research_graph(request: Request):
    return request.app.state.research_graph

