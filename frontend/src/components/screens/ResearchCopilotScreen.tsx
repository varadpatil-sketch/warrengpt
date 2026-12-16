"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Plus,
  Bookmark,
  FolderKanban,
  Send,
  Square,
  Copy,
  RefreshCw,
  Download,
  ChevronDown,
  ChevronRight,
  FileText,
  CheckCircle2,
  Calculator,
  Sparkles,
  AlertCircle,
  X,
  Layers,
} from "lucide-react";
import type { AlphaLensUIMessage } from "@/app/api/chat/route";
import { RichMarkdown } from "@/components/RichMarkdown";
import { getAuthHeaders, UserRole } from "@/lib/api";

interface ResearchCopilotScreenProps {
  ticker: string;
  onTickerChange: (t: string) => void;
  initialPrompt?: string;
  userRole?: UserRole;
  onRecordQuery?: (query: string, ticker: string) => void;
}

const SAMPLE_CONVERSATION_HISTORY = [
  "Reliance Industries 5-Year Financial Performance",
  "HDFC Bank vs ICICI Bank NIM & Asset Quality",
  "TCS GenAI Pipeline & Margin Guidance",
  "Tata Motors JLR FCF & EV Market Share",
];

const RETRIEVAL_PIPELINE_STEPS = [
  { stage: "Query Rewriting", detail: "Expanded '5Y financial performance' -> revenue, EBITDA, CFO, debt/equity, CapEx", ms: "18 ms" },
  { stage: "Hybrid Retrieval", detail: "Parallel fan-out to semantic + lexical indexes", ms: "24 ms" },
  { stage: "Semantic Search", detail: "Cosine similarity top-12 candidates (ticker-filtered)", ms: "14 ms" },
  { stage: "Lexical Search", detail: "Exact financial term & figure matching", ms: "6 ms" },
  { stage: "Rank Fusion", detail: "Merged 18 unique filing passages", ms: "3 ms" },
  { stage: "Cross-Signal Reranking", detail: "Reranked & selected top-4 evidence chunks", ms: "11 ms" },
  { stage: "Context Assembly", detail: "Assembled 1,840 tokens with strict [C#] citation tags", ms: "2 ms" },
];

const SAMPLE_EVIDENCE = [
  {
    id: "C1",
    doc: "Reliance Industries Annual Report FY2025",
    fy: "FY2025",
    page: 142,
    section: "Financial Performance — MD&A",
    score: 0.942,
    type: "Annual Report",
    badge: "Verified source" as const,
    snippet:
      "Consolidated EBITDA for FY2025 crossed ₹1.83 lakh crore, led by Digital Services (Jio Platforms) and Reliance Retail. Jio subscriber base reached 489 million with ARPU expanding to ₹203.3 following tariff hikes and rapid 5G Fixed Wireless Access (AirFiber) adoption.",
  },
  {
    id: "C2",
    doc: "Reliance Industries Annual Report FY2025",
    fy: "FY2025",
    page: 158,
    section: "Segment Results — Retail & O2C",
    score: 0.911,
    type: "Annual Report",
    badge: "Verified source" as const,
    snippet:
      "Reliance Retail delivered ₹3.30 lakh crore in gross revenue with expanding store footprint across Tier-2 and Tier-3 cities and omni-channel commerce growth. Oil-to-Chemicals (O2C) benefited from resilient domestic fuel demand despite global refining margin volatility.",
  },
  {
    id: "C3",
    doc: "Reliance Industries Annual Report FY2025",
    fy: "FY2025",
    page: 84,
    section: "Item 1A. Risk Factors",
    score: 0.887,
    type: "Annual Report",
    badge: "Verified source" as const,
    snippet:
      "Key risks include elevated capital expenditure in New Energy gigafactories (solar, electrolyzers, battery storage), global crude oil and petrochemical crack spread volatility, and telecom tariff elasticity.",
  },
];

export function ResearchCopilotScreen({
  ticker,
  onTickerChange,
  initialPrompt,
  userRole = "analyst",
  onRecordQuery,
}: ResearchCopilotScreenProps) {
  const isAdmin = userRole === "admin";
  const [input, setInput] = useState("");
  const [showReasoning, setShowReasoning] = useState(true);
  const [showInspection, setShowInspection] = useState(false);
  const [selectedPdfCitation, setSelectedPdfCitation] = useState<(typeof SAMPLE_EVIDENCE)[0] | null>(null);
  const [activeCiteId, setActiveCiteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, stop, setMessages, regenerate } =
    useChat<AlphaLensUIMessage>({
      transport: new DefaultChatTransport({
        api: "/api/chat",
        headers: () => getAuthHeaders(),
      }),
    });

  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      sendMessage({ text: initialPrompt.trim() }, { body: { ticker } });
      onRecordQuery?.(initialPrompt.trim(), ticker);
    }
  }, [initialPrompt]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, status]);

  const handleSend = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    sendMessage({ text: trimmed }, { body: { ticker } });
    onRecordQuery?.(trimmed, ticker);
    setInput("");
  };

  // Extract live citations from the latest assistant message if present
  const liveCitations = messages
    .flatMap((m) => m.parts)
    .filter((p): p is Extract<AlphaLensUIMessage["parts"][number], { type: "data-citations" }> => p.type === "data-citations")
    .flatMap((p) => p.data.citations);

  return (
    <div className="grid h-[calc(100vh-5.5rem)] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT COLUMN — Research Navigation (2 cols) */}
      <aside className="hidden flex-col justify-between rounded-xl border border-[#242424] bg-[#0F0F0F] p-3 lg:col-span-3 lg:flex xl:col-span-2 overflow-y-auto">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setMessages([])}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#3B82F6] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Plus className="h-3.5 w-3.5" />
            New Conversation
          </button>

          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              Conversation History
            </div>
            <div className="space-y-1">
              {SAMPLE_CONVERSATION_HISTORY.map((title, i) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => handleSend(title)}
                  className={`w-full truncate rounded-lg px-2.5 py-1.5 text-left text-[11px] transition ${
                    i === 0 && messages.length === 0
                      ? "border border-[#3B82F6]/30 bg-[#000000] text-[#F1F5F9]"
                      : "text-[#94A3B8] hover:bg-[#000000] hover:text-[#F1F5F9]"
                  }`}
                >
                  {title}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <Bookmark className="h-3 w-3 text-[#19C99A]" /> Saved Conversations
            </div>
            <div className="space-y-1 text-[11px] text-[#94A3B8]">
              <div className="truncate rounded px-2 py-1 hover:bg-[#000000]">Q4 IT Sector Margin Study</div>
              <div className="truncate rounded px-2 py-1 hover:bg-[#000000]">PSU vs Private Banks RoA</div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <FolderKanban className="h-3 w-3 text-[#3B82F6]" /> Collections
            </div>
            <div className="flex flex-wrap gap-1">
              {["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "TATAMOTORS.NS"].map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onTickerChange(sym)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    ticker === sym
                      ? "bg-[#3B82F6] text-white"
                      : "border border-[#242424] bg-[#000000] text-[#94A3B8]"
                  }`}
                >
                  {sym.replace(".NS", "")}
                </button>
              ))}
            </div>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowInspection(!showInspection)}
            className="mt-3 flex w-full items-center justify-between rounded-lg border border-[#242424] bg-[#000000] px-2.5 py-2 text-[11px] font-medium text-[#19C99A] hover:border-[#19C99A]/50"
          >
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5" />
              Retrieval Inspector
            </span>
            {showInspection ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        )}
      </aside>

      {/* CENTER COLUMN — AI CONVERSATION */}
      <section
        className={`flex flex-col overflow-hidden rounded-xl border border-[#242424] bg-[#0F0F0F] ${
          isAdmin ? "lg:col-span-5 xl:col-span-6" : "lg:col-span-9 xl:col-span-10"
        }`}
      >
        {/* Conversation Header */}
        <div className="flex items-center justify-between border-b border-[#242424] bg-[#000000]/70 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#3B82F6]" />
            <span className="text-xs font-bold text-[#F1F5F9]">Financial RAG Research Copilot</span>
            <span className="rounded bg-[#19C99A]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#19C99A]">
              {ticker}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowInspection(!showInspection)}
              className="rounded border border-[#242424] bg-[#0F0F0F] px-2 py-1 text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] lg:hidden"
            >
              Pipeline
            </button>
            <button
              type="button"
              onClick={() => regenerate()}
              disabled={messages.length === 0 || isBusy}
              className="inline-flex items-center gap-1 rounded border border-[#242424] bg-[#0F0F0F] px-2 py-1 text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] disabled:opacity-40"
            >
              <RefreshCw className="h-3 w-3" /> Regenerate
            </button>
          </div>
        </div>

        {/* Expandable Hybrid Retrieval Inspection Drawer */}
        {showInspection && (
          <div className="border-b border-[#242424] bg-[#000000] p-3 text-[11px]">
            <div className="mb-2 flex items-center justify-between font-semibold text-[#19C99A]">
              <span>Retrieval Pipeline Inspection</span>
              <button type="button" onClick={() => setShowInspection(false)} className="text-[#94A3B8] hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {RETRIEVAL_PIPELINE_STEPS.map((st) => (
                <div key={st.stage} className="flex items-center justify-between rounded border border-[#242424] bg-[#0F0F0F] px-2.5 py-1.5">
                  <div className="truncate pr-2">
                    <div className="font-semibold text-[#F1F5F9]">{st.stage}</div>
                    <div className="truncate text-[10px] text-[#94A3B8]">{st.detail}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-[#3B82F6]">{st.ms}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Messages Scroll Area */}
        <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto p-5">
          {messages.length === 0 ? (
            /* Rich Flagship Reliance 5-Year Sample Conversation */
            <div className="space-y-4">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl bg-[#3B82F6] px-4 py-3 text-xs font-medium leading-relaxed text-white">
                  Analyze Reliance Industries&apos; financial performance over the last five financial
                  years. Identify revenue growth trends, profitability, cash flow quality and major
                  financial risks. Support your findings using annual reports.
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-[#242424] bg-[#000000] p-5 text-xs leading-relaxed text-[#F1F5F9]">
                {/* Reasoning Summary Toggle */}
                <button
                  type="button"
                  onClick={() => setShowReasoning(!showReasoning)}
                  className="flex w-full items-center justify-between rounded-lg border border-[#242424] bg-[#0F0F0F] px-3 py-2 text-[11px] text-[#94A3B8]"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#19C99A]" />
                    Reasoning Summary: Retrieved 3 verified Annual Report passages (FY2025 p.142, p.158, p.84)
                  </span>
                  {showReasoning ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>

                {showReasoning && (
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-sm font-bold text-white">1. Executive Summary</h3>
                      <p className="mt-1 text-[#94A3B8]">
                        Reliance Industries has transitioned from a cyclical refining-led conglomerate
                        into a consumer-tech and retail compounder. Consolidated FY2025 EBITDA crossed{" "}
                        <strong className="text-[#F1F5F9]">₹1.83 lakh crore</strong>, anchored by Jio
                        Platforms and Reliance Retail{" "}
                        <button
                          type="button"
                          onClick={() => setSelectedPdfCitation(SAMPLE_EVIDENCE[0])}
                          className="rounded bg-[#3B82F6]/20 px-1 font-mono text-[10px] text-[#3B82F6]"
                        >
                          [C1]
                        </button>
                        .
                      </p>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-white">2. Revenue &amp; Segment Analysis</h3>
                      <p className="mt-1 text-[#94A3B8]">
                        Digital Services (489M subscribers, ARPU ₹203.3) and Reliance Retail (₹3.30
                        lakh crore gross revenue) now drive structural top-line resilience{" "}
                        <button
                          type="button"
                          onClick={() => setSelectedPdfCitation(SAMPLE_EVIDENCE[1])}
                          className="rounded bg-[#3B82F6]/20 px-1 font-mono text-[10px] text-[#3B82F6]"
                        >
                          [C2]
                        </button>
                        .
                      </p>
                    </div>

                    {/* Financial Table */}
                    <div className="overflow-x-auto rounded-lg border border-[#242424] bg-[#0F0F0F] p-3">
                      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-[#F1F5F9]">
                        <span>5-Year Financial Trajectory (Sample Reference Table, ₹ Cr)</span>
                        <span className="rounded bg-[#19C99A]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#19C99A]">
                          Calculated Metric
                        </span>
                      </div>
                      <table className="w-full text-left font-mono text-[11px]">
                        <thead>
                          <tr className="border-b border-[#242424] text-[#94A3B8]">
                            <th className="py-1.5">Metric</th>
                            <th className="py-1.5 text-right">FY21</th>
                            <th className="py-1.5 text-right">FY22</th>
                            <th className="py-1.5 text-right">FY23</th>
                            <th className="py-1.5 text-right">FY24</th>
                            <th className="py-1.5 text-right text-[#19C99A]">FY25</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#242424]/50 text-[#F1F5F9]">
                          <tr>
                            <td className="py-1.5">Revenue</td>
                            <td className="text-right">5,39,238</td>
                            <td className="text-right">7,21,634</td>
                            <td className="text-right">8,77,835</td>
                            <td className="text-right">9,01,064</td>
                            <td className="text-right font-bold text-[#19C99A]">9,64,693</td>
                          </tr>
                          <tr>
                            <td className="py-1.5">EBITDA</td>
                            <td className="text-right">97,580</td>
                            <td className="text-right">1,25,687</td>
                            <td className="text-right">1,53,920</td>
                            <td className="text-right">1,78,677</td>
                            <td className="text-right font-bold text-[#19C99A]">1,83,422</td>
                          </tr>
                          <tr>
                            <td className="py-1.5">EBITDA Margin</td>
                            <td className="text-right">18.1%</td>
                            <td className="text-right">17.4%</td>
                            <td className="text-right">17.5%</td>
                            <td className="text-right">19.8%</td>
                            <td className="text-right font-bold">19.0%</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-white">3. Profitability, Cash Flow &amp; Balance Sheet</h3>
                      <p className="mt-1 text-[#94A3B8]">
                        Operating cash flow remains strong due to telecom tariff pass-through, though
                        elevated CapEx across 5G and New Energy gigafactories moderates near-term free
                        cash flow conversion.
                      </p>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-white">4. Financial Risk Assessment &amp; Key Findings</h3>
                      <p className="mt-1 text-[#94A3B8]">
                        Primary risks flagged in Item 1A include New Energy execution CapEx, O2C
                        refining crack spread volatility, and telecom tariff elasticity{" "}
                        <button
                          type="button"
                          onClick={() => setSelectedPdfCitation(SAMPLE_EVIDENCE[2])}
                          className="rounded bg-[#3B82F6]/20 px-1 font-mono text-[10px] text-[#3B82F6]"
                        >
                          [C3]
                        </button>
                        .
                      </p>
                    </div>
                  </div>
                )}

                {/* Follow-up Chips */}
                <div className="flex flex-wrap gap-1.5 border-t border-[#242424] pt-3">
                  {[
                    "Break down Jio vs Retail EBITDA contribution",
                    "Compare Reliance net debt vs peers",
                    "What are the New Energy CapEx risks?",
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(q)}
                      className="rounded-full border border-[#242424] bg-[#0F0F0F] px-2.5 py-1 text-[11px] text-[#94A3B8] hover:border-[#3B82F6] hover:text-[#F1F5F9]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((message) => {
              const isUser = message.role === "user";
              const textContent = message.parts
                .filter((p): p is { type: "text"; text: string } => p.type === "text")
                .map((p) => p.text)
                .join("");

              return (
                <div key={message.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        isUser
                          ? "bg-[#3B82F6] font-medium text-white shadow-sm"
                          : "border border-white/[0.07] bg-[#0A0A0A] text-[#F1F5F9]"
                      }`}
                    >
                      {isUser ? (
                        <div className="whitespace-pre-wrap">{textContent}</div>
                      ) : (
                        <RichMarkdown
                          content={textContent}
                          onCitationClick={(cid) => {
                            setActiveCiteId(cid);
                            const found = liveCitations.find((c) => c.citation_id === cid);
                            if (found) {
                              setSelectedPdfCitation({
                                id: found.citation_id,
                                doc: found.title,
                                fy: `FY${found.fiscal_year}`,
                                page: 142,
                                section: found.section,
                                score: found.rerank_score,
                                type: found.filing_type,
                                badge: "Verified source",
                                snippet: found.excerpt,
                              });
                            }
                          }}
                        />
                      )}

                    {!isUser && textContent && (
                      <div className="mt-2.5 flex items-center gap-3 border-t border-[#242424]/70 pt-2 text-[10px] text-[#94A3B8]">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(textContent);
                            setCopiedId(message.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <Copy className="h-3 w-3" />
                          {copiedId === message.id ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const blob = new Blob([textContent], { type: "text/markdown" });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `EquityIQ_${ticker}_Research.md`;
                            a.click();
                          }}
                          className="inline-flex items-center gap-1 hover:text-white"
                        >
                          <Download className="h-3 w-3" /> Export MD
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Prompt Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input);
          }}
          className="flex items-center gap-2 border-t border-[#242424] bg-[#000000]/90 p-3"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask Research Copilot about ${ticker} or any NSE/BSE company...`}
            disabled={isBusy}
            className="flex-1 rounded-lg border border-[#242424] bg-[#0F0F0F] px-3.5 py-2 text-xs text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:border-[#3B82F6] focus:outline-none"
          />
          {isBusy ? (
            <button
              type="button"
              onClick={() => stop()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#F87171]/20 px-3 py-2 text-xs font-semibold text-[#F87171]"
            >
              <Square className="h-3.5 w-3.5 fill-current" /> Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> Ask
            </button>
          )}
        </form>
      </section>

      {/* RIGHT COLUMN — EVIDENCE & RETRIEVAL PANEL (Admin Only) */}
      {isAdmin && (
      <aside className="flex flex-col overflow-hidden rounded-xl border border-[#242424] bg-[#0F0F0F] p-4 lg:col-span-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
            <FileText className="h-4 w-4 text-[#19C99A]" />
            Evidence &amp; Retrieval Panel
          </div>
          <span className="font-mono text-[10px] text-[#94A3B8]">
            {liveCitations.length > 0 ? `${liveCitations.length} live` : `${SAMPLE_EVIDENCE.length} sample`}
          </span>
        </div>

        {/* Evidence Indicators Legend */}
        <div className="mb-3 flex flex-wrap gap-1.5 text-[10px]">
          <span className="inline-flex items-center gap-1 rounded bg-[#19C99A]/15 px-1.5 py-0.5 text-[#19C99A]">
            <CheckCircle2 className="h-2.5 w-2.5" /> Verified source
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-[#3B82F6]/15 px-1.5 py-0.5 text-[#3B82F6]">
            <Calculator className="h-2.5 w-2.5" /> Calculated metric
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
            <Sparkles className="h-2.5 w-2.5" /> AI interpretation
          </span>
          <span className="inline-flex items-center gap-1 rounded bg-[#F87171]/15 px-1.5 py-0.5 text-[#F87171]">
            <AlertCircle className="h-2.5 w-2.5" /> Insufficient evidence
          </span>
        </div>

        {/* Retrieved Passages */}
        <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
          {liveCitations.length > 0
            ? liveCitations.map((c, idx) => (
                <div
                  key={`${c.citation_id}-${idx}`}
                  onClick={() =>
                    setSelectedPdfCitation({
                      id: c.citation_id,
                      doc: c.title,
                      fy: `FY${c.fiscal_year}`,
                      page: 142,
                      section: c.section,
                      score: c.rerank_score,
                      type: c.filing_type,
                      badge: "Verified source",
                      snippet: c.excerpt,
                    })
                  }
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    activeCiteId === c.citation_id
                      ? "border-[#3B82F6] bg-[#1A1A1A]"
                      : "border-white/[0.07] bg-[#0A0A0A] hover:border-[#3B82F6]/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-[#3B82F6]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#3B82F6]">
                      [{c.citation_id}] {c.filing_type} · FY{c.fiscal_year}
                    </span>
                    <span className="font-mono text-[10px] text-[#19C99A]">
                      score {c.rerank_score.toFixed(3)}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#F1F5F9]">{c.title}</div>
                  <div className="text-[10px] text-[#94A3B8]">{c.section}</div>
                  <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-[#94A3B8]">
                    {c.excerpt}
                  </p>
                </div>
              ))
            : SAMPLE_EVIDENCE.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => setSelectedPdfCitation(ev)}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    activeCiteId === ev.id
                      ? "border-[#3B82F6] bg-[#1A1A1A]"
                      : "border-white/[0.07] bg-[#0A0A0A] hover:border-[#3B82F6]/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-[#3B82F6]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#3B82F6]">
                      [{ev.id}] {ev.type} · {ev.fy}
                    </span>
                    <span className="font-mono text-[10px] text-[#19C99A]">
                      p.{ev.page} · {ev.score.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#F1F5F9]">{ev.doc}</div>
                  <div className="text-[10px] text-[#19C99A]">{ev.section}</div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">{ev.snippet}</p>
                </div>
              ))}
        </div>

        {/* Click-to-Open PDF Page Drawer */}
        {selectedPdfCitation && (
          <div className="mt-3 rounded-xl border border-[#3B82F6]/40 bg-[#000000] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#3B82F6]">
                PDF Preview · Page {selectedPdfCitation.page}
              </span>
              <button
                type="button"
                onClick={() => setSelectedPdfCitation(null)}
                className="text-[#94A3B8] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-1 text-[11px] font-semibold text-[#F1F5F9]">
              {selectedPdfCitation.doc}
            </div>
            <div className="mt-2 rounded border border-[#19C99A]/30 bg-[#19C99A]/10 p-2 text-[11px] leading-relaxed text-[#F1F5F9]">
              {selectedPdfCitation.snippet}
            </div>
          </div>
        )}
      </aside>
      )}
    </div>
  );
}

