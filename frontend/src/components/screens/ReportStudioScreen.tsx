"use client";

import React, { useState } from "react";
import { FileCheck2, Download, Loader2 } from "lucide-react";
import { API_BASE, ResearchResponse } from "@/lib/api";

interface ReportStudioScreenProps {
  ticker: string;
  research: ResearchResponse | null;
  isRunning: boolean;
  onGenerate: (prompt: string) => void;
}

const REPORT_SECTIONS = [
  "1. Executive Summary",
  "2. Business Overview",
  "3. Financial Performance",
  "4. Fundamental Analysis",
  "5. Valuation",
  "6. Industry Comparison",
  "7. Risk Analysis",
  "8. Management Commentary",
  "9. Key Findings",
  "10. Sources and Methodology",
];

export function ReportStudioScreen({
  ticker,
  research,
  isRunning,
  onGenerate,
}: ReportStudioScreenProps) {
  const [period, setPeriod] = useState("FY2025 – FY2026");
  const [depth, setDepth] = useState("Institutional Deep Dive");
  const [selectedSections, setSelectedSections] = useState<string[]>(REPORT_SECTIONS);

  const toggleSection = (sec: string) => {
    setSelectedSections((prev) =>
      prev.includes(sec) ? prev.filter((s) => s !== sec) : [...prev, sec]
    );
  };

  const handleExportDocx = () => {
    if (!research) return;
    const html = `
      <html><body>
      <h1>EquityIQ Institutional Report — ${research.memo.company_name} (${research.ticker})</h1>
      <p><strong>Rating:</strong> ${research.memo.rating} | <strong>Conviction:</strong> ${research.memo.conviction}</p>
      <h2>Executive Summary</h2><p>${research.memo.executive_summary}</p>
      <h2>Fundamental Analysis</h2><p>${research.memo.fundamental_analysis}</p>
      <h2>Technical Analysis</h2><p>${research.memo.technical_analysis}</p>
      <h2>Risk Analysis</h2><p>${research.memo.risk_assessment}</p>
      </body></html>
    `;
    const blob = new Blob([html], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `EquityIQ_${research.ticker}_Report.doc`;
    a.click();
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Configuration Panel */}
      <div className="space-y-4 rounded-xl border border-[#242424] bg-[#0F0F0F] p-5 lg:col-span-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#3B82F6]">
          <FileCheck2 className="h-4 w-4" />
          Research Report Studio
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="text-[#94A3B8]">Company</label>
            <div className="mt-1 rounded-lg border border-[#242424] bg-[#000000] px-3 py-2 font-mono font-bold text-[#F1F5F9]">
              {ticker}
            </div>
          </div>

          <div>
            <label className="text-[#94A3B8]">Reporting Period</label>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#242424] bg-[#000000] px-3 py-2 text-white"
            >
              <option>FY2025 – FY2026</option>
              <option>5-Year Historical (FY21–FY25)</option>
              <option>Latest Quarter (Q4)</option>
            </select>
          </div>

          <div>
            <label className="text-[#94A3B8]">Analysis Depth</label>
            <select
              value={depth}
              onChange={(e) => setDepth(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#242424] bg-[#000000] px-3 py-2 text-white"
            >
              <option>Institutional Deep Dive</option>
              <option>Executive Brief</option>
              <option>Risk &amp; Valuation Focus</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[#94A3B8]">Report Sections</label>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-[#242424] bg-[#000000] p-2.5">
              {REPORT_SECTIONS.map((sec) => (
                <label key={sec} className="flex cursor-pointer items-center gap-2 text-[11px] text-[#F1F5F9]">
                  <input
                    type="checkbox"
                    checked={selectedSections.includes(sec)}
                    onChange={() => toggleSection(sec)}
                    className="accent-[#3B82F6]"
                  />
                  <span>{sec}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() =>
              onGenerate(
                `Generate a ${depth} institutional report for ${ticker} (${period}) covering: ${selectedSections.join(", ")}.`
              )
            }
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B82F6] py-2.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isRunning ? "Generating Report..." : "Generate Institutional Report"}
          </button>
        </div>
      </div>

      {/* Generated Report Preview */}
      <div className="rounded-xl border border-[#242424] bg-[#0F0F0F] p-5 lg:col-span-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#242424] pb-3">
          <div>
            <h2 className="text-base font-bold text-[#F1F5F9]">
              {research ? `${research.memo.company_name} (${research.ticker})` : `${ticker} — Report Preview`}
            </h2>
            <p className="text-[11px] text-[#94A3B8]">
              {depth} · {period} · Citations enforced
            </p>
          </div>

          <div className="flex items-center gap-2">
            {research?.pdf_url && (
              <a
                href={`${API_BASE}${research.pdf_url}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-1.5 text-xs font-semibold text-[#3B82F6] hover:bg-[#3B82F6]/25"
              >
                <Download className="h-3.5 w-3.5" /> Export PDF
              </a>
            )}
            <button
              type="button"
              disabled={!research}
              onClick={handleExportDocx}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#242424] bg-[#000000] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" /> Export DOCX
            </button>
          </div>
        </div>

        {research ? (
          <div className="space-y-4 text-xs leading-relaxed text-[#F1F5F9]">
            <div className="rounded-lg border border-[#19C99A]/30 bg-[#19C99A]/10 p-3">
              <strong>Rating: {research.memo.rating}</strong> ({research.memo.conviction} Conviction) —{" "}
              {research.memo.executive_summary}
            </div>
            <div>
              <h3 className="font-bold text-[#3B82F6]">Financial &amp; Fundamental Performance</h3>
              <p className="mt-1 text-[#94A3B8]">{research.memo.fundamental_analysis}</p>
            </div>
            <div>
              <h3 className="font-bold text-[#3B82F6]">Valuation &amp; Technicals</h3>
              <p className="mt-1 text-[#94A3B8]">{research.memo.technical_analysis}</p>
            </div>
            <div>
              <h3 className="font-bold text-amber-300">Risk Analysis</h3>
              <p className="mt-1 text-[#94A3B8]">{research.memo.risk_assessment}</p>
            </div>
          </div>
        ) : (
          <div className="py-16 text-center text-xs text-[#94A3B8]">
            Configure your report sections on the left and click <strong>Generate Institutional Report</strong>.
          </div>
        )}
      </div>
    </div>
  );
}

