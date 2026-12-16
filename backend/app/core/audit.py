from __future__ import annotations

from collections import deque
from datetime import UTC, datetime
from typing import Any


class ComplianceAuditLog:
    """In-memory bounded compliance audit log tracking RBAC decisions, queries, and document access."""

    def __init__(self, maxlen: int = 500) -> None:
        self._events: deque[dict[str, Any]] = deque(maxlen=maxlen)

    def record(
        self,
        user_email: str,
        role: str,
        action: str,
        status: str,
        ticker: str = "",
        details: str = "",
    ) -> dict[str, Any]:
        entry = {
            "timestamp": datetime.now(UTC).isoformat(),
            "user_email": user_email,
            "role": role,
            "action": action,
            "status": status,
            "ticker": ticker,
            "details": details,
        }
        self._events.appendleft(entry)
        return entry

    def list_events(self, limit: int = 100) -> list[dict[str, Any]]:
        return list(self._events)[:limit]


_audit_log = ComplianceAuditLog()


def get_audit_log() -> ComplianceAuditLog:
    return _audit_log

