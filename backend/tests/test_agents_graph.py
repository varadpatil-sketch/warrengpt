import pytest

from app.agents.graph import build_research_graph
from app.core.config import Settings
from app.core.llm import LLMClient
from app.eval.evaluator import evaluate_research_output
from app.rag.hybrid_retriever import HybridRetriever
from app.rag.ingestion import seed_default_corpus


@pytest.mark.asyncio
async def test_langgraph_multi_agent_pipeline():
    settings = Settings(llm_provider="mock", embedding_provider="local_hash")
    retriever = HybridRetriever(settings=settings, in_memory=True)
    await seed_default_corpus(retriever)

    llm = LLMClient(settings=settings)
    graph = build_research_graph(retriever=retriever, llm=llm)

    final_state = await graph.ainvoke(
        {
            "ticker": "RELIANCE.NS",
            "query": "Analyze Jio ARPU, Reliance Retail growth, and New Energy CapEx risks.",
            "top_k_rag": 5,
            "include_live_market": False,
            "trace": [],
        }
    )

    assert "memo" in final_state
    memo = final_state["memo"]
    assert memo.ticker == "RELIANCE.NS"
    assert memo.rating in {"STRONG BUY", "BUY", "HOLD", "UNDERPERFORM", "SELL"}
    assert len(memo.bull_case) >= 2
    assert len(memo.bear_case) >= 2
    assert len(final_state["trace"]) >= 4
    assert final_state["trace"][0].agent == "Supervisor Agent"
    assert len(final_state["selected_agents"]) >= 2
    assert final_state["verification_report"]["status"] in {"PASSED", "FLAGGED"}

    citations = final_state["citations"]
    assert len(citations) >= 1

    eval_metrics = evaluate_research_output(memo=memo, citations=citations)
    assert eval_metrics.citation_coverage > 0.0
    assert eval_metrics.faithfulness_score > 0.0
