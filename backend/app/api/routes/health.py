from fastapi import APIRouter, Depends

from app.api.deps import get_llm_client, get_retriever
from app.core.config import get_settings
from app.core.llm import LLMClient
from app.rag.hybrid_retriever import HybridRetriever

router = APIRouter(tags=["Health"])


@router.get("/health")
async def health_check(
    retriever: HybridRetriever = Depends(get_retriever),
    llm: LLMClient = Depends(get_llm_client),
) -> dict:
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.app_name,
        "environment": settings.app_env,
        "llm_provider": llm.provider,
        "llm_model": llm._model_string() if llm.provider != "mock" else "alphalens-deterministic-synthesizer",
        "embedding_provider": retriever.embeddings.provider,
        "indexed_chunks": retriever.bm25.total_chunks,
        "indexed_documents": len(retriever.list_documents()),
    }

