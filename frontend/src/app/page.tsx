"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import {
  AgentTraceEvent,
  AuthUser,
  DocumentSummary,
  HealthStatus,
  MarketSnapshot,
  ResearchResponse,
  fetchDocuments,
  fetchHealth,
  fetchMarketSnapshot,
  getStoredAuth,
  streamResearch,
} from "@/lib/api";
import { Sidebar, NavSection } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { LoginModal } from "@/components/LoginModal";
import { UnifiedResearchChat } from "@/components/screens/UnifiedResearchChat";
import { KnowledgeBaseScreen } from "@/components/screens/KnowledgeBaseScreen";
import { CompanyIntelligenceScreen } from "@/components/screens/CompanyIntelligenceScreen";
import { QuantitativeAnalyticsScreen } from "@/components/screens/QuantitativeAnalyticsScreen";
import { ReportStudioScreen } from "@/components/screens/ReportStudioScreen";
import {
  ResearchHistoryScreen,
  ResearchSessionItem,
} from "@/components/screens/ResearchHistoryScreen";
import { SystemObservabilityScreen } from "@/components/screens/SystemObservabilityScreen";
import { StockScreenerView } from "@/components/StockScreenerView";

const RECENT_COMPANIES = ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "TATAMOTORS.NS", "SBIN.NS"];
const HISTORY_STORAGE_KEY = "equityiq_research_history_v1";

const DEFAULT_SESSIONS: ResearchSessionItem[] = [
  {
    id: "seed-1",
    type: "RAG Copilot",
    ticker: "RELIANCE.NS",
    query: "Analyze Reliance Industries' financial performance over five years.",
    time: "Sample",
  },
  {
    id: "seed-2",
    type: "12-Agent Workflow",
    ticker: "TCS.NS",
    query: "Full 12-agent institutional analysis of TCS GenAI TCV & margins.",
    time: "Sample",
  },
];

export default function EquityIQApp() {
  const [activeNav, setActiveNav] = useState<NavSection>("home");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [ticker, setTicker] = useState("RELIANCE.NS");
  const [exchange, setExchange] = useState<"NSE" | "BSE">("NSE");
  const [chatSeedPrompt, setChatSeedPrompt] = useState<string | undefined>(undefined);
  const [chatSeedMode, setChatSeedMode] = useState<"fast" | "deep">("fast");
  const [chatSessionKey, setChatSessionKey] = useState(0);
  const [chatCompanyFocus, setChatCompanyFocus] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [trace, setTrace] = useState<AgentTraceEvent[]>([]);
  const [research, setResearch] = useState<ResearchResponse | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ResearchSessionItem[]>(DEFAULT_SESSIONS);
  const [authUser, setAuthUser] = useState<AuthUser>({
    email: "analyst@equityiq.ai",
    name: "Aarav Sharma (Analyst)",
    role: "analyst",
  });
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isAuthRequired, setIsAuthRequired] = useState(false);

  const getUserHistoryKey = (email: string) =>
    `${HISTORY_STORAGE_KEY}_${email.trim().toLowerCase()}`;

  const loadUserSessions = (email: string): ResearchSessionItem[] => {
    try {
      const raw =
        localStorage.getItem(getUserHistoryKey(email)) ||
        localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SESSIONS;
  };

  useEffect(() => {
    const stored = getStoredAuth();
    setAuthUser(stored.user);
    setSessions(loadUserSessions(stored.user.email));
    if (!stored.token) {
      setIsAuthRequired(true);
      setIsAuthOpen(true);
    }
  }, []);

  const recordSession = (type: "RAG Copilot" | "12-Agent Workflow", query: string, sym: string) => {
    const entry: ResearchSessionItem = {
      id: `${Date.now()}`,
      type,
      ticker: sym.toUpperCase(),
      query,
      time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
    };
    setSessions((prev) => {
      const next = [entry, ...prev.filter((p) => p.query !== query)].slice(0, 25);
      try {
        localStorage.setItem(getUserHistoryKey(authUser.email), JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadInitial = async (selectedTicker: string) => {
    const [h, d, m] = await Promise.all([
      fetchHealth().catch(() => null),
      fetchDocuments().catch(() => []),
      fetchMarketSnapshot(selectedTicker).catch(() => null),
    ]);
    if (h) setHealth(h);
    setDocuments(d);
    if (m) setMarket(m);
  };

  useEffect(() => {
    loadInitial(ticker);
  }, []);

  const handleSelectTicker = async (t: string) => {
    const clean = t.toUpperCase().trim();
    setTicker(clean);
    setMarket(null);
    try {
      const m = await fetchMarketSnapshot(clean);
      setMarket(m);
    } catch {
      setErrorBanner(`Unable to load market snapshot for ${clean}.`);
    }
  };

  const handleExchangeChange = (ex: "NSE" | "BSE") => {
    setExchange(ex);
    const base = ticker.replace(".NS", "").replace(".BO", "");
    handleSelectTicker(`${base}.${ex === "NSE" ? "NS" : "BO"}`);
  };

  const triggerAgentWorkflow = async (promptText: string, targetTicker?: string) => {
    const t = (targetTicker || ticker).toUpperCase().trim();
    if (targetTicker) await handleSelectTicker(t);
    setIsRunning(true);
    setErrorBanner(null);
    setTrace([]);
    setResearch(null);
    recordSession("12-Agent Workflow", promptText, t);

    await streamResearch(
      {
        ticker: t,
        query: promptText,
        include_live_market: true,
        top_k_rag: 6,
      },
      {
        onStep: (stepEvent) => setTrace((prev) => [...prev, stepEvent]),
        onComplete: (result) => {
          setResearch(result);
          if (result.market_snapshot) setMarket(result.market_snapshot);
          setIsRunning(false);
        },
        onError: (msg) => {
          setErrorBanner(`Workflow failed: ${msg}`);
          setIsRunning(false);
        },
      }
    );
  };

  const openChatWithPrompt = (
    promptText: string,
    targetTicker?: string,
    mode: "fast" | "deep" = "fast"
  ) => {
    if (targetTicker) handleSelectTicker(targetTicker);
    setChatSeedMode(mode);
    const trimmed = promptText.trim();
    setChatSeedPrompt(trimmed ? trimmed : undefined);
    if (!trimmed && targetTicker) {
      const label =
        market?.ticker === targetTicker ? market.company_name : targetTicker;
      setChatCompanyFocus(label);
    } else {
      setChatCompanyFocus(null);
    }
    setChatSessionKey((k) => k + 1);
    setActiveNav("home");
  };

  const renderScreen = () => {
    switch (activeNav) {
      case "home":
        return (
          <UnifiedResearchChat
            key={chatSessionKey}
            ticker={ticker}
            userRole={authUser.role}
            initialPrompt={chatSeedPrompt}
            initialMode={chatSeedMode}
            companyFocus={chatCompanyFocus}
            onRecordQuery={(q, sym, m) =>
              recordSession(m === "deep" ? "12-Agent Workflow" : "RAG Copilot", q, sym)
            }
          />
        );

      case "history":
        return (
          <ResearchHistoryScreen
            sessions={sessions}
            onReopenSession={(q, sym, type) =>
              openChatWithPrompt(q, sym, type === "12-Agent Workflow" ? "deep" : "fast")
            }
            onClearHistory={() => {
              setSessions([]);
              localStorage.removeItem(getUserHistoryKey(authUser.email));
              localStorage.removeItem(HISTORY_STORAGE_KEY);
            }}
          />
        );

      case "documents":
        return (
          <KnowledgeBaseScreen
            health={health}
            documents={documents}
            activeTicker={ticker}
            onRefresh={() => loadInitial(ticker)}
          />
        );

      case "company":
        return (
          <CompanyIntelligenceScreen
            ticker={ticker}
            snapshot={market}
            documents={documents}
            financialMetrics={research?.ticker === ticker ? research.financial_metrics : undefined}
            onAskAI={(q, sym) => openChatWithPrompt(q, sym, "fast")}
          />
        );

      case "quant":
        return (
          <QuantitativeAnalyticsScreen
            ticker={ticker}
            snapshot={market}
            financialMetrics={research?.ticker === ticker ? research.financial_metrics : undefined}
          />
        );

      case "reports":
        return (
          <ReportStudioScreen
            ticker={ticker}
            research={research}
            isRunning={isRunning}
            onGenerate={(p) => triggerAgentWorkflow(p)}
          />
        );

      case "comparisons":
        return (
          <StockScreenerView
            onSelectAndAnalyze={(selected) => {
              handleSelectTicker(selected);
              setActiveNav("company");
            }}
          />
        );

      case "monitoring":
        return <SystemObservabilityScreen health={health} />;

      default:
        return null;
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#000000] text-[#F1F5F9]">
      <Sidebar
        active={activeNav}
        collapsed={sidebarCollapsed}
        onSelect={(sec) => {
          if (sec === "home") {
            setChatCompanyFocus(null);
            setChatSeedPrompt(undefined);
          }
          setActiveNav(sec);
        }}
        onNewChat={() => {
          setChatCompanyFocus(null);
          setChatSeedPrompt(undefined);
          setChatSeedMode("fast");
          setChatSessionKey((k) => k + 1);
          setActiveNav("home");
        }}
        sessions={sessions}
        onSelectSession={(s) =>
          openChatWithPrompt(
            s.query,
            s.ticker,
            s.type === "12-Agent Workflow" ? "deep" : "fast"
          )
        }
        userRole={authUser.role}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          ticker={ticker}
          exchange={exchange}
          onExchangeChange={handleExchangeChange}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          user={authUser}
          onOpenAuth={() => setIsAuthOpen(true)}
          onSelectTicker={(t) => {
            handleSelectTicker(t);
            if (activeNav === "home") setActiveNav("company");
          }}
        />

        <main className="flex-1 overflow-y-auto p-5 sm:p-6">
          {errorBanner && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-[#F87171]/40 bg-[#F87171]/10 px-4 py-2.5 text-xs text-[#F87171]">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {errorBanner}
              </span>
              <button type="button" onClick={() => setErrorBanner(null)} className="hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {renderScreen()}
        </main>
      </div>

      <LoginModal
        isOpen={isAuthOpen}
        currentUser={authUser}
        required={isAuthRequired}
        onClose={() => {
          if (!isAuthRequired) setIsAuthOpen(false);
        }}
        onAuthenticated={(u) => {
          setAuthUser(u);
          setIsAuthRequired(false);
          setIsAuthOpen(false);
          setSessions(loadUserSessions(u.email));
          if (u.role === "analyst" && (activeNav === "documents" || activeNav === "monitoring")) {
            setActiveNav("home");
          }
          loadInitial(ticker);
        }}
      />
    </div>
  );
}
