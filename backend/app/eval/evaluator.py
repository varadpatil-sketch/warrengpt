from __future__ import annotations

import re

from app.rag.bm25 import tokenize_financial_text
from app.schemas.rag import Citation
from app.schemas.research import EvaluationMetrics, InvestmentMemo

CITE_TAG_RE = re.compile(r"\[C(\d+)\]")


def evaluate_research_output(memo: InvestmentMemo, citations: list[Citation]) -> EvaluationMetrics:
    """
    Evaluate citation grounding and faithfulness of the synthesized InvestmentMemo
    against retrieved SEC/earnings chunks.
    """
    sections = [
        memo.executive_summary,
        memo.fundamental_analysis,
        memo.risk_assessment,
        *memo.bull_case,
        *memo.bear_case,
    ]
    full_text = " ".join(s for s in sections if s)

    # 1. Citation coverage: fraction of valid citation IDs referenced + presence of citations
    valid_ids = {c.citation_id for c in citations}
    referenced = {f"C{m}" for m in CITE_TAG_RE.findall(full_text)}
    valid_referenced = referenced & valid_ids

    if not citations:
        citation_coverage = 0.0
    else:
        citation_coverage = round(min(1.0, len(valid_referenced) / max(1, min(3, len(citations)))), 3)

    # 2. Claim faithfulness proxy: check substantive sentences for lexical overlap with retrieved excerpts
    sentences = [s.strip() for s in re.split(r"[.!?]\s+", full_text) if len(s.strip().split()) >= 6]
    corpus_tokens = set()
    for c in citations:
        corpus_tokens.update(tokenize_financial_text(c.excerpt))

    verified_claims = 0
    for sent in sentences:
        sent_tokens = set(tokenize_financial_text(sent))
        if not sent_tokens:
            continue
        overlap_ratio = len(sent_tokens & corpus_tokens) / len(sent_tokens)
        has_cite = bool(CITE_TAG_RE.search(sent))
        if overlap_ratio >= 0.25 or has_cite:
            verified_claims += 1

    total_claims = max(1, len(sentences))
    faithfulness = round(verified_claims / total_claims, 3)

    # 3. Retrieval precision proxy from mean rerank score
    if citations:
        retrieval_precision = round(sum(c.rerank_score for c in citations) / len(citations), 3)
    else:
        retrieval_precision = 0.0

    return EvaluationMetrics(
        citation_coverage=citation_coverage,
        faithfulness_score=faithfulness,
        retrieval_precision_proxy=min(1.0, retrieval_precision),
        verified_claims=verified_claims,
        total_claims=total_claims,
        notes=f"Referenced {len(valid_referenced)}/{len(citations)} retrieved filing citations.",
    )

