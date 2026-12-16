"use client";

import React, { useState } from "react";
import { History, Search, ArrowUpRight, Trash2 } from "lucide-react";

export interface ResearchSessionItem {
  id: string;
  type: "RAG Copilot" | "12-Agent Workflow";
  ticker: string;
  query: string;
  time: string;
}

interface ResearchHistoryScreenProps {
  sessions: ResearchSessionItem[];
  onReopenSession: (prompt: string, ticker: string, type: "RAG Copilot" | "12-Agent Workflow") => void;
  onClearHistory?: () => void;
}

export function ResearchHistoryScreen({
  sessions,
  onReopenSession,
  onClearHistory,
}: ResearchHistoryScreenProps) {
  const [search, setSearch] = useState("");
  const filtered = sessions.filter(
    (h) =>
      !search.trim() ||
      h.ticker.includes(search.toUpperCase()) ||
      h.query.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6]">
            <History className="h-3.5 w-3.5" />
            RESEARCH HISTORY &amp; SAVED SESSIONS ({sessions.length})
          </div>
          <h1 className="text-2xl font-bold text-[#F1F5F9]">Research History</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter sessions..."
              className="rounded-lg border border-white/[0.08] bg-[#0F0F0F] py-1.5 pl-8 pr-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          {onClearHistory && sessions.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0F0F0F] px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-[#F87171]"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/[0.08] bg-[#0F0F0F]/50 p-10 text-center text-xs text-[#94A3B8]">
          No matching research sessions found. Ask the Research Copilot or run an Agent Workflow to record sessions.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => (
            <div
              key={item.id}
              onClick={() => onReopenSession(item.query, item.ticker, item.type)}
              className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-4 transition hover:border-[#3B82F6]"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#3B82F6]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#3B82F6]">
                    {item.ticker}
                  </span>
                  <span className="rounded bg-[#0A0A0A] px-2 py-0.5 font-mono text-[10px] text-[#19C99A]">
                    {item.type}
                  </span>
                  <span className="font-mono text-[10px] text-[#94A3B8]">{item.time}</span>
                </div>
                <div className="text-xs font-medium text-[#F1F5F9]">{item.query}</div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#3B82F6]">
                Reopen <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
