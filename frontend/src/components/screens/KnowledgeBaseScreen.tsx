"use client";

import React, { useState } from "react";
import {
  Database,
  UploadCloud,
  RefreshCw,
  CheckCircle2,
  FileText,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { DocumentSummary, HealthStatus, syncIndianLiveFilings, ingestDocument } from "@/lib/api";

interface KnowledgeBaseScreenProps {
  health: HealthStatus | null;
  documents: DocumentSummary[];
  activeTicker: string;
  onRefresh: () => void;
}

const PIPELINE_STAGES = [
  "Upload",
  "Text Extraction",
  "OCR",
  "Metadata Extraction",
  "Parent-Child Chunking",
  "Vector Indexing",
  "Lexical Indexing",
  "Ready for Retrieval",
];

export function KnowledgeBaseScreen({
  health,
  documents,
  activeTicker,
  onRefresh,
}: KnowledgeBaseScreenProps) {
  const [filter, setFilter] = useState("");
  const [syncTicker, setSyncTicker] = useState(activeTicker);
  const [syncing, setSyncing] = useState(false);
  const [uploadStage, setUploadStage] = useState<number>(-1);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadContent, setUploadContent] = useState("");
  const [accessLevel, setAccessLevel] = useState<"public" | "confidential">("public");
  const [statusMsg, setStatusMsg] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<DocumentSummary | null>(documents[0] || null);
  const [pdfPage, setPdfPage] = useState(142);

  const filteredDocs = documents.filter(
    (d) =>
      !filter.trim() ||
      d.ticker.includes(filter.toUpperCase()) ||
      d.title.toLowerCase().includes(filter.toLowerCase())
  );

  const handleSimulatedPipelineUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTitle.trim() || !uploadContent.trim()) return;
    setStatusMsg("");
    for (let i = 0; i < PIPELINE_STAGES.length - 1; i++) {
      setUploadStage(i);
      await new Promise((r) => setTimeout(r, 180));
    }
    try {
      const res = await ingestDocument({
        title: uploadTitle.trim(),
        content: uploadContent.trim(),
        metadata: {
          ticker: syncTicker.toUpperCase(),
          company_name: syncTicker.toUpperCase(),
          filing_type: "10-K",
          fiscal_year: 2026,
          fiscal_quarter: "Q1",
          section: "Uploaded Document",
          access_level: accessLevel,
        },
      });
      setUploadStage(PIPELINE_STAGES.length - 1);
      setStatusMsg(`Indexed ${res.chunk_count} chunks for ${res.ticker} into Qdrant + BM25.`);
      setUploadTitle("");
      setUploadContent("");
      onRefresh();
    } catch {
      setStatusMsg("Upload failed — check backend connection.");
      setUploadStage(-1);
    }
  };

  const handleLiveSync = async () => {
    setSyncing(true);
    setStatusMsg("");
    try {
      const res = await syncIndianLiveFilings(syncTicker, 3);
      setStatusMsg(`Synced ${res.synced_documents} live doc(s) for ${res.ticker} (${res.sources_used.join(", ")}).`);
      onRefresh();
    } catch {
      setStatusMsg("Live NSE/RSS sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KB Dashboard Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Indexed Docs", val: health?.indexed_documents ?? documents.length, color: "text-[#F1F5F9]" },
          { label: "Total Chunks", val: health?.indexed_chunks ?? 0, color: "text-[#3B82F6]" },
          { label: "Companies", val: new Set(documents.map((d) => d.ticker)).size, color: "text-[#19C99A]" },
          { label: "Index Status", val: "Ready", color: "text-[#19C99A]" },
        ].map((m) => (
          <div key={m.label} className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-3">
            <div className="text-[11px] text-[#94A3B8]">{m.label}</div>
            <div className={`mt-1 truncate font-mono text-sm font-bold ${m.color}`}>{m.val}</div>
          </div>
        ))}
      </div>

      {/* Upload + 9-Stage Pipeline + Live NSE Sync */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
              <UploadCloud className="h-4 w-4 text-[#3B82F6]" />
              Document Ingestion &amp; Live NSE/BSE Sync
            </div>
            <div className="flex items-center gap-2">
              <input
                value={syncTicker}
                onChange={(e) => setSyncTicker(e.target.value.toUpperCase())}
                className="w-28 rounded border border-[#242424] bg-[#000000] px-2 py-1 font-mono text-[11px] text-white"
              />
              <button
                type="button"
                onClick={handleLiveSync}
                disabled={syncing}
                className="inline-flex items-center gap-1 rounded bg-[#19C99A] px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-50"
              >
                <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Sync Live NSE/RSS"}
              </button>
            </div>
          </div>

          <form onSubmit={handleSimulatedPipelineUpload} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Document Title (e.g. Reliance Annual Report FY2026)"
                className="flex-1 rounded-lg border border-[#242424] bg-[#000000] px-3 py-2 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
              />
              <select
                value={accessLevel}
                onChange={(e) => setAccessLevel(e.target.value as "public" | "confidential")}
                className="rounded-lg border border-[#242424] bg-[#000000] px-2.5 py-2 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="public">Public</option>
                <option value="confidential">Confidential (Admin)</option>
              </select>
            </div>
            <textarea
              value={uploadContent}
              onChange={(e) => setUploadContent(e.target.value)}
              rows={3}
              placeholder="Drag & drop PDF text or paste annual report / concall transcript content..."
              className="w-full rounded-lg border border-dashed border-[#242424] bg-[#000000] p-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#19C99A]">{statusMsg}</span>
              <button
                type="submit"
                className="rounded-lg bg-[#3B82F6] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Run Ingestion Pipeline
              </button>
            </div>
          </form>

          {/* 9-Stage Pipeline Visualizer */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {PIPELINE_STAGES.map((st, idx) => {
              const done = uploadStage >= idx;
              return (
                <span
                  key={st}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 font-mono text-[10px] ${
                    done
                      ? "border border-[#19C99A]/40 bg-[#19C99A]/15 text-[#19C99A]"
                      : "border border-[#242424] bg-[#000000] text-[#94A3B8]"
                  }`}
                >
                  {done && <CheckCircle2 className="h-2.5 w-2.5" />}
                  {st}
                </span>
              );
            })}
          </div>
        </div>

        {/* Split-Screen PDF Document Viewer */}
        <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
              <FileText className="h-4 w-4 text-[#19C99A]" />
              PDF Document Viewer
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#242424] bg-[#000000] p-1 text-[#94A3B8] hover:text-white"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <span className="text-[#F1F5F9]">Page {pdfPage}</span>
              <button
                type="button"
                onClick={() => setPdfPage((p) => p + 1)}
                className="rounded border border-[#242424] bg-[#000000] p-1 text-[#94A3B8] hover:text-white"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#242424] bg-[#000000] p-3 text-xs">
            <div className="font-semibold text-[#3B82F6]">
              {selectedDoc ? selectedDoc.title : "Reliance Industries Annual Report FY2025"}
            </div>
            <div className="mt-1 font-mono text-[10px] text-[#94A3B8]">
              Ticker: {selectedDoc?.ticker || "RELIANCE.NS"} · Type: {selectedDoc?.filing_type || "10-K"} · Chunks: {selectedDoc?.chunk_count || 2}
            </div>
            <div className="mt-3 rounded border border-[#19C99A]/30 bg-[#19C99A]/10 p-2.5 text-[11px] leading-relaxed text-[#F1F5F9]">
              <span className="mb-1 block font-mono text-[10px] font-bold text-[#19C99A]">
                HIGHLIGHTED EVIDENCE · PAGE {pdfPage}
              </span>
              Consolidated EBITDA crossed ₹1.83 lakh crore with Jio ARPU expanding to ₹203.3 and
              Reliance Retail achieving ₹3.30 lakh crore in gross revenue across omni-channel formats.
            </div>
          </div>
        </div>
      </div>

      {/* Document Library Table */}
      <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
            <Database className="h-4 w-4 text-[#3B82F6]" />
            Document Library ({filteredDocs.length})
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by ticker or title..."
              className="rounded-lg border border-[#242424] bg-[#000000] py-1.5 pl-8 pr-3 text-xs text-white focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
        </div>

        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0F0F0F] text-[11px] text-[#94A3B8]">
              <tr className="border-b border-[#242424]">
                <th className="py-2 pr-3">Document</th>
                <th className="py-2 pr-3">Company</th>
                <th className="py-2 pr-3">FY</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3 text-right">Chunks</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#242424]/50">
              {filteredDocs.map((doc) => (
                <tr
                  key={doc.doc_id}
                  onClick={() => setSelectedDoc(doc)}
                  className="cursor-pointer hover:bg-[#000000]/70"
                >
                  <td className="py-2 pr-3 font-medium text-[#F1F5F9]">{doc.title}</td>
                  <td className="py-2 pr-3 font-mono font-bold text-[#3B82F6]">{doc.ticker}</td>
                  <td className="py-2 pr-3 font-mono text-[#94A3B8]">FY{doc.fiscal_year}</td>
                  <td className="py-2 pr-3 font-mono text-[#94A3B8]">{doc.filing_type}</td>
                  <td className="py-2 pr-3 text-right font-mono text-[#F1F5F9]">{doc.chunk_count}</td>
                  <td className="py-2 pr-3">
                    <span className="rounded bg-[#19C99A]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#19C99A]">
                      Indexed
                    </span>
                  </td>
                  <td className="py-2 text-right font-mono text-[11px] text-[#94A3B8]">
                    {doc.published_at || "2026-12-14"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

