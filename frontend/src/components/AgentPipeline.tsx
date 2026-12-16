"use client";

import React from "react";
import { CheckCircle2, Loader2, Cpu } from "lucide-react";
import { AgentTraceEvent } from "@/lib/api";

interface AgentPipelineProps {
  trace: AgentTraceEvent[];
  isRunning: boolean;
}

const EXPECTED_AGENTS: Array<{ name: string; tools: string }> = [
  { name: "Stock Research", tools: "Company profile, Hybrid RAG" },
  { name: "Financial Analyst", tools: "Statements, ratio calculator" },
  { name: "Market Intelligence", tools: "NIFTY/SENSEX, sector regime" },
  { name: "News Intelligence", tools: "News search, event extractor" },
  { name: "Technical Analyst", tools: "OHLCV, RSI, MACD, SMAs" },
  { name: "Earnings Analyst", tools: "Results, concall retrieval" },
  { name: "Screening Agent", tools: "SQLite SQL peer screener" },
  { name: "Valuation", tools: "5Y DCF, P/E, EV/EBITDA" },
  { name: "Risk Analyst", tools: "Debt, FCF, Item 1A risks" },
  { name: "Portfolio Analyst", tools: "Holdings, HHI, beta sizing" },
  { name: "Report Generator", tools: "Memo, PDF, charts, citations" },
  { name: "Verification Agent", tools: "Numerical & freshness audit" },
];

export function AgentPipeline({ trace, isRunning }: AgentPipelineProps) {
  return (
    <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-200">
          <Cpu className="h-4 w-4 text-cyan-400" />
          12-Agent LangGraph Execution
        </div>
        {isRunning ? (
          <span className="flex items-center gap-1.5 rounded-full bg-cyan-500/10 px-2.5 py-0.5 text-xs font-medium text-cyan-400">
            <Loader2 className="h-3 w-3 animate-spin" />
            {trace.length}/12
          </span>
        ) : trace.length > 0 ? (
          <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-400">
            {trace.length}/12 done
          </span>
        ) : null}
      </div>

      <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
        {EXPECTED_AGENTS.map(({ name, tools }, idx) => {
          const event = trace.find((t) => t.agent === name);
          const done = Boolean(event && event.status === "completed");
          const active = isRunning && !done && idx <= trace.length + 5;

          return (
            <div
              key={name}
              className={`rounded-lg border px-3 py-2 transition-colors ${
                done
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : active
                  ? "border-cyan-500/30 bg-cyan-500/5"
                  : "border-gray-800/80 bg-[#000000]/60"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : active ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-gray-700" />
                  )}
                  <span className="text-xs font-semibold text-gray-200">{name}</span>
                </div>
                <span className="font-mono text-[10px] text-gray-500">
                  {done ? `${event?.duration_ms} ms` : tools}
                </span>
              </div>
              {done && event && (
                <p className="mt-1 pl-5 text-[11px] leading-snug text-gray-400">{event.summary}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
