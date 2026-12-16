"use client";

import React, { useEffect, useState } from "react";
import { Bot, Play, Loader2, Cpu } from "lucide-react";
import { AgentTraceEvent, ResearchResponse } from "@/lib/api";
import { InvestmentMemo } from "@/components/InvestmentMemo";

interface AgenticWorkspaceScreenProps {
  ticker: string;
  initialPrompt?: string;
  trace: AgentTraceEvent[];
  research: ResearchResponse | null;
  isRunning: boolean;
  onRunWorkflow: (prompt: string) => void;
}

export function AgenticWorkspaceScreen({
  ticker,
  initialPrompt,
  trace,
  research,
  isRunning,
  onRunWorkflow,
}: AgenticWorkspaceScreenProps) {
  const [prompt, setPrompt] = useState(
    initialPrompt ||
      "Perform a complete financial analysis of Reliance Industries using its annual reports, quarterly results, historical financial metrics and industry context. Identify major risks and generate an evidence-backed research report."
  );

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  const supervisorTrace = trace.find((t) => t.agent === "Supervisor Agent");

  return (
    <div className="space-y-5">
      {/* Header & Workflow Launcher */}
      <div className="rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6]">
              <Bot className="h-3.5 w-3.5" />
              AGENTIC AI WORKSPACE · RESEARCH ORCHESTRATOR
            </div>
            <h1 className="mt-0.5 text-xl font-bold text-[#F1F5F9]">
              Multi-Agent Financial Research Orchestration ({ticker})
            </h1>
          </div>
          {research && (
            <span className="rounded-lg border border-[#19C99A]/30 bg-[#19C99A]/10 px-2.5 py-1 font-mono text-xs text-[#19C99A]">
              {research.total_duration_ms} ms
            </span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (prompt.trim()) onRunWorkflow(prompt.trim());
          }}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            className="flex-1 resize-none rounded-lg border border-white/[0.08] bg-[#0A0A0A] p-3 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isRunning}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#3B82F6] px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            {isRunning ? "Orchestrating..." : "Run Workflow"}
          </button>
        </form>
      </div>

      {/* Compact Supervisor Status Bar */}
      <div className="rounded-xl border border-[#3B82F6]/30 bg-[#0F0F0F] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#3B82F6]/20 text-[#3B82F6]">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#F1F5F9]">Supervisor Agent</div>
              <div className="text-[11px] text-[#94A3B8]">
                {supervisorTrace?.summary ||
                  research?.supervisor_rationale ||
                  "Analyzes your query and dynamically dispatches only the required specialist agents."}
              </div>
            </div>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
              isRunning
                ? "bg-[#3B82F6]/20 text-[#3B82F6]"
                : research
                ? "bg-[#19C99A]/20 text-[#19C99A]"
                : "bg-slate-800 text-[#94A3B8]"
            }`}
          >
            {isRunning ? "Running" : research ? "Completed" : "Idle"}
          </span>
        </div>

        {trace.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
            {trace.map((t, i) => (
              <span
                key={`${t.agent}-${i}`}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#19C99A]/30 bg-[#19C99A]/10 px-2 py-0.5 font-mono text-[10px] text-[#19C99A]"
              >
                {t.agent} · {t.duration_ms}ms
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Final Synthesized Research Output */}
      <div>
        {research ? (
          <InvestmentMemo
            memo={research.memo}
            evaluation={research.evaluation}
            llmProvider={research.llm_provider}
            llmModel={research.llm_model}
            totalDurationMs={research.total_duration_ms}
            research={research}
          />
        ) : (
          <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-dashed border-white/[0.08] bg-[#0F0F0F]/50 p-8 text-center text-xs text-[#94A3B8]">
            Final synthesized research report &amp; PDF export will appear here once the workflow completes.
          </div>
        )}
      </div>
    </div>
  );
}
