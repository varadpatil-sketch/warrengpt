"use client";

import React from "react";
import { FileText } from "lucide-react";
import { Citation } from "@/lib/api";

interface CitationPanelProps {
  citations: Citation[];
  activeCitationId: string | null;
  onSelect: (id: string) => void;
}

export function CitationPanel({ citations, activeCitationId, onSelect }: CitationPanelProps) {
  return (
    <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-200">
          <FileText className="h-4 w-4 text-emerald-400" />
          Hybrid RAG Evidence ({citations.length})
        </div>
        <span className="text-[11px] font-mono text-gray-500">Qdrant + BM25 + RRF</span>
      </div>

      {citations.length === 0 ? (
        <p className="text-xs text-gray-500">
          Run an equity research query to inspect grounded SEC 10-K/10-Q and transcript citations.
        </p>
      ) : (
        <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
          {citations.map((c) => {
            const isActive = activeCitationId === c.citation_id;
            return (
              <div
                key={c.chunk_id}
                onClick={() => onSelect(c.citation_id)}
                className={`cursor-pointer rounded-lg border p-3 transition-all ${
                  isActive
                    ? "border-cyan-400 bg-cyan-500/10"
                    : "border-gray-800 bg-[#000000] hover:border-gray-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
                      [{c.citation_id}]
                    </span>
                    <span className="rounded bg-gray-800 px-1.5 py-0.5 font-mono text-[10px] text-gray-300">
                      {c.filing_type} FY{c.fiscal_year}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-emerald-400">
                    rerank {c.rerank_score.toFixed(3)}
                  </span>
                </div>

                <div className="mt-1.5 text-xs font-semibold text-gray-200">{c.title}</div>
                <div className="text-[11px] text-amber-400/90">{c.section}</div>
                <p className="mt-2 text-xs leading-relaxed text-gray-400">{c.excerpt}</p>

                <div className="mt-2.5 flex gap-3 border-t border-gray-800/80 pt-2 font-mono text-[10px] text-gray-500">
                  <span>Dense: {c.dense_score.toFixed(3)}</span>
                  <span>BM25: {c.bm25_score.toFixed(2)}</span>
                  <span>RRF: {c.rrf_score.toFixed(4)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

