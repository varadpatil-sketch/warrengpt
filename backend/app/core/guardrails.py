from __future__ import annotations

import re
from dataclasses import dataclass

from app.core.auth import Role

# Sensitive / MNPI / restricted corporate topics blocked for 'analyst' role
RESTRICTED_ANALYST_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (
        re.compile(r"\b(mnpi|insider|non[- ]public|unpublished\s+board|board\s+deliberation)\b", re.I),
        "Material non-public information (MNPI) and board deliberations are restricted to Admin.",
    ),
    (
        re.compile(r"\b(confidential|internal\s+audit|whistleblower|secret\s+memo|restricted\s+filing)\b", re.I),
        "Confidential internal audit and restricted memos require Admin clearance.",
    ),
    (
        re.compile(r"\b(executive\s+compensation|ceo\s+salary\s+package|promoter\s+pledge\s+private|off[- ]book)\b", re.I),
        "Restricted executive compensation and private promoter disclosures require Admin clearance.",
    ),
    (
        re.compile(r"\b(undisclosed\s+m&a|acquisition\s+target|merger\s+talks|deal\s+room)\b", re.I),
        "Unannounced M&A and deal-room intelligence is restricted to Admin.",
    ),
]


@dataclass
class GuardrailDecision:
    allowed: bool
    reason: str = ""


def check_query_guardrail(query: str, role: Role) -> GuardrailDecision:
    """Block analyst queries probing for confidential, MNPI, or admin-only company intelligence."""
    if role == "admin":
        return GuardrailDecision(allowed=True)

    for pattern, reason in RESTRICTED_ANALYST_PATTERNS:
        if pattern.search(query):
            return GuardrailDecision(allowed=False, reason=reason)

    return GuardrailDecision(allowed=True)


def sanitize_output_for_analyst(text: str, role: Role) -> str:
    """Strip inline citation markers and redact any accidental confidential tags for analyst view."""
    if role == "admin":
        return text
    cleaned = re.sub(r"\s*\[C\d+\]", "", text)
    cleaned = re.sub(r"(?i)\[?CONFIDENTIAL[^\]]*\]?", "[REDACTED]", cleaned)
    return cleaned.strip()

