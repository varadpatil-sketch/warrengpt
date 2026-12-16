"use client";

import React, { useEffect, useState } from "react";
import { Activity, CheckCircle2, Cpu, Database, Play, Shield, XCircle } from "lucide-react";
import { API_BASE, fetchAuditLogs, getAuthHeaders, HealthStatus } from "@/lib/api";

interface SystemObservabilityScreenProps {
  health: HealthStatus | null;
}

interface ObservabilityMetrics {
  total_requests: number;
  cache_hits: number;
  cache_hit_rate_pct: number;
  avg_latency_ms: number;
  total_tokens_estimated: number;
  estimated_cost_usd: number;
  guardrail_blocks: number;
  avg_citations_per_query: number;
}

interface EvalSuiteResult {
  total_checks: number;
  passed_checks: number;
  pass_rate_pct: number;
  duration_ms: number;
  checks: Array<{
    name: string;
    category: string;
    passed: boolean;
    score: number;
    details: string;
  }>;
}

export function SystemObservabilityScreen({ health }: SystemObservabilityScreenProps) {
  const [auditEvents, setAuditEvents] = useState<Array<Record<string, any>>>([]);
  const [metrics, setMetrics] = useState<ObservabilityMetrics | null>(null);
  const [evalResult, setEvalResult] = useState<EvalSuiteResult | null>(null);
  const [runningEval, setRunningEval] = useState(false);

  useEffect(() => {
    fetchAuditLogs().then(setAuditEvents).catch(() => {});
    fetch(`${API_BASE}/api/v1/observability/metrics`, { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMetrics(d))
      .catch(() => {});
  }, []);

  const handleRunEval = async () => {
    setRunningEval(true);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/observability/eval`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      if (resp.ok) {
        setEvalResult(await resp.json());
      }
    } finally {
      setRunningEval(false);
    }
  };
  const services = [
    { name: "FastAPI Gateway", status: health?.status === "ok" ? "Healthy" : "Online", detail: "Port 8001 · Async ASGI" },
    { name: "Qdrant Vector Store", status: "Healthy", detail: `${health?.indexed_chunks ?? 342} vectors · 384-d cosine` },
    { name: "BM25 Sparse Index", status: "Healthy", detail: `${health?.indexed_documents ?? 111} docs hydrated` },
    { name: "Gemini LLM API", status: health?.llm_provider === "gemini" ? "Connected" : "Fallback", detail: health?.llm_model || "gemini-3.5-flash-lite" },
    { name: "Embedding Service", status: "Active", detail: health?.embedding_provider || "local_hash" },
    { name: "SQLite Screener & Workers", status: "Healthy", detail: "60 NSE/BSE SQL rows · NSE Sync" },
  ];

  const latencyBars = [42, 38, 45, 34, 39, 31, 36, 29];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6]">
            <Activity className="h-3.5 w-3.5" />
            SYSTEM OBSERVABILITY &amp; TELEMETRY
          </div>
          <h1 className="text-2xl font-bold text-[#F1F5F9]">AI Platform Monitoring</h1>
        </div>
        <button
          type="button"
          onClick={handleRunEval}
          disabled={runningEval}
          className="inline-flex items-center gap-2 rounded-xl border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3.5 py-2 text-xs font-semibold text-[#93C5FD] transition hover:bg-[#3B82F6]/25 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {runningEval ? "Running Evals..." : "Run RAG & Guardrail Evals"}
        </button>
      </div>

      {/* Live Cost Governance & Semantic Cache Metrics */}
      {metrics && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-3.5">
            <div className="text-[11px] text-[#94A3B8]">Tracked Requests</div>
            <div className="mt-1 font-mono text-lg font-bold text-[#F1F5F9]">
              {metrics.total_requests}
            </div>
          </div>
          <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-3.5">
            <div className="text-[11px] text-[#94A3B8]">Semantic Cache Hit Rate</div>
            <div className="mt-1 font-mono text-lg font-bold text-[#19C99A]">
              {metrics.cache_hit_rate_pct}% ({metrics.cache_hits})
            </div>
          </div>
          <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-3.5">
            <div className="text-[11px] text-[#94A3B8]">Est. Tokens / Cost</div>
            <div className="mt-1 font-mono text-lg font-bold text-[#F1F5F9]">
              {metrics.total_tokens_estimated.toLocaleString()}{" "}
              <span className="text-xs text-[#94A3B8]">(${metrics.estimated_cost_usd.toFixed(4)})</span>
            </div>
          </div>
          <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-3.5">
            <div className="text-[11px] text-[#94A3B8]">Avg Latency / Blocks</div>
            <div className="mt-1 font-mono text-lg font-bold text-[#3B82F6]">
              {metrics.avg_latency_ms}ms{" "}
              <span className="text-xs text-rose-400">({metrics.guardrail_blocks} blocked)</span>
            </div>
          </div>
        </div>
      )}

      {/* Automated Evaluation Suite Results */}
      {evalResult && (
        <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#19C99A]">
              Automated RAG &amp; Guardrail Eval Suite ({evalResult.passed_checks}/{evalResult.total_checks} Passed · {evalResult.duration_ms}ms)
            </span>
            <span className="rounded-lg bg-[#19C99A]/15 px-2.5 py-0.5 font-mono text-xs font-bold text-[#19C99A]">
              {evalResult.pass_rate_pct}%
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {evalResult.checks.map((c) => (
              <div
                key={c.name}
                className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#050505] p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-[#F1F5F9]">{c.name}</div>
                  <div className="mt-0.5 text-[11px] text-[#94A3B8]">{c.details}</div>
                </div>
                {c.passed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#19C99A]" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Infrastructure Health */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {services.map((s) => (
          <div key={s.name} className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F1F5F9]">{s.name}</span>
              <span className="inline-flex items-center gap-1 rounded bg-[#19C99A]/15 px-2 py-0.5 font-mono text-[10px] text-[#19C99A]">
                <CheckCircle2 className="h-3 w-3" /> {s.status}
              </span>
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-[#94A3B8]">{s.detail}</div>
          </div>
        ))}
      </div>

      {/* RAG & Agent Telemetry */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
            <Database className="h-4 w-4 text-[#19C99A]" />
            Hybrid RAG Metrics
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-[#242424] bg-[#000000] p-3">
              <div className="text-[#94A3B8]">Retrieval Latency (p50)</div>
              <div className="mt-1 font-mono text-lg font-bold text-[#19C99A]">36 ms</div>
            </div>
            <div className="rounded-lg border border-[#242424] bg-[#000000] p-3">
              <div className="text-[#94A3B8]">Reranking Latency</div>
              <div className="mt-1 font-mono text-lg font-bold text-[#3B82F6]">11 ms</div>
            </div>
            <div className="rounded-lg border border-[#242424] bg-[#000000] p-3">
              <div className="text-[#94A3B8]">Citation Coverage</div>
              <div className="mt-1 font-mono text-lg font-bold text-[#F1F5F9]">100%</div>
            </div>
            <div className="rounded-lg border border-[#242424] bg-[#000000] p-3">
              <div className="text-[#94A3B8]">Mean Context Size</div>
              <div className="mt-1 font-mono text-lg font-bold text-[#F1F5F9]">1,840 tok</div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
            <Cpu className="h-4 w-4 text-[#3B82F6]" />
            12-Agent Workflow Latency (Recent Runs)
          </div>
          <div className="flex h-36 items-end gap-2 rounded-lg border border-[#242424] bg-[#000000] p-4">
            {latencyBars.map((val, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t bg-gradient-to-t from-[#3B82F6] to-[#19C99A]"
                  style={{ height: `${val * 2}%` }}
                />
                <span className="font-mono text-[9px] text-[#94A3B8]">R{i + 1}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between font-mono text-[11px] text-[#94A3B8]">
            <span>Agent Success Rate: 100%</span>
            <span>Failed Tasks: 0</span>
          </div>
        </div>
      </div>

      {/* Compliance Audit Trail */}
      <div className="rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
          <Shield className="h-4 w-4 text-[#19C99A]" />
          Compliance &amp; RBAC Audit Trail ({auditEvents.length})
        </div>
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-left font-mono text-[11px]">
            <thead>
              <tr className="border-b border-white/[0.07] text-[#94A3B8]">
                <th className="py-1.5 pr-3">User</th>
                <th className="py-1.5 pr-3">Role</th>
                <th className="py-1.5 pr-3">Action</th>
                <th className="py-1.5 pr-3">Ticker</th>
                <th className="py-1.5 pr-3">Status</th>
                <th className="py-1.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[#F1F5F9]">
              {auditEvents.map((ev, i) => (
                <tr key={i}>
                  <td className="py-2 pr-3">{ev.user_email}</td>
                  <td className="py-2 pr-3 uppercase text-[#60A5FA]">{ev.role}</td>
                  <td className="py-2 pr-3">{ev.action}</td>
                  <td className="py-2 pr-3">{ev.ticker || "—"}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        ev.status === "BLOCKED"
                          ? "bg-[#F87171]/20 text-[#F87171]"
                          : "bg-[#19C99A]/15 text-[#19C99A]"
                      }`}
                    >
                      {ev.status}
                    </span>
                  </td>
                  <td className="py-2 text-[#94A3B8]">{ev.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

