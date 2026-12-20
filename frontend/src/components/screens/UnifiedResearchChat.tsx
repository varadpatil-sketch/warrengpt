"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  ArrowUp,
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  FileText,
  GitCompare,
  Plus,
  RotateCcw,
  Share2,
  ShieldAlert,
  Square,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
} from "lucide-react";
import type { AlphaLensUIMessage } from "@/app/api/chat/route";
import {
  AgentTraceEvent,
  getAuthHeaders,
  ResearchResponse,
  streamResearch,
  UserRole,
} from "@/lib/api";
import { SmoothRichMarkdown } from "@/components/SmoothRichMarkdown";
import { InvestmentMemo } from "@/components/InvestmentMemo";
import {
  EquityDashboardData,
  EquityDashboardWidget,
} from "@/components/EquityDashboardWidget";
import {
  AgenticThinkingProcess,
  ThinkingStep,
} from "@/components/AgenticThinkingProcess";

interface UnifiedResearchChatProps {
  ticker: string;
  userRole: UserRole;
  initialPrompt?: string;
  initialMode?: "fast" | "deep";
  companyFocus?: string | null;
  onRecordQuery?: (query: string, ticker: string, mode: "fast" | "deep") => void;
}

interface DeepThreadItem {
  id: string;
  query: string;
  ticker: string;
  isRunning: boolean;
  trace: AgentTraceEvent[];
  result: ResearchResponse | null;
  error?: string;
}

const SESSION_HEADLINES = [
  "What's on the agenda today?",
  "Which company are we analyzing today?",
  "Ready when you are — what's the thesis?",
  "What filings or financials should we unpack?",
  "Let's dig into the numbers.",
  "Where should we look for alpha today?",
  "Ask about any NSE or BSE equity.",
  "What's our next deep dive?",
];

const SUGGESTED_ACTION_POOL = [
  {
    icon: BarChart3,
    label: "Analyze Reliance Industries' 5-year financial performance",
    mode: "fast" as const,
  },
  {
    icon: ShieldAlert,
    label: "Identify key risks from Tata Motors' annual report",
    mode: "fast" as const,
  },
  {
    icon: Sparkles,
    label: "Run deep multi-agent research & DCF valuation on TCS",
    mode: "deep" as const,
  },
  {
    icon: GitCompare,
    label: "Compare HDFC Bank and ICICI Bank side by side",
    mode: "fast" as const,
  },
  {
    icon: TrendingUp,
    label: "Is Infosys undervalued right now? Show price target",
    mode: "fast" as const,
  },
  {
    icon: BarChart3,
    label: "Show 30-day price chart and RSI momentum for State Bank of India",
    mode: "fast" as const,
  },
  {
    icon: ShieldAlert,
    label: "Evaluate Bharti Airtel's debt, cash flow, and margin risks",
    mode: "fast" as const,
  },
  {
    icon: GitCompare,
    label: "Compare TCS, Infosys, and Wipro on ROE and P/E",
    mode: "fast" as const,
  },
  {
    icon: Sparkles,
    label: "Run Senior Analyst due diligence on Larsen & Toubro",
    mode: "deep" as const,
  },
  {
    icon: TrendingUp,
    label: "Should I buy or hold Bajaj Finance at current levels?",
    mode: "fast" as const,
  },
  {
    icon: BarChart3,
    label: "Analyze Sun Pharma's profitability and revenue growth",
    mode: "fast" as const,
  },
  {
    icon: ShieldAlert,
    label: "What are the main margin headwinds for Asian Paints?",
    mode: "fast" as const,
  },
  {
    icon: GitCompare,
    label: "Compare Maruti Suzuki and Mahindra & Mahindra",
    mode: "fast" as const,
  },
  {
    icon: TrendingUp,
    label: "Check ITC's profit margins, ROE, and fair value target",
    mode: "fast" as const,
  },
  {
    icon: Sparkles,
    label: "Run full multi-agent risk & valuation check on Zomato",
    mode: "deep" as const,
  },
];

const MODE_OPTIONS: {
  value: "fast" | "deep";
  label: string;
  description: string;
}[] = [
  {
    value: "fast",
    label: "Analyst",
    description: "Basic reasoning and fast replies",
  },
  {
    value: "deep",
    label: "Senior Analyst",
    description: "Longer reasoning and improved accuracy",
  },
];

export function UnifiedResearchChat({
  ticker,
  userRole,
  initialPrompt,
  initialMode = "fast",
  companyFocus = null,
  onRecordQuery,
}: UnifiedResearchChatProps) {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"fast" | "deep">(initialMode);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [deepItems, setDeepItems] = useState<DeepThreadItem[]>([]);
  const [showEvidenceDrawer, setShowEvidenceDrawer] = useState(false);
  const [headline, setHeadline] = useState(SESSION_HEADLINES[0]);
  const [suggestionOffset, setSuggestionOffset] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, "up" | "down" | null>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const isAdmin = userRole === "admin";

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) {
        setModeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    try {
      const existing = sessionStorage.getItem("equityiq_session_headline_idx");
      if (existing !== null && SESSION_HEADLINES[Number(existing)]) {
        setHeadline(SESSION_HEADLINES[Number(existing)]);
      } else {
        const lastRaw = localStorage.getItem("equityiq_last_headline_idx");
        const lastIdx = lastRaw !== null ? Number(lastRaw) : -1;
        const nextIdx = (Number.isNaN(lastIdx) ? 0 : lastIdx + 1) % SESSION_HEADLINES.length;
        sessionStorage.setItem("equityiq_session_headline_idx", String(nextIdx));
        localStorage.setItem("equityiq_last_headline_idx", String(nextIdx));
        setHeadline(SESSION_HEADLINES[nextIdx]);
      }
    } catch {
      // ignore storage errors
    }

    try {
      const lastRaw = localStorage.getItem("equityiq_suggestion_offset");
      const lastOffset = lastRaw !== null ? Number(lastRaw) : -3;
      const nextOffset =
        (Number.isNaN(lastOffset) ? 0 : lastOffset + 3) %
        SUGGESTED_ACTION_POOL.length;
      localStorage.setItem("equityiq_suggestion_offset", String(nextOffset));
      setSuggestionOffset(nextOffset);
    } catch {
      setSuggestionOffset(Math.floor(Math.random() * SUGGESTED_ACTION_POOL.length));
    }

    setHydrated(true);
  }, []);

  const companyLabel = companyFocus || ticker.replace(/\.(NS|BO)$/i, "");
  const companySpecificSuggestions = [
    {
      icon: BarChart3,
      label: `Analyze ${companyLabel}'s 5-year revenue, margins, and ROE`,
      mode: "fast" as const,
    },
    {
      icon: ShieldAlert,
      label: `Identify key risks and debt concerns from ${companyLabel}'s filings`,
      mode: "fast" as const,
    },
    {
      icon: TrendingUp,
      label: `What is the fair value & price target for ${companyLabel}? Should I buy or hold?`,
      mode: "fast" as const,
    },
    {
      icon: Sparkles,
      label: `Run Senior Analyst multi-agent research & DCF valuation on ${companyLabel}`,
      mode: "deep" as const,
    },
  ];

  const visibleSuggestions = companyFocus
    ? companySpecificSuggestions
    : [0, 1, 2].map(
        (i) => SUGGESTED_ACTION_POOL[(suggestionOffset + i) % SUGGESTED_ACTION_POOL.length]
      );

  const { messages, sendMessage, status, stop, setMessages } =
    useChat<AlphaLensUIMessage>({
      transport: new DefaultChatTransport({
        api: "/api/chat",
        headers: () => getAuthHeaders(),
      }),
    });

  const isFastBusy = status === "submitted" || status === "streaming";
  const isDeepBusy = deepItems.some((d) => d.isRunning);
  const isBusy = isFastBusy || isDeepBusy;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, deepItems, status]);

  const runDeepWorkflow = async (queryText: string) => {
    const id = `deep-${Date.now()}`;
    setDeepItems((prev) => [
      ...prev,
      { id, query: queryText, ticker, isRunning: true, trace: [], result: null },
    ]);
    onRecordQuery?.(queryText, ticker, "deep");

    await streamResearch(
      {
        ticker,
        query: queryText,
        include_live_market: true,
        top_k_rag: 6,
      },
      {
        onStep: (stepEvent) => {
          setDeepItems((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, trace: [...item.trace, stepEvent] }
                : item
            )
          );
        },
        onComplete: (res) => {
          setDeepItems((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, isRunning: false, result: res } : item
            )
          );
        },
        onError: (err) => {
          setDeepItems((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, isRunning: false, error: err } : item
            )
          );
        },
      }
    );
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      if (initialMode === "deep") {
        setMode("deep");
        runDeepWorkflow(initialPrompt.trim());
      } else {
        setMode("fast");
        sendMessage({ text: initialPrompt.trim() }, { body: { ticker } });
        onRecordQuery?.(initialPrompt.trim(), ticker, "fast");
      }
    }
  }, [initialPrompt, initialMode]);

  const handleSubmit = (text: string, overrideMode?: "fast" | "deep") => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    const chosenMode = overrideMode || mode;
    setInput("");

    if (chosenMode === "deep") {
      runDeepWorkflow(trimmed);
    } else {
      sendMessage({ text: trimmed }, { body: { ticker } });
      onRecordQuery?.(trimmed, ticker, "fast");
    }
  };

  const hasConversation = messages.length > 0 || deepItems.length > 0;

  const liveCitations = messages
    .flatMap((m) => m.parts)
    .filter(
      (p): p is Extract<AlphaLensUIMessage["parts"][number], { type: "data-citations" }> =>
        p.type === "data-citations"
    )
    .flatMap((p) => p.data.citations);

  const selectedModeOption =
    MODE_OPTIONS.find((opt) => opt.value === mode) ?? MODE_OPTIONS[0];

  const renderPillComposer = (
    placeholder: string,
    dropdownDirection: "up" | "down" = "down"
  ) => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSubmit(input);
      }}
      className="flex w-full items-center gap-2 rounded-full border border-white/[0.12] bg-[#0A0A0A] px-3 py-2 shadow-xl focus-within:border-[#3B82F6]/60"
    >
      <button
        type="button"
        onClick={() => {
          setMessages([]);
          setDeepItems([]);
        }}
        title="New Chat"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[#94A3B8] transition hover:bg-white/[0.12] hover:text-white"
      >
        <Plus className="h-4 w-4" />
      </button>

      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={placeholder}
        disabled={isBusy}
        className="flex-1 bg-transparent px-1 text-sm text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:outline-none"
      />

      {/* Mode Selector ("Analyst" vs "Senior Analyst") */}
      <div ref={modeMenuRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setModeMenuOpen((prev) => !prev)}
          aria-haspopup="listbox"
          aria-expanded={modeMenuOpen}
          className="flex items-center gap-1.5 rounded-full bg-white/[0.06] py-1.5 pl-3 pr-2.5 text-xs font-medium text-[#F1F5F9] transition hover:bg-white/[0.1] focus:outline-none"
        >
          <span>{selectedModeOption.label}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform ${
              modeMenuOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {modeMenuOpen && (
          <div
            role="listbox"
            className={`absolute right-0 z-50 w-72 rounded-xl border border-white/[0.1] bg-[#0F0F0F] p-1.5 shadow-2xl ${
              dropdownDirection === "up" ? "bottom-full mb-2" : "top-full mt-2"
            }`}
          >
            {MODE_OPTIONS.map((option) => {
              const isSelected = option.value === mode;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    setMode(option.value);
                    setModeMenuOpen(false);
                  }}
                  className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2 text-left transition ${
                    isSelected
                      ? "bg-white/[0.08] text-[#F1F5F9]"
                      : "text-[#F1F5F9] hover:bg-white/[0.05]"
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-[#F1F5F9]">
                      {option.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#94A3B8]">
                      {option.description}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isBusy ? (
        <button
          type="button"
          onClick={() => stop()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F87171]/20 text-[#F87171]"
          title="Stop"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
        </button>
      ) : (
        <button
          type="submit"
          disabled={!input.trim()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3B82F6] text-white transition hover:bg-blue-500 disabled:opacity-35"
          title="Send"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}
    </form>
  );

  // EMPTY STATE — Exact clean centered layout matching user's screenshot
  if (!hasConversation) {
    return (
      <div
        className={`mx-auto flex h-[calc(100vh-7.5rem)] max-w-2xl flex-col items-center justify-center px-4 transition-opacity duration-200 ${
          hydrated || companyFocus ? "opacity-100" : "opacity-0"
        }`}
      >
        {companyFocus && (
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-3 py-1 text-[11px] font-semibold text-[#93C5FD]">
            <span>Focused on {companyFocus}</span>
            <span className="font-mono text-[10px] text-[#60A5FA]">({ticker})</span>
          </div>
        )}
        <h1 className="mb-6 text-center text-2xl font-semibold tracking-tight text-[#F1F5F9] sm:text-3xl">
          {companyFocus ? `Ask about ${companyFocus}` : headline}
        </h1>

        {renderPillComposer(
          `Ask anything about ${ticker.replace(/\.(NS|BO)$/i, "")}, filings, or valuations...`
        )}

        {/* Dynamically rotated suggested queries on each page refresh */}
        <div className="mt-5 w-full space-y-1.5 pl-2">
          {visibleSuggestions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setMode(item.mode);
                  handleSubmit(item.label, item.mode);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs text-[#94A3B8] transition hover:bg-white/[0.04] hover:text-[#F1F5F9]"
              >
                <Icon className="h-4 w-4 shrink-0 text-[#94A3B8]" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // ACTIVE UNIFIED CHAT STATE
  const handleCopy = (id: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
  };

  const renderActionBar = (id: string, copyText: string, onRegenerate?: () => void) => {
    const fb = feedbackMap[id];
    return (
      <div className="mt-2.5 flex items-center gap-1 text-[#94A3B8]">
        <button
          type="button"
          onClick={() => handleCopy(id, copyText)}
          title="Copy response"
          className="rounded-lg p-1.5 transition hover:bg-white/[0.06] hover:text-[#F1F5F9]"
        >
          {copiedId === id ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() =>
            setFeedbackMap((prev) => ({ ...prev, [id]: fb === "up" ? null : "up" }))
          }
          title="Helpful"
          className={`rounded-lg p-1.5 transition hover:bg-white/[0.06] ${
            fb === "up" ? "text-emerald-400" : "hover:text-[#F1F5F9]"
          }`}
        >
          <ThumbsUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() =>
            setFeedbackMap((prev) => ({ ...prev, [id]: fb === "down" ? null : "down" }))
          }
          title="Not helpful"
          className={`rounded-lg p-1.5 transition hover:bg-white/[0.06] ${
            fb === "down" ? "text-rose-400" : "hover:text-[#F1F5F9]"
          }`}
        >
          <ThumbsDown className="h-3.5 w-3.5" />
        </button>
        {onRegenerate && (
          <button
            type="button"
            onClick={onRegenerate}
            title="Regenerate response"
            className="rounded-lg p-1.5 transition hover:bg-white/[0.06] hover:text-[#F1F5F9]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => handleCopy(id, copyText)}
          title="Share response"
          className="rounded-lg p-1.5 transition hover:bg-white/[0.06] hover:text-[#F1F5F9]"
        >
          <Share2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-6.5rem)] max-w-4xl flex-col">
      {isAdmin && liveCitations.length > 0 && (
        <div className="mb-3 flex items-center justify-end">
          <button
            type="button"
            onClick={() => setShowEvidenceDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0F0F0F] px-2.5 py-1 text-xs text-[#19C99A] hover:border-[#19C99A]/50"
          >
            <FileText className="h-3.5 w-3.5" />
            Evidence ({liveCitations.length})
          </button>
        </div>
      )}

      {/* Admin-only compact Evidence Drawer */}
      {isAdmin && showEvidenceDrawer && liveCitations.length > 0 && (
        <div className="mb-3 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-white/[0.08] bg-[#0F0F0F] p-3 text-xs">
          {liveCitations.map((c, idx) => (
            <div key={`${c.citation_id}-${idx}`} className="rounded-lg bg-[#000000] p-2.5">
              <div className="font-mono text-[10px] font-bold text-[#3B82F6]">
                [{c.citation_id}] {c.title} ({c.filing_type} FY{c.fiscal_year})
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-[#94A3B8]">{c.excerpt}</p>
            </div>
          ))}
        </div>
      )}

      {/* Unified Thread */}
      <div ref={scrollRef} className="flex-1 space-y-6 overflow-y-auto pr-1 pb-4">
        {messages.map((message, msgIndex) => {
          const isUser = message.role === "user";
          const textContent = message.parts
            .filter((p): p is { type: "text"; text: string } => p.type === "text")
            .map((p) => p.text)
            .join("");
          const dashboardPart = message.parts.find(
            (p): p is Extract<AlphaLensUIMessage["parts"][number], { type: "data-dashboard" }> =>
              p.type === "data-dashboard"
          );
          const dashboardData: EquityDashboardData | undefined = dashboardPart?.data;

          const isLastAssistant =
            !isUser && msgIndex === messages.length - 1 && isFastBusy;

          const analystSteps: ThinkingStep[] = dashboardData
            ? [
                {
                  id: `${message.id}-cap`,
                  label: "Loaded financial research capabilities",
                  toolCount: 1,
                  detail: `Initialized EquityIQ RAG & DCF valuation tools for ${dashboardData.ticker}`,
                  status: "done",
                },
                {
                  id: `${message.id}-inst`,
                  label: "Finding instruments",
                  toolCount: 1,
                  detail: `Resolved ${dashboardData.company_name} (${dashboardData.ticker}) on NSE/BSE`,
                  status: "done",
                },
                {
                  id: `${message.id}-info`,
                  label: "Gathering financial information",
                  toolCount: 4,
                  detail: `Fetched live market quote, 30-day OHLCV, 5Y DCF fair value (${dashboardData.verdict}), and public filings`,
                  status: isLastAssistant ? "running" : "done",
                },
              ]
            : isLastAssistant
            ? [
                {
                  id: `${message.id}-cap`,
                  label: "Loaded financial research capabilities",
                  toolCount: 1,
                  status: "done",
                },
                {
                  id: `${message.id}-info`,
                  label: "Gathering financial information",
                  toolCount: 2,
                  status: "running",
                },
              ]
            : [];

          const prevUserText =
            !isUser && msgIndex > 0
              ? messages[msgIndex - 1].parts
                  .filter((p): p is { type: "text"; text: string } => p.type === "text")
                  .map((p) => p.text)
                  .join("")
              : "";

          return (
            <div key={message.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
              {isUser ? (
                <div className="max-w-[85%] rounded-2xl border border-white/[0.1] bg-[#111111] px-4 py-2.5 text-sm leading-relaxed text-[#F1F5F9]">
                  <div className="whitespace-pre-wrap">{textContent}</div>
                </div>
              ) : (
                <div className="w-full text-sm leading-relaxed text-[#F1F5F9]">
                  <AgenticThinkingProcess
                    steps={analystSteps}
                    isRunning={isLastAssistant}
                    defaultOpen={isLastAssistant}
                  />
                  {dashboardData && (
                    <div className="animate-eq-fade">
                      <EquityDashboardWidget data={dashboardData} />
                    </div>
                  )}
                  {textContent && (
                    <SmoothRichMarkdown
                      content={textContent}
                      isStreaming={isLastAssistant}
                    />
                  )}
                  {!isLastAssistant &&
                    textContent &&
                    renderActionBar(
                      message.id,
                      textContent,
                      prevUserText ? () => handleSubmit(prevUserText, "fast") : undefined
                    )}
                </div>
              )}
            </div>
          );
        })}

        {/* Instant feedback while waiting for first streamed token */}
        {isFastBusy && messages[messages.length - 1]?.role === "user" && (
          <div className="w-full text-sm leading-relaxed text-[#F1F5F9]">
            <AgenticThinkingProcess
              isRunning={true}
              defaultOpen={true}
              steps={[
                {
                  id: "pending-cap",
                  label: "Loaded financial research capabilities",
                  toolCount: 1,
                  status: "done",
                },
                {
                  id: "pending-inst",
                  label: "Finding instruments",
                  toolCount: 1,
                  status: "done",
                },
                {
                  id: "pending-info",
                  label: "Gathering financial information",
                  toolCount: 4,
                  status: "running",
                },
              ]}
            />
          </div>
        )}

        {/* Deep Multi-Agent Research Items in the Same Chat */}
        {deepItems.map((item) => {
          const deepSteps: ThinkingStep[] = item.trace.map((t, idx) => ({
            id: `${item.id}-trace-${idx}`,
            label: `${t.agent}`,
            toolCount: 1,
            detail: `${t.summary || "Completed analysis"} (${t.duration_ms}ms)`,
            status: "done",
          }));

          if (item.isRunning) {
            deepSteps.push({
              id: `${item.id}-running`,
              label: "Gathering financial information & synthesizing memo",
              toolCount: Math.max(1, item.trace.length),
              detail: "Supervisor coordinating specialist financial, valuation & verification agents",
              status: "running",
            });
          }

          return (
            <div key={item.id} className="space-y-4">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl border border-white/[0.1] bg-[#111111] px-4 py-2.5 text-sm text-[#F1F5F9]">
                  {item.query}
                </div>
              </div>

              <div className="w-full">
                <AgenticThinkingProcess
                  steps={deepSteps}
                  isRunning={item.isRunning}
                  defaultOpen={item.isRunning}
                />

                {item.error && (
                  <div className="text-xs text-[#F87171]">{item.error}</div>
                )}

                {item.result && (
                  <div className="animate-eq-fade">
                    <InvestmentMemo
                      memo={item.result.memo}
                      evaluation={item.result.evaluation}
                      llmProvider={item.result.llm_provider}
                      llmModel={item.result.llm_model}
                      totalDurationMs={item.result.total_duration_ms}
                      research={item.result}
                    />
                    {renderActionBar(
                      item.id,
                      item.result.memo.executive_summary,
                      () => handleSubmit(item.query, "deep")
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2">
        {renderPillComposer(
          "Ask a follow-up or switch to Senior Analyst...",
          "up"
        )}
      </div>
    </div>
  );
}

