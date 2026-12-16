"use client";

import React, { useState } from "react";
import { X, Upload, Database, RefreshCw } from "lucide-react";
import { DocumentSummary, ingestDocument, syncIndianLiveFilings } from "@/lib/api";

interface DocumentIngestModalProps {
  isOpen: boolean;
  onClose: () => void;
  documents: DocumentSummary[];
  onIngested: () => void;
}

export function DocumentIngestModal({
  isOpen,
  onClose,
  documents,
  onIngested,
}: DocumentIngestModalProps) {
  const [ticker, setTicker] = useState("RELIANCE.NS");
  const [companyName, setCompanyName] = useState("Reliance Industries Limited");
  const [filingType, setFilingType] = useState("10-Q");
  const [fiscalYear, setFiscalYear] = useState(2026);
  const [section, setSection] = useState("Item 2. Management's Discussion");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncTicker, setSyncTicker] = useState("RELIANCE.NS");
  const [message, setMessage] = useState("");

  if (!isOpen) return null;

  const handleLiveSync = async () => {
    if (!syncTicker.trim()) return;
    setSyncing(true);
    setMessage("");
    try {
      const res = await syncIndianLiveFilings(syncTicker.trim(), 3);
      setMessage(
        `Synced ${res.synced_documents} live doc(s) for ${res.ticker} (${res.sources_used.join(", ") || "no new items"}).`
      );
      onIngested();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Live sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSubmitting(true);
    setMessage("");
    try {
      const summary = await ingestDocument({
        title: title.trim(),
        content: content.trim(),
        metadata: {
          ticker: ticker.toUpperCase(),
          company_name: companyName,
          filing_type: filingType,
          fiscal_year: Number(fiscalYear),
          fiscal_quarter: "Q1",
          section,
        },
      });
      setMessage(`Indexed ${summary.chunk_count} chunks for ${summary.ticker}.`);
      setTitle("");
      setContent("");
      onIngested();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Ingestion failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-gray-800 bg-[#0F0F0F] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-bold text-white">
            <Database className="h-5 w-5 text-cyan-400" />
            SEC Filings & Transcripts Corpus
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-400 hover:bg-gray-800 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live NSE/News Auto-Sync */}
        <div className="mb-5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-cyan-300">
              Live NSE Corporate Filings &amp; India Market News Auto-Ingestor
            </span>
            <span className="font-mono text-[10px] text-gray-400">PDF + RSS + yfinance</span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={syncTicker}
              onChange={(e) => setSyncTicker(e.target.value.toUpperCase())}
              placeholder="e.g. RELIANCE.NS, ZOMATO.NS, TCS.NS"
              className="flex-1 rounded-lg border border-gray-700 bg-[#000000] px-3 py-1.5 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleLiveSync}
              disabled={syncing}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing Live Data..." : "Sync Live Filings & News"}
            </button>
          </div>
        </div>

        {/* Existing Corpus */}
        <div className="mb-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
            Indexed Documents ({documents.length})
          </h3>
          <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
            {documents.map((doc) => (
              <div
                key={doc.doc_id}
                className="flex items-center justify-between rounded-lg border border-gray-800 bg-[#000000] px-3 py-2 text-xs"
              >
                <div>
                  <span className="mr-2 rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono font-bold text-cyan-300">
                    {doc.ticker}
                  </span>
                  <span className="font-medium text-gray-200">{doc.title}</span>
                </div>
                <span className="font-mono text-[11px] text-gray-400">
                  {doc.filing_type} · {doc.chunk_count} chunks
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Ingest New Form */}
        <form onSubmit={handleSubmit} className="space-y-3 border-t border-gray-800 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Ingest Custom Filing / Earnings Transcript
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <input
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              placeholder="Ticker (NVDA)"
              className="rounded-lg border border-gray-700 bg-[#000000] px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
            <input
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Company Name"
              className="rounded-lg border border-gray-700 bg-[#000000] px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
            <select
              value={filingType}
              onChange={(e) => setFilingType(e.target.value)}
              className="rounded-lg border border-gray-700 bg-[#000000] px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            >
              <option value="10-K">10-K</option>
              <option value="10-Q">10-Q</option>
              <option value="8-K">8-K</option>
              <option value="EARNINGS_TRANSCRIPT">EARNINGS_TRANSCRIPT</option>
              <option value="ANALYST_NOTE">ANALYST_NOTE</option>
            </select>
            <input
              type="number"
              value={fiscalYear}
              onChange={(e) => setFiscalYear(Number(e.target.value))}
              className="rounded-lg border border-gray-700 bg-[#000000] px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Document Title (e.g., NVIDIA Q1 FY2026 10-Q)"
              required
              className="rounded-lg border border-gray-700 bg-[#000000] px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
            <input
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="Section (e.g., Item 7. MD&A)"
              className="rounded-lg border border-gray-700 bg-[#000000] px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={5}
            required
            placeholder="Paste SEC filing text, earnings call prepared remarks, or analyst notes..."
            className="w-full rounded-lg border border-gray-700 bg-[#000000] p-3 text-xs text-white focus:border-cyan-500 focus:outline-none"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs text-emerald-400">{message}</span>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {submitting ? "Chunking & Indexing..." : "Index into Qdrant + BM25"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

