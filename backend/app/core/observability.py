from __future__ import annotations

import hashlib
import time
from collections import deque
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from threading import Lock
from typing import Any


@dataclass
class TelemetryEvent:
    request_id: str
    endpoint: str
    ticker: str
    role: str
    provider: str
    model: str
    latency_ms: int
    tokens_estimated: int
    estimated_cost_usd: float
    cache_hit: bool
    citation_count: int
    guardrail_blocked: bool
    timestamp: str


class SemanticQueryCache:
    """In-memory TTL cache for identical ticker + query + role requests."""

    def __init__(self, ttl_seconds: int = 300, max_entries: int = 200) -> None:
        self._ttl = ttl_seconds
        self._max = max_entries
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = Lock()

    @staticmethod
    def make_key(query: str, ticker: str, role: str) -> str:
        norm = " ".join(query.lower().strip().split())
        raw = f"{role}|{ticker.upper()}|{norm}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                return None
            expires_at, value = entry
            if now > expires_at:
                del self._store[key]
                return None
            return value

    def set(self, key: str, value: Any) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._store) >= self._max:
                oldest_key = min(self._store, key=lambda k: self._store[k][0])
                del self._store[oldest_key]
            self._store[key] = (now + self._ttl, value)


class ObservabilityTracker:
    """Tracks AI latency, token estimates, cost governance, and cache efficiency."""

    # Approximate blended Gemini Flash Lite cost per 1M tokens ($0.15)
    COST_PER_TOKEN_USD = 0.00000015

    def __init__(self, max_events: int = 250) -> None:
        self._events: deque[TelemetryEvent] = deque(maxlen=max_events)
        self._lock = Lock()

    def record(
        self,
        *,
        request_id: str,
        endpoint: str,
        ticker: str,
        role: str,
        provider: str,
        model: str,
        latency_ms: int,
        prompt_chars: int,
        output_chars: int,
        cache_hit: bool = False,
        citation_count: int = 0,
        guardrail_blocked: bool = False,
    ) -> TelemetryEvent:
        tokens = 0 if cache_hit else max(1, (prompt_chars + output_chars) // 4)
        cost = round(tokens * self.COST_PER_TOKEN_USD, 6)
        event = TelemetryEvent(
            request_id=request_id,
            endpoint=endpoint,
            ticker=ticker,
            role=role,
            provider=provider,
            model=model,
            latency_ms=latency_ms,
            tokens_estimated=tokens,
            estimated_cost_usd=cost,
            cache_hit=cache_hit,
            citation_count=citation_count,
            guardrail_blocked=guardrail_blocked,
            timestamp=datetime.now(UTC).isoformat(),
        )
        with self._lock:
            self._events.appendleft(event)
        return event

    def summary(self) -> dict[str, Any]:
        with self._lock:
            events = list(self._events)
        total = len(events)
        cache_hits = sum(1 for e in events if e.cache_hit)
        blocked = sum(1 for e in events if e.guardrail_blocked)
        total_tokens = sum(e.tokens_estimated for e in events)
        total_cost = round(sum(e.estimated_cost_usd for e in events), 6)
        avg_latency = round(sum(e.latency_ms for e in events) / total) if total else 0
        avg_citations = (
            round(sum(e.citation_count for e in events) / total, 2) if total else 0.0
        )
        return {
            "total_requests": total,
            "cache_hits": cache_hits,
            "cache_hit_rate_pct": round((cache_hits / total) * 100, 1) if total else 0.0,
            "avg_latency_ms": avg_latency,
            "total_tokens_estimated": total_tokens,
            "estimated_cost_usd": total_cost,
            "guardrail_blocks": blocked,
            "avg_citations_per_query": avg_citations,
            "recent_events": [asdict(e) for e in events[:25]],
        }


_cache_singleton = SemanticQueryCache()
_tracker_singleton = ObservabilityTracker()


def get_semantic_cache() -> SemanticQueryCache:
    return _cache_singleton


def get_observability_tracker() -> ObservabilityTracker:
    return _tracker_singleton

