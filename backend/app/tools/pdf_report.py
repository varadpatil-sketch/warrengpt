from __future__ import annotations

from fpdf import FPDF

from app.schemas.rag import Citation
from app.schemas.research import InvestmentMemo


def _ascii_safe(text: str) -> str:
    """Replace non-Latin-1 symbols (like ₹ or em-dash) so built-in Helvetica PDF font renders cleanly."""
    return (
        text.replace("₹", "INR ")
        .replace("—", "-")
        .replace("–", "-")
        .replace("’", "'")
        .replace("‘", "'")
        .replace("“", '"')
        .replace("”", '"')
        .encode("latin-1", "replace")
        .decode("latin-1")
    )


def generate_investment_memo_pdf(
    memo: InvestmentMemo,
    valuation: dict | None = None,
    verification: dict | None = None,
    citations: list[Citation] | None = None,
) -> bytes:
    """Render an institutional equity research Investment Memo as a clean PDF document."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    # Header Banner
    pdf.set_fill_color(13, 19, 32)
    pdf.rect(0, 0, 210, 32, style="F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font("Helvetica", "B", 16)
    pdf.set_xy(12, 8)
    pdf.cell(0, 8, _ascii_safe(f"AlphaLens AI | {memo.company_name} ({memo.ticker})"))
    pdf.set_font("Helvetica", "", 10)
    pdf.set_xy(12, 18)
    pdf.cell(0, 6, _ascii_safe(f"Rating: {memo.rating}   |   Conviction: {memo.conviction}"))

    pdf.set_y(38)
    pdf.set_text_color(20, 20, 20)

    def _section(title: str, body: str) -> None:
        pdf.set_font("Helvetica", "B", 11)
        pdf.set_text_color(15, 118, 110)
        pdf.cell(0, 7, _ascii_safe(title), new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 9.5)
        pdf.set_text_color(40, 40, 40)
        pdf.multi_cell(0, 5, _ascii_safe(body))
        pdf.ln(3)

    _section("Executive Summary", memo.executive_summary)

    if valuation:
        val_line = (
            f"Model: {valuation.get('model')} | Intrinsic Value: INR {valuation.get('intrinsic_value_per_share')} "
            f"vs Current: INR {valuation.get('current_price')} ({valuation.get('implied_upside_pct')}% upside) | "
            f"Verdict: {valuation.get('valuation_verdict')} | P/E: {valuation.get('pe_ratio')}x | EV/EBITDA: {valuation.get('ev_to_ebitda')}x"
        )
        _section("Valuation Summary", val_line)

    _section("Bull Case Pillars", "\n".join(f"+ {b}" for b in memo.bull_case))
    _section("Bear Case & Risks", "\n".join(f"- {b}" for b in memo.bear_case))
    _section("Fundamental & Financial Analysis", memo.fundamental_analysis)
    _section("Technical & Market Regime", memo.technical_analysis)
    _section("Risk & Debt Assessment", memo.risk_assessment)

    if verification:
        ver_line = (
            f"Verification Status: {verification.get('status')} | "
            f"Numerical Checks Passed: {verification.get('numerical_checks_passed')} | "
            f"Contradictions Detected: {len(verification.get('contradictions', []))} | "
            f"Source Freshness: {verification.get('freshness_summary')}"
        )
        _section("Verification & Audit Agent", ver_line)

    if citations:
        cite_lines = "\n".join(
            f"[{c.citation_id}] {c.title} ({c.filing_type} FY{c.fiscal_year}, {c.section})"
            for c in citations[:6]
        )
        _section("Grounded Filing Citations", cite_lines)

    return bytes(pdf.output())

