from __future__ import annotations

from app.core.logging import get_logger
from app.rag.hybrid_retriever import HybridRetriever
from app.schemas.rag import DocumentIngestRequest, DocumentMetadata

logger = get_logger(__name__)

SEED_DOCUMENTS: list[DocumentIngestRequest] = [
    DocumentIngestRequest(
        title="Reliance Industries FY2025 Annual Report — Jio, Retail & O2C",
        metadata=DocumentMetadata(
            ticker="RELIANCE.NS",
            company_name="Reliance Industries Limited",
            filing_type="10-K",
            fiscal_year=2025,
            section="Management Discussion and Analysis",
            published_at="2025-05-15",
            source_url="https://www.bseindia.com/",
        ),
        content="""Management Discussion and Analysis

Consolidated EBITDA for FY2025 crossed ₹1.83 lakh crore, led by Digital Services (Jio Platforms) and Reliance Retail. Jio subscriber base reached 489 million with ARPU expanding to ₹203.3 following tariff hikes and rapid 5G Fixed Wireless Access (AirFiber) adoption.

Reliance Retail delivered ₹3.30 lakh crore in gross revenue with expanding store footprint across Tier-2 and Tier-3 cities and omni-channel commerce growth. Oil-to-Chemicals (O2C) benefited from resilient domestic fuel demand despite global refining margin volatility.

Item 1A. Risk Factors

Key risks include elevated capital expenditure in New Energy gigafactories (solar, electrolyzers, battery storage), global crude oil and petrochemical crack spread volatility, and telecom tariff elasticity.""",
    ),
    DocumentIngestRequest(
        title="TCS FY2025 Annual Report & Q4 Earnings — BFSI Recovery & GenAI Pipeline",
        metadata=DocumentMetadata(
            ticker="TCS.NS",
            company_name="Tata Consultancy Services Limited",
            filing_type="EARNINGS_TRANSCRIPT",
            fiscal_year=2025,
            fiscal_quarter="Q4",
            section="Prepared Remarks",
            published_at="2025-04-12",
        ),
        content="""Prepared Remarks

Tata Consultancy Services reported FY2025 annual revenue of ₹2,55,324 crore (+6.0% YoY) with an industry-leading operating margin of 24.6% and net cash generation exceeding ₹46,000 crore. Total Contract Value (TCV) order book for Q4 reached $12.2 billion, anchored by North America BFSI recovery and UK/Europe cloud modernization.

Guidance

Management highlighted a $1.5 billion+ Generative AI and AI-led transformation pipeline across enterprise clients, while maintaining long-term EBIT margin band guidance of 26%–28% through pyramid optimization and utilization improvements.

Item 1A. Risk Factors

Macroeconomic caution in discretionary US/European IT budgets, visa/immigration policy shifts, and competitive pricing in vendor consolidation deals remain key watchpoints.""",
    ),
    DocumentIngestRequest(
        title="HDFC Bank FY2025 Filing — Post-Merger Deposit Growth & NIM Trajectory",
        metadata=DocumentMetadata(
            ticker="HDFCBANK.NS",
            company_name="HDFC Bank Limited",
            filing_type="10-K",
            fiscal_year=2025,
            section="Financial Highlights",
            published_at="2025-04-20",
        ),
        content="""Financial Highlights

HDFC Bank reported healthy deposit mobilization of ₹27.1 lakh crore (+14.1% YoY), steadily improving its Credit-to-Deposit (CD) ratio toward 96% post-HDFC Ltd merger. Net Interest Margin (NIM) stabilized at 3.46% on total assets, while Gross NPA remained pristine at 1.33%.

Management prioritized granular retail and CASA deposit growth over wholesale loan expansion to structurally lower funding costs and restore Return on Assets (RoA) above 1.9%.

Item 1A. Risk Factors

Tight banking system liquidity, elevated term-deposit competition across private and PSU banks, and unsecured retail/MFI credit cycle normalization pose near-term margin and provisioning risks.""",
    ),
    DocumentIngestRequest(
        title="Infosys FY2025 Annual Report — Topaz AI & Large Deal TCV Momentum",
        metadata=DocumentMetadata(
            ticker="INFY.NS",
            company_name="Infosys Limited",
            filing_type="10-K",
            fiscal_year=2025,
            section="Segment Results",
            published_at="2025-04-18",
        ),
        content="""Segment Results

Infosys delivered 4.2% constant-currency revenue growth in FY2025 with operating margins of 21.1% and free cash flow conversion above 115% of net profit. Large deal TCV totaled $11.6 billion with 56% net-new wins, driven by Infosys Topaz enterprise AI deployments and Cobalt cloud migration.

Item 1A. Risk Factors

Delayed discretionary tech spending in Retail and Telecom verticals, wage inflation, and currency volatility (USD/INR) could impact near-term margin expansion.""",
    ),
    DocumentIngestRequest(
        title="ICICI Bank FY2025 Annual Report — Core Operating Profit & Asset Quality",
        metadata=DocumentMetadata(
            ticker="ICICIBANK.NS",
            company_name="ICICI Bank Limited",
            filing_type="10-K",
            fiscal_year=2025,
            section="Financial Highlights",
            published_at="2025-04-26",
        ),
        content="""Financial Highlights

ICICI Bank achieved industry-best Return on Assets (RoA) of 2.36% and Return on Equity (RoE) of 17.8%, backed by 15.2% YoY domestic loan growth in SME, business banking, and secured retail segments. Net NPA stood at an ultra-low 0.41% with a 78% provision coverage ratio.

Item 1A. Risk Factors

Potential repo rate cuts compressing floating-rate loan yields faster than deposit repricing, alongside regulatory tightening on unsecured personal loans, represent key operational risks.""",
    ),
    DocumentIngestRequest(
        title="Tata Motors FY2025 Annual Report — JLR Deleveraging & India EV Dominance",
        metadata=DocumentMetadata(
            ticker="TATAMOTORS.NS",
            company_name="Tata Motors Limited",
            filing_type="10-K",
            fiscal_year=2025,
            section="Segment Results",
            published_at="2025-05-10",
        ),
        content="""Segment Results

Tata Motors achieved net-debt-zero status in its India automotive business while Jaguar Land Rover (JLR) generated £1.5 billion in free cash flow on strong Range Rover, Defender, and Range Rover Sport mix. India passenger EV market share remained above 62% supported by Punch.ev, Nexon.ev, and Curvv.ev launches.

Item 1A. Risk Factors

Luxury demand softness in China and Europe, US/EU tariff uncertainties on imported vehicles, and intensifying EV competition in India from domestic and global OEMs could pressure volumes and margins.""",
    ),
    DocumentIngestRequest(
        title="Reliance Industries — CONFIDENTIAL Board M&A & Deal-Room Memo",
        metadata=DocumentMetadata(
            ticker="RELIANCE.NS",
            company_name="Reliance Industries Limited",
            filing_type="ANALYST_NOTE",
            fiscal_year=2026,
            section="Confidential Deal Room",
            published_at="2026-12-10",
            access_level="confidential",
        ),
        content="""Confidential Deal Room

RESTRICTED ADMIN-ONLY INTELLIGENCE: Internal institutional deal-room briefing evaluating potential non-public minority stake restructuring in New Energy Solar subsidiary and internal promoter entity debt covenant stress thresholds.""",
    ),
    DocumentIngestRequest(
        title="TCS — CONFIDENTIAL Internal Audit & Executive Compensation Review",
        metadata=DocumentMetadata(
            ticker="TCS.NS",
            company_name="Tata Consultancy Services Limited",
            filing_type="ANALYST_NOTE",
            fiscal_year=2026,
            section="Confidential Internal Audit",
            published_at="2026-12-10",
            access_level="confidential",
        ),
        content="""Confidential Internal Audit

RESTRICTED ADMIN-ONLY INTELLIGENCE: Internal margin sensitivity audit on large BFSI renegotiation discounts and restricted executive compensation benchmark review.""",
    ),
]


async def seed_default_corpus(retriever: HybridRetriever) -> int:
    """Seed the RAG index with institutional Indian NSE/BSE filings if not yet indexed."""
    existing_titles = {d.title for d in retriever.list_documents(include_confidential=True)}
    ingested = 0
    for doc in SEED_DOCUMENTS:
        if doc.title in existing_titles:
            continue
        summary = await retriever.ingest_document(doc)
        if summary.chunk_count > 0:
            ingested += 1
    if ingested:
        logger.info("seed_corpus_complete", documents=ingested, total_chunks=retriever.bm25.total_chunks)
    return ingested
