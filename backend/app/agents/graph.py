from __future__ import annotations

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from app.agents.nodes import ResearchNodes
from app.agents.state import ResearchState
from app.core.llm import LLMClient
from app.rag.hybrid_retriever import HybridRetriever

WAVE1_SPECIALISTS = {
    "stock_research",
    "financial_analyst",
    "market_intelligence",
    "news_intelligence",
    "technical_analyst",
    "earnings_analyst",
    "screening_agent",
    "risk_analyst",
    "portfolio_analyst",
}


def _route_from_supervisor(state: ResearchState) -> list[Send]:
    """Supervisor dynamically dispatches ONLY the selected specialist agents in parallel."""
    selected = state.get("selected_agents", [])
    targets = [a for a in selected if a in WAVE1_SPECIALISTS]
    if not targets:
        targets = ["stock_research"]
    return [Send(agent_name, state) for agent_name in targets]


def build_research_graph(retriever: HybridRetriever, llm: LLMClient | None = None):
    """
    Build and compile the dynamic Supervisor-routed LangGraph StateGraph:
    START -> supervisor -> (conditional Send to selected specialist agents)
          -> valuation (if selected) -> report_generator -> verification_agent -> END
    """
    llm_client = llm or LLMClient()
    nodes = ResearchNodes(retriever=retriever, llm=llm_client)

    graph = StateGraph(ResearchState)
    graph.add_node("supervisor", nodes.supervisor_node)
    graph.add_node("stock_research", nodes.stock_research_node)
    graph.add_node("financial_analyst", nodes.financial_analyst_node)
    graph.add_node("market_intelligence", nodes.market_intelligence_node)
    graph.add_node("news_intelligence", nodes.news_intelligence_node)
    graph.add_node("technical_analyst", nodes.technical_analyst_node)
    graph.add_node("earnings_analyst", nodes.earnings_analyst_node)
    graph.add_node("screening_agent", nodes.screening_agent_node)
    graph.add_node("risk_analyst", nodes.risk_analyst_node)
    graph.add_node("portfolio_analyst", nodes.portfolio_analyst_node)
    graph.add_node("valuation", nodes.valuation_agent_node)
    graph.add_node("report_generator", nodes.report_generator_node)
    graph.add_node("verification_agent", nodes.verification_agent_node)

    graph.add_edge(START, "supervisor")

    # Dynamic Supervisor fan-out
    graph.add_conditional_edges(
        "supervisor",
        _route_from_supervisor,
        list(WAVE1_SPECIALISTS),
    )

    # Fan-in from any executed specialist to valuation -> report -> verification
    for specialist in WAVE1_SPECIALISTS:
        graph.add_edge(specialist, "valuation")

    graph.add_edge("valuation", "report_generator")
    graph.add_edge("report_generator", "verification_agent")
    graph.add_edge("verification_agent", END)

    return graph.compile()
