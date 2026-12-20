export interface PriceBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma_20?: number | null;
  sma_50?: number | null;
}

export interface TechnicalIndicators {
  rsi_14?: number | null;
  macd?: number | null;
  macd_signal?: number | null;
  sma_20?: number | null;
  sma_50?: number | null;
  sma_200?: number | null;
  volatility_30d_pct?: number | null;
  bollinger_upper?: number | null;
  bollinger_lower?: number | null;
  trend_signal: string;
}

export interface MarketSnapshot {
  ticker: string;
  company_name: string;
  sector: string;
  currency: string;
  price: number;
  change: number;
  change_pct: number;
  market_cap?: number | null;
  pe_ratio?: number | null;
  forward_pe?: number | null;
  price_to_sales?: number | null;
  revenue_growth_yoy?: number | null;
  profit_margin?: number | null;
  week_52_high?: number | null;
  week_52_low?: number | null;
  technicals: TechnicalIndicators;
  history: PriceBar[];
  data_source: string;
}

export interface Citation {
  citation_id: string;
  chunk_id: string;
  title: string;
  ticker: string;
  filing_type: string;
  fiscal_year: number;
  section: string;
  excerpt: string;
  dense_score: number;
  bm25_score: number;
  rrf_score: number;
  rerank_score: number;
}

export interface AgentTraceEvent {
  step: number;
  agent: string;
  status: "started" | "completed" | "error";
  summary: string;
  duration_ms: number;
  details: Record<string, unknown>;
}

export interface EvaluationMetrics {
  citation_coverage: number;
  faithfulness_score: number;
  retrieval_precision_proxy: number;
  verified_claims: number;
  total_claims: number;
  notes: string;
}

export interface InvestmentMemo {
  ticker: string;
  company_name: string;
  rating: "STRONG BUY" | "BUY" | "HOLD" | "UNDERPERFORM" | "SELL";
  conviction: "HIGH" | "MEDIUM" | "LOW";
  executive_summary: string;
  bull_case: string[];
  bear_case: string[];
  fundamental_analysis: string;
  technical_analysis: string;
  risk_assessment: string;
  catalysts: string[];
}

export interface ResearchResponse {
  request_id: string;
  ticker: string;
  query: string;
  llm_provider: string;
  llm_model: string;
  memo: InvestmentMemo;
  citations: Citation[];
  market_snapshot: MarketSnapshot | null;
  trace: AgentTraceEvent[];
  evaluation: EvaluationMetrics;
  total_duration_ms: number;
  financial_metrics?: Record<string, any>;
  market_intel?: Record<string, any>;
  news_events?: Array<{ headline: string; event_type: string; pub_date?: string }>;
  valuation?: Record<string, any>;
  portfolio_analysis?: Record<string, any>;
  earnings_summary?: string;
  screening_results?: { sql_executed?: string; match_count?: number; peers?: Array<Record<string, any>> };
  verification_report?: {
    status?: string;
    numerical_checks_passed?: string;
    freshness_summary?: string;
    contradictions?: string[];
  };
  pdf_url?: string | null;
  selected_agents?: string[];
  supervisor_rationale?: string;
}

export interface DocumentSummary {
  doc_id: string;
  title: string;
  ticker: string;
  filing_type: string;
  fiscal_year: number;
  fiscal_quarter: string;
  chunk_count: number;
  published_at: string;
}

export interface HealthStatus {
  status: string;
  app: string;
  environment: string;
  llm_provider: string;
  llm_model: string;
  embedding_provider: string;
  indexed_chunks: number;
  indexed_documents: number;
}

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? ""
    : "http://localhost:8001");

export type UserRole = "admin" | "analyst";

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
}

const TOKEN_KEY = "equityiq_auth_token";
const USER_KEY = "equityiq_auth_user";

export function getStoredAuth(): { token: string | null; user: AuthUser } {
  if (typeof window === "undefined") {
    return { token: null, user: { email: "analyst@equityiq.ai", name: "Aarav Sharma (Analyst)", role: "analyst" } };
  }
  let token = localStorage.getItem(TOKEN_KEY);
  if (token && isTokenExpired(token)) {
    localStorage.removeItem(TOKEN_KEY);
    token = null;
  }
  const rawUser = localStorage.getItem(USER_KEY);
  if (rawUser) {
    try {
      return { token, user: JSON.parse(rawUser) };
    } catch {
      // ignore
    }
  }
  return { token, user: { email: "analyst@equityiq.ai", name: "Aarav Sharma (Analyst)", role: "analyst" } };
}

export function saveStoredAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function isTokenExpired(token: string): boolean {
  try {
    const [raw] = token.split(".");
    if (!raw) return true;
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "="));
    const payload = JSON.parse(json);
    return typeof payload.exp === "number" && payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return {};
  if (isTokenExpired(token)) {
    localStorage.removeItem(TOKEN_KEY);
    return {};
  }
  return { Authorization: `Bearer ${token}` };
}

export async function loginUser(email: string, password: string): Promise<{ access_token: string; user: AuthUser }> {
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error("Invalid credentials");
  const data = await res.json();
  saveStoredAuth(data.access_token, data.user);
  return data;
}

export async function fetchAuditLogs(): Promise<Array<Record<string, any>>> {
  const res = await fetch(`${API_BASE}/api/v1/audit`, {
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data.events || [];
}

export interface IndianStockResult {
  symbol: string;
  ticker: string;
  bse_ticker?: string;
  name: string;
  exchange: string;
  sector: string;
  market_cap_cr?: number | null;
}

export type UniverseSortOption = "alpha_asc" | "alpha_desc" | "mcap_desc" | "mcap_asc";

export interface IndianUniverseSearchResponse {
  total_universe: number;
  exchange: string;
  sort?: string;
  results: IndianStockResult[];
}

export async function searchIndianUniverse(
  q: string,
  exchange: "ALL" | "NSE" | "BSE" = "NSE",
  limit = 15,
  sort: UniverseSortOption = "alpha_asc"
): Promise<IndianUniverseSearchResponse> {
  const params = new URLSearchParams({ q, exchange, limit: String(limit), sort });
  const res = await fetch(`${API_BASE}/api/v1/market/universe/search?${params.toString()}`);
  if (!res.ok) throw new Error("Failed to search NSE/BSE universe");
  return res.json();
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw new Error("Backend health check failed");
  return res.json();
}

export async function fetchMarketSnapshot(ticker: string): Promise<MarketSnapshot> {
  const res = await fetch(`${API_BASE}/api/v1/market/${encodeURIComponent(ticker)}`);
  if (!res.ok) throw new Error(`Failed to fetch market data for ${ticker}`);
  return res.json();
}

export async function fetchDocuments(): Promise<DocumentSummary[]> {
  const res = await fetch(`${API_BASE}/api/v1/documents`, {
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) throw new Error("Failed to fetch indexed documents");
  return res.json();
}

export async function syncIndianLiveFilings(
  ticker: string,
  limit = 3
): Promise<{
  ticker: string;
  company_name: string;
  synced_documents: number;
  sources_used: string[];
  documents: DocumentSummary[];
}> {
  const res = await fetch(
    `${API_BASE}/api/v1/documents/sync/india/${encodeURIComponent(ticker)}?limit=${limit}`,
    { method: "POST", headers: { ...getAuthHeaders() } }
  );
  if (!res.ok) throw new Error(`Failed to sync live filings for ${ticker}`);
  return res.json();
}

export async function ingestDocument(payload: {
  title: string;
  content: string;
  metadata: {
    ticker: string;
    company_name: string;
    filing_type: string;
    fiscal_year: number;
    fiscal_quarter: string;
    section: string;
    access_level?: "public" | "confidential";
  };
}): Promise<DocumentSummary> {
  const res = await fetch(`${API_BASE}/api/v1/documents/ingest`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to ingest document");
  return res.json();
}

export async function streamResearch(
  payload: {
    ticker: string;
    query: string;
    include_live_market?: boolean;
    top_k_rag?: number;
  },
  callbacks: {
    onStep: (trace: AgentTraceEvent) => void;
    onComplete: (result: ResearchResponse) => void;
    onError: (err: string) => void;
  }
): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/research/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify({
        ticker: payload.ticker,
        query: payload.query,
        include_live_market: payload.include_live_market ?? true,
        top_k_rag: payload.top_k_rag ?? 6,
      }),
    });

    if (!res.ok || !res.body) {
      let detail = `Research stream error (${res.status})`;
      try {
        const errJson = await res.json();
        if (errJson?.detail) detail = errJson.detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      }

      const events = buffer.split("\n\n");
      buffer = done ? "" : (events.pop() || "");

      for (const rawEvent of events) {
        if (!rawEvent.trim()) continue;
        const lines = rawEvent.split("\n");
        let eventName = "message";
        let dataLine = "";
        for (const line of lines) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLine += line.slice(5).trim();
          }
        }
        if (!dataLine) continue;
        const parsed = JSON.parse(dataLine);
        if (eventName === "agent_step" && parsed.trace) {
          callbacks.onStep(parsed.trace);
        } else if (eventName === "completed") {
          callbacks.onComplete(parsed as ResearchResponse);
        }
      }
      if (done) break;
    }
  } catch (err) {
    callbacks.onError(err instanceof Error ? err.message : "Unknown streaming error");
  }
}

