"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Minus,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { API_BASE, getAuthHeaders } from "@/lib/api";

export interface EquityHistoryPoint {
  date: string;
  close: number;
  sma_20?: number | null;
  volume?: number;
}

export interface ComparisonItem {
  ticker: string;
  company_name: string;
  sector?: string;
  current_price: number;
  change_pct: number;
  pe_ratio?: number | null;
  ev_to_ebitda?: number | null;
  revenue_growth_pct?: number | null;
  profit_margin_pct?: number | null;
  roe_pct?: number | null;
  debt_to_equity?: number | null;
  target_price?: number | null;
  upside_pct?: number | null;
  verdict: string;
}

export interface EquityDashboardData {
  focus?: "risk" | "chart" | "fundamentals" | "valuation" | "comparison";
  ticker: string;
  company_name: string;
  sector?: string;
  currency?: string;
  current_price: number;
  change: number;
  change_pct: number;
  target_price?: number | null;
  upside_pct?: number | null;
  verdict: string;
  conviction?: string;
  beginner_summary?: string;
  week_52_low?: number | null;
  week_52_high?: number | null;
  pe_ratio?: number | null;
  forward_pe?: number | null;
  ev_to_ebitda?: number | null;
  revenue_growth_pct?: number | null;
  profit_margin_pct?: number | null;
  roe_pct?: number | null;
  debt_to_equity?: number | null;
  rsi_14?: number | null;
  trend_signal?: string;
  volatility_30d_pct?: number | null;
  history?: EquityHistoryPoint[];
  comparison?: ComparisonItem[];
}

const VERDICT_THEME: Record<
  string,
  { badge: string; glow: string; accent: string; label: string }
> = {
  "STRONG BUY": {
    badge: "border-emerald-500/50 bg-emerald-500/20 text-emerald-300",
    glow: "border-emerald-500/25",
    accent: "text-emerald-400",
    label: "Strong Buy",
  },
  BUY: {
    badge: "border-emerald-500/40 bg-emerald-500/15 text-emerald-400",
    glow: "border-emerald-500/20",
    accent: "text-emerald-400",
    label: "Buy",
  },
  HOLD: {
    badge: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    glow: "border-amber-500/20",
    accent: "text-amber-300",
    label: "Hold",
  },
  UNDERPERFORM: {
    badge: "border-rose-500/40 bg-rose-500/15 text-rose-400",
    glow: "border-rose-500/20",
    accent: "text-rose-400",
    label: "Underperform",
  },
  SELL: {
    badge: "border-rose-500/50 bg-rose-500/20 text-rose-300",
    glow: "border-rose-500/25",
    accent: "text-rose-400",
    label: "Sell",
  },
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function BeginnerTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        className="text-[#94A3B8]/70 transition hover:text-[#F1F5F9]"
        aria-label="Metric explanation"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span className="absolute bottom-full left-1/2 z-30 mb-1.5 w-52 -translate-x-1/2 rounded-lg border border-white/[0.12] bg-[#000000] px-2.5 py-1.5 text-[11px] font-normal leading-snug text-[#F1F5F9] shadow-2xl">
          {text}
        </span>
      )}
    </span>
  );
}

export function EquityDashboardWidget({ data }: { data: EquityDashboardData }) {
  const focus = data.focus || "valuation";
  const [activeTab, setActiveTab] = useState<"overview" | "chart" | "health">(
    focus === "chart" ? "chart" : focus === "risk" ? "health" : "overview"
  );
  const [showSma, setShowSma] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showSensitivity, setShowSensitivity] = useState(false);
  const [wacc, setWacc] = useState(11.5);
  const [terminalGrowth, setTerminalGrowth] = useState(4.5);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [barsReady, setBarsReady] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setBarsReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const currencySymbol = data.currency === "USD" ? "$" : "₹";
  const verdictText = data.verdict || "HOLD";
  const theme = VERDICT_THEME[verdictText] || VERDICT_THEME.HOLD;
  const currentPrice =
    typeof data.current_price === "number" && !Number.isNaN(data.current_price)
      ? data.current_price
      : null;
  const changePct =
    typeof data.change_pct === "number" && !Number.isNaN(data.change_pct)
      ? data.change_pct
      : 0;
  const upside =
    typeof data.upside_pct === "number" && !Number.isNaN(data.upside_pct)
      ? data.upside_pct
      : 0;
  const isPositiveChange = changePct >= 0;

  const VerdictIcon =
    verdictText.includes("BUY")
      ? TrendingUp
      : verdictText.includes("SELL") || verdictText === "UNDERPERFORM"
      ? TrendingDown
      : Minus;

  // 52-week + Target Range calculation
  const rangeCalc = useMemo(() => {
    const basePrice = currentPrice ?? 100;
    const low = data.week_52_low ?? basePrice * 0.82;
    const high = data.week_52_high ?? basePrice * 1.18;
    const target = data.target_price ?? basePrice;
    const spanMin = Math.min(low, basePrice, target) * 0.98;
    const spanMax = Math.max(high, basePrice, target) * 1.02;
    const span = Math.max(1, spanMax - spanMin);
    return {
      low,
      high,
      currentPct: clamp(((basePrice - spanMin) / span) * 100, 3, 97),
      targetPct: clamp(((target - spanMin) / span) * 100, 3, 97),
      lowPct: clamp(((low - spanMin) / span) * 100, 2, 95),
      highPct: clamp(((high - spanMin) / span) * 100, 5, 98),
    };
  }, [data, currentPrice]);

  // Interactive SVG Chart geometry
  const history = data.history || [];
  const chartGeom = useMemo(() => {
    if (history.length < 2) return null;
    const W = 560;
    const H = 150;
    const padX = 10;
    const padY = 14;

    const prices = history.flatMap((h) =>
      h.sma_20 != null && showSma ? [h.close, h.sma_20] : [h.close]
    );
    const minP = Math.min(...prices);
    const maxP = Math.max(...prices);
    const pSpan = Math.max(0.01, maxP - minP);

    const maxVol = Math.max(1, ...history.map((h) => h.volume || 0));

    const toX = (i: number) =>
      padX + (i / (history.length - 1)) * (W - padX * 2);
    const toY = (p: number) =>
      padY + (1 - (p - minP) / pSpan) * (H - padY * 2 - 22);

    const linePts = history.map((h, i) => `${toX(i)},${toY(h.close)}`).join(" ");
    const areaPts = `${toX(0)},${H - 22} ${linePts} ${toX(
      history.length - 1
    )},${H - 22}`;

    const smaPts = history
      .map((h, i) => (h.sma_20 != null ? `${toX(i)},${toY(h.sma_20)}` : null))
      .filter(Boolean)
      .join(" ");

    const isUpTrend = history[history.length - 1].close >= history[0].close;

    return {
      W,
      H,
      minP,
      maxP,
      maxVol,
      toX,
      toY,
      linePts,
      areaPts,
      smaPts,
      isUpTrend,
    };
  }, [history, showSma]);

  const hoveredPoint =
    hoverIdx !== null && history[hoverIdx] ? history[hoverIdx] : null;

  const rsi = data.rsi_14 ?? 50;
  const rsiLabel =
    rsi >= 70 ? "Overbought" : rsi <= 30 ? "Oversold" : "Healthy Zone";
  const rsiColor =
    rsi >= 70
      ? "text-rose-400"
      : rsi <= 30
      ? "text-emerald-400"
      : "text-cyan-400";

  const vol = data.volatility_30d_pct ?? 22;
  const riskTier =
    vol >= 35
      ? { label: "High Volatility", color: "text-rose-400", pct: 85 }
      : vol >= 22
      ? { label: "Moderate Risk", color: "text-amber-300", pct: 55 }
      : { label: "Low Volatility", color: "text-emerald-400", pct: 28 };

  // Interactive DCF sensitivity adjustment relative to baseline WACC 11.5% & g 4.5%
  const baseSpread = 11.5 - 4.5; // 7.0%
  const liveSpread = Math.max(2.0, wacc - terminalGrowth);
  const sensitivityFactor = baseSpread / liveSpread;
  const adjustedTarget =
    data.target_price != null
      ? Number((data.target_price * (0.4 + 0.6 * sensitivityFactor)).toFixed(2))
      : null;
  const adjustedUpside =
    adjustedTarget != null && currentPrice != null && currentPrice > 0
      ? Number((((adjustedTarget - currentPrice) / currentPrice) * 100).toFixed(1))
      : upside;

  const handleExportCsv = () => {
    const rows: string[][] = [];
    if (focus === "comparison" && data.comparison?.length) {
      rows.push([
        "Ticker",
        "Company",
        "Sector",
        "Current Price",
        "Target Price",
        "Upside %",
        "Verdict",
        "P/E",
        "EV/EBITDA",
        "Sales Growth %",
        "Profit Margin %",
        "ROE %",
        "Debt/Equity",
      ]);
      for (const c of data.comparison) {
        rows.push([
          c.ticker,
          `"${c.company_name}"`,
          `"${c.sector || ""}"`,
          String(c.current_price),
          String(c.target_price ?? ""),
          String(c.upside_pct ?? ""),
          c.verdict,
          String(c.pe_ratio ?? ""),
          String(c.ev_to_ebitda ?? ""),
          String(c.revenue_growth_pct ?? ""),
          String(c.profit_margin_pct ?? ""),
          String(c.roe_pct ?? ""),
          String(c.debt_to_equity ?? ""),
        ]);
      }
    } else {
      rows.push(["Metric", "Value"]);
      rows.push(["Ticker", data.ticker]);
      rows.push(["Company", `"${data.company_name}"`]);
      rows.push(["Verdict", verdictText]);
      rows.push(["Current Price", String(currentPrice ?? "")]);
      rows.push(["Target Price (DCF)", String(adjustedTarget ?? "")]);
      rows.push(["Upside %", String(adjustedUpside)]);
      rows.push(["P/E Ratio", String(data.pe_ratio ?? "")]);
      rows.push(["Sales Growth %", String(data.revenue_growth_pct ?? "")]);
      rows.push(["Profit Margin %", String(data.profit_margin_pct ?? "")]);
      rows.push(["ROE %", String(data.roe_pct ?? "")]);
      rows.push(["Debt/Equity", String(data.debt_to_equity ?? "")]);
      rows.push(["RSI-14", String(data.rsi_14 ?? "")]);
    }
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.ticker}_WarrenGPT_Model.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const resp = await fetch(`${API_BASE}/api/v1/chat/export-pdf`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          title: `${data.company_name} (${data.ticker}) — WarrenGPT Research Brief`,
          ticker: data.ticker,
          summary:
            data.beginner_summary ||
            `Verdict: ${verdictText}. Current Price: INR ${currentPrice ?? "N/A"}.`,
          verdict: verdictText,
          current_price: currentPrice,
          target_price: adjustedTarget,
          upside_pct: adjustedUpside,
        }),
      });
      if (!resp.ok) return;
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${data.ticker}_WarrenGPT_Brief.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingPdf(false);
    }
  };

  if (focus === "comparison" && data.comparison && data.comparison.length >= 2) {
    const items = data.comparison;
    const best = [...items].sort(
      (a, b) => (b.upside_pct ?? -999) - (a.upside_pct ?? -999)
    )[0];
    return (
      <div className="mb-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#080808] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B82F6]">
              Side-by-Side Peer Comparison
            </span>
            <h3 className="mt-0.5 text-sm font-bold text-[#F1F5F9]">
              {items.map((i) => i.ticker.replace(".NS", "")).join(" vs ")}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
              Top Pick: {best.ticker.replace(".NS", "")} (
              {(best.upside_pct ?? 0) >= 0 ? "+" : ""}
              {(best.upside_pct ?? 0).toFixed(1)}%)
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#121212] px-2.5 py-1 text-[11px] text-[#CBD5E1] hover:bg-white/[0.08]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
              Excel/CSV
            </button>
          </div>
        </div>

        {/* Comparison Table */}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[11px] text-[#94A3B8]">
                <th className="py-2 pr-3 font-medium">Company</th>
                <th className="py-2 px-2 font-medium">Price</th>
                <th className="py-2 px-2 font-medium">Target</th>
                <th className="py-2 px-2 font-medium">Upside</th>
                <th className="py-2 px-2 font-medium">P/E</th>
                <th className="py-2 px-2 font-medium">ROE</th>
                <th className="py-2 pl-2 font-medium">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {items.map((row) => {
                const up = row.upside_pct ?? 0;
                const badge = VERDICT_THEME[row.verdict]?.badge || VERDICT_THEME.HOLD.badge;
                return (
                  <tr key={row.ticker} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3">
                      <div className="font-mono font-bold text-[#F1F5F9]">
                        {row.ticker.replace(".NS", "")}
                      </div>
                      <div className="max-w-[140px] truncate text-[10px] text-[#94A3B8]">
                        {row.company_name}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[#F1F5F9]">
                      ₹{row.current_price.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[#93C5FD]">
                      {row.target_price != null ? `₹${row.target_price.toFixed(1)}` : "N/A"}
                    </td>
                    <td
                      className={`py-2.5 px-2 font-mono font-bold ${
                        up >= 0 ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {up >= 0 ? "+" : ""}
                      {up.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[#CBD5E1]">
                      {row.pe_ratio != null ? `${row.pe_ratio.toFixed(1)}x` : "N/A"}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-emerald-400">
                      {row.roe_pct != null ? `${row.roe_pct.toFixed(1)}%` : "N/A"}
                    </td>
                    <td className="py-2.5 pl-2">
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge}`}>
                        {row.verdict}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (focus === "risk") {
    return (
      <div className="mb-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#080808] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#3B82F6]">
                {data.ticker}
              </span>
              {data.sector && (
                <span className="rounded-full border border-white/[0.08] bg-[#141414] px-2 py-0.5 text-[10px] text-[#94A3B8]">
                  {data.sector}
                </span>
              )}
            </div>
            <h3 className="mt-0.5 text-sm font-bold text-[#F1F5F9]">
              {data.company_name} — Risk &amp; Leverage Snapshot
            </h3>
          </div>
          <span
            className={`rounded-xl border border-white/[0.1] bg-[#121212] px-3 py-1 font-mono text-xs font-semibold ${riskTier.color}`}
          >
            {riskTier.label}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">30-Day Price Volatility</span>
              <span className={`font-mono font-bold ${riskTier.color}`}>
                {vol.toFixed(1)}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500"
                style={{ width: `${riskTier.pct}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-[#94A3B8]">
              <span>Low</span>
              <span>Moderate</span>
              <span>High</span>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#94A3B8]">Debt / Equity Ratio</span>
              <span className="font-mono font-bold text-[#F1F5F9]">
                {data.debt_to_equity != null
                  ? `${data.debt_to_equity.toFixed(2)}x`
                  : "N/A"}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className={`h-full rounded-full ${
                  (data.debt_to_equity ?? 0) > 1.2
                    ? "bg-rose-400"
                    : "bg-[#19C99A]"
                }`}
                style={{
                  width: `${clamp(((data.debt_to_equity ?? 0.5) / 2.0) * 100, 8, 100)}%`,
                }}
              />
            </div>
            <div className="mt-1 text-[10px] text-[#94A3B8]">
              {(data.debt_to_equity ?? 0) > 1.2
                ? "Elevated financial leverage"
                : "Manageable balance-sheet leverage"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (focus === "fundamentals") {
    return (
      <div className="mb-4 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#080808] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
          <div>
            <span className="font-mono text-xs font-bold text-[#3B82F6]">
              {data.ticker}
            </span>
            <h3 className="mt-0.5 text-sm font-bold text-[#F1F5F9]">
              {data.company_name} — Financial Performance
            </h3>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
            <div className="text-[11px] text-[#94A3B8]">Sales Growth</div>
            <div
              className={`mt-1 font-mono text-base font-bold ${
                (data.revenue_growth_pct ?? 0) >= 0
                  ? "text-emerald-400"
                  : "text-rose-400"
              }`}
            >
              {data.revenue_growth_pct != null
                ? `${data.revenue_growth_pct >= 0 ? "+" : ""}${data.revenue_growth_pct.toFixed(1)}%`
                : "N/A"}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
            <div className="text-[11px] text-[#94A3B8]">Profit Margin</div>
            <div className="mt-1 font-mono text-base font-bold text-[#F1F5F9]">
              {data.profit_margin_pct != null
                ? `${data.profit_margin_pct.toFixed(1)}%`
                : "N/A"}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
            <div className="text-[11px] text-[#94A3B8]">ROE</div>
            <div className="mt-1 font-mono text-base font-bold text-emerald-400">
              {data.roe_pct != null ? `${data.roe_pct.toFixed(1)}%` : "N/A"}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
            <div className="text-[11px] text-[#94A3B8]">Debt / Equity</div>
            <div className="mt-1 font-mono text-base font-bold text-[#F1F5F9]">
              {data.debt_to_equity != null
                ? `${data.debt_to_equity.toFixed(2)}x`
                : "N/A"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mb-4 overflow-hidden rounded-2xl border bg-[#080808] ${theme.glow}`}
    >
      {/* 1. HIGHLIGHTED VERDICT & PRICE TARGET HERO */}
      <div className="border-b border-white/[0.07] bg-gradient-to-b from-white/[0.03] to-transparent p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#3B82F6]">
                {data.ticker}
              </span>
              {data.sector && (
                <span className="rounded-full border border-white/[0.08] bg-[#141414] px-2 py-0.5 text-[10px] text-[#94A3B8]">
                  {data.sector}
                </span>
              )}
            </div>
            <h3 className="mt-0.5 text-base font-bold text-[#F1F5F9]">
              {data.company_name}
            </h3>
          </div>

          {/* Highlighted Buy / Hold / Sell Verdict Pill */}
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold tracking-wide shadow-sm ${theme.badge}`}
            >
              <VerdictIcon className="h-3.5 w-3.5" />
              VERDICT: {data.verdict}
            </span>
            {data.conviction && (
              <span className="rounded-xl border border-white/[0.08] bg-[#121212] px-2.5 py-1.5 text-[11px] font-semibold text-[#94A3B8]">
                {data.conviction} CONVICTION
              </span>
            )}
          </div>
        </div>

        {/* 3 Highlighted Price & Target KPI Tiles */}
        <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div
            className="animate-eq-fade rounded-xl border border-white/[0.07] bg-[#0F0F0F] px-3.5 py-2.5"
            style={{ animationDelay: "60ms" }}
          >
            <div className="text-[11px] text-[#94A3B8]">Current Price</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-lg font-bold text-[#F1F5F9]">
                {currentPrice != null
                  ? `${currencySymbol}${currentPrice.toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`
                  : "N/A"}
              </span>
              <span
                className={`font-mono text-xs font-semibold ${
                  isPositiveChange ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {isPositiveChange ? "+" : ""}
                {changePct.toFixed(2)}%
              </span>
            </div>
          </div>

          <div
            className="animate-eq-fade rounded-xl border border-[#3B82F6]/30 bg-[#3B82F6]/[0.07] px-3.5 py-2.5"
            style={{ animationDelay: "130ms" }}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#93C5FD]">
              <Target className="h-3.5 w-3.5" />
              Estimated Price Target
              <BeginnerTip text="Fair value per share estimated using a 5-year Discounted Cash Flow (DCF) model." />
            </div>
            <div className="mt-0.5 font-mono text-lg font-bold text-white">
              {adjustedTarget != null
                ? `${currencySymbol}${adjustedTarget.toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : "N/A"}
            </div>
          </div>

          <div
            className="animate-eq-fade rounded-xl border border-white/[0.07] bg-[#0F0F0F] px-3.5 py-2.5"
            style={{ animationDelay: "200ms" }}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
              Potential Upside / Downside
              <BeginnerTip text="How much higher or lower the estimated fair value is compared to today's market price." />
            </div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span
                className={`font-mono text-lg font-bold ${
                  adjustedUpside >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {adjustedUpside >= 0 ? "+" : ""}
                {adjustedUpside.toFixed(1)}%
              </span>
              <span className="text-[11px] text-[#94A3B8]">
                {adjustedUpside >= 12
                  ? "Undervalued"
                  : adjustedUpside <= -12
                  ? "Overvalued"
                  : "Near Fair Value"}
              </span>
            </div>
          </div>
        </div>

        {/* Beginner Takeaway One-Liner */}
        {data.beginner_summary && (
          <div
            className="animate-eq-fade mt-3 flex items-start gap-2 rounded-xl border border-white/[0.06] bg-[#111111] px-3 py-2 text-xs text-[#CBD5E1]"
            style={{ animationDelay: "260ms" }}
          >
            <span className="mt-0.5 shrink-0 rounded bg-[#3B82F6]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#60A5FA]">
              Takeaway
            </span>
            <span className="leading-relaxed">{data.beginner_summary}</span>
          </div>
        )}

        {/* Interactive DCF Sensitivity Sliders */}
        {showSensitivity && (
          <div className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-[#3B82F6]/25 bg-[#0D0D0D] p-3 text-xs sm:grid-cols-2">
            <div>
              <div className="flex justify-between text-[11px] text-[#94A3B8]">
                <span>WACC (Discount Rate)</span>
                <span className="font-mono font-bold text-[#F1F5F9]">
                  {wacc.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={9.0}
                max={14.5}
                step={0.5}
                value={wacc}
                onChange={(e) => setWacc(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#3B82F6]"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-[#94A3B8]">
                <span>Terminal Growth Rate</span>
                <span className="font-mono font-bold text-[#F1F5F9]">
                  {terminalGrowth.toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                min={3.0}
                max={6.0}
                step={0.5}
                value={terminalGrowth}
                onChange={(e) => setTerminalGrowth(Number(e.target.value))}
                className="mt-1.5 w-full accent-[#19C99A]"
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. INTERACTIVE DASHBOARD TABS + SENSITIVITY & EXPORTS */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0B0B0B] px-4 py-2">
        <div className="flex items-center gap-1.5">
          {[
            { id: "overview" as const, label: "Overview", icon: BarChart3 },
            { id: "chart" as const, label: "Price Chart", icon: Activity },
            {
              id: "health" as const,
              label: "Health & Risk",
              icon: ShieldAlert,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-white/[0.1] text-white"
                    : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-[#F1F5F9]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSensitivity((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition ${
              showSensitivity
                ? "border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#93C5FD]"
                : "border-white/[0.08] bg-[#121212] text-[#94A3B8] hover:text-white"
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            DCF Sensitivity
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            title="Export Financial Model (Excel / CSV)"
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121212] px-2 py-1 text-[11px] text-[#94A3B8] transition hover:text-emerald-300"
          >
            <FileSpreadsheet className="h-3 w-3" />
            Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            title="Export Institutional PDF Brief"
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121212] px-2 py-1 text-[11px] text-[#94A3B8] transition hover:text-[#60A5FA] disabled:opacity-50"
          >
            <Download className="h-3 w-3" />
            {exportingPdf ? "..." : "PDF"}
          </button>
        </div>
      </div>

      {/* 3. TAB CONTENT */}
      <div key={activeTab} className="animate-eq-fade p-4">
        {activeTab === "overview" && (
          <div className="space-y-4">
            {/* 52-Week Range + Target Marker */}
            <div
              className="animate-eq-fade rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3.5"
              style={{ animationDelay: "300ms" }}
            >
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[#CBD5E1]">
                  52-Week Price Range vs. Target
                  <BeginnerTip text="Shows where today's price sits between its 1-year low and high, plus where the estimated target price lies." />
                </span>
                <span className="font-mono text-[11px] text-[#94A3B8]">
                  {currencySymbol}
                  {rangeCalc.low.toFixed(0)} — {currencySymbol}
                  {rangeCalc.high.toFixed(0)}
                </span>
              </div>

              <div className="relative mt-4 mb-2 h-2 w-full rounded-full bg-white/[0.08]">
                <div
                  className="absolute top-0 h-full rounded-full bg-gradient-to-r from-[#3B82F6]/40 to-[#19C99A]/50"
                  style={{
                    left: `${Math.min(rangeCalc.lowPct, rangeCalc.currentPct)}%`,
                    width: `${Math.max(
                      6,
                      Math.abs(rangeCalc.highPct - rangeCalc.lowPct)
                    )}%`,
                  }}
                />
                {/* Current Price Marker */}
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#3B82F6] shadow transition-all duration-700 ease-out"
                  style={{ left: barsReady ? `${rangeCalc.currentPct}%` : "0%" }}
                  title={`Current: ${currencySymbol}${data.current_price}`}
                />
                {/* Target Price Pin */}
                {data.target_price != null && (
                  <div
                    className="absolute -top-5 -translate-x-1/2 whitespace-nowrap rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300"
                    style={{ left: `${rangeCalc.targetPct}%` }}
                  >
                    Target {currencySymbol}
                    {data.target_price.toFixed(0)}
                  </div>
                )}
              </div>
              <div className="mt-2 flex justify-between text-[10px] text-[#94A3B8]">
                <span>52W Low</span>
                <span className="text-[#60A5FA]">
                  ● Current ({currentPrice != null ? `${currencySymbol}${currentPrice.toFixed(0)}` : "N/A"})
                </span>
                <span>52W High</span>
              </div>
            </div>

            {/* 4 Beginner Metric Cards */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {/* P/E Ratio */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span>P/E Ratio</span>
                  <BeginnerTip text="Price-to-Earnings: how many rupees you pay for ₹1 of annual profit. Lower often means cheaper." />
                </div>
                <div className="mt-1 font-mono text-base font-bold text-[#F1F5F9]">
                  {data.pe_ratio != null ? `${data.pe_ratio.toFixed(1)}x` : "N/A"}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#3B82F6] transition-all duration-700 ease-out"
                    style={{
                      width: barsReady
                        ? `${clamp(((data.pe_ratio ?? 25) / 50) * 100, 12, 100)}%`
                        : "0%",
                    }}
                  />
                </div>
                <div className="mt-1 text-[10px] text-[#94A3B8]">
                  {data.pe_ratio == null
                    ? "Unavailable"
                    : data.pe_ratio < 20
                    ? "Attractive value"
                    : data.pe_ratio <= 32
                    ? "Moderate multiple"
                    : "Growth premium"}
                </div>
              </div>

              {/* Revenue Growth */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span>Sales Growth</span>
                  <BeginnerTip text="Year-over-year percentage increase in the company's total revenue." />
                </div>
                <div
                  className={`mt-1 font-mono text-base font-bold ${
                    (data.revenue_growth_pct ?? 0) >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {data.revenue_growth_pct != null
                    ? `${data.revenue_growth_pct >= 0 ? "+" : ""}${data.revenue_growth_pct.toFixed(1)}%`
                    : "N/A"}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{
                      width: `${clamp(((data.revenue_growth_pct ?? 8) / 25) * 100, 10, 100)}%`,
                    }}
                  />
                </div>
                <div className="mt-1 text-[10px] text-[#94A3B8]">
                  YoY Top-line pace
                </div>
              </div>

              {/* Net Profit Margin */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span>Profit Margin</span>
                  <BeginnerTip text="Percentage of revenue left as pure profit after all expenses and taxes." />
                </div>
                <div className="mt-1 font-mono text-base font-bold text-[#F1F5F9]">
                  {data.profit_margin_pct != null
                    ? `${data.profit_margin_pct.toFixed(1)}%`
                    : "N/A"}
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#19C99A]"
                    style={{
                      width: `${clamp(((data.profit_margin_pct ?? 12) / 30) * 100, 10, 100)}%`,
                    }}
                  />
                </div>
                <div className="mt-1 text-[10px] text-[#94A3B8]">
                  {(data.profit_margin_pct ?? 0) >= 15
                    ? "High profitability"
                    : "Steady margins"}
                </div>
              </div>

              {/* RSI Momentum Gauge */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3">
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span>Momentum (RSI)</span>
                  <BeginnerTip text="RSI (0–100) measures buying vs selling pressure. Above 70 = overbought; below 30 = oversold." />
                </div>
                <div className={`mt-1 font-mono text-base font-bold ${rsiColor}`}>
                  {data.rsi_14 != null ? data.rsi_14.toFixed(0) : "N/A"}{" "}
                  <span className="text-[11px] font-medium">
                    ({data.trend_signal || "NEUTRAL"})
                  </span>
                </div>
                <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500">
                  <div
                    className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-black bg-white"
                    style={{ left: `${clamp(rsi, 4, 96)}%` }}
                  />
                </div>
                <div className="mt-1 text-[10px] text-[#94A3B8]">
                  {rsiLabel}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "chart" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-medium text-[#F1F5F9]">
                  30-Session Price Trend
                </span>
                {hoveredPoint ? (
                  <span className="ml-3 font-mono text-[11px] text-[#60A5FA]">
                    {hoveredPoint.date}: {currencySymbol}
                    {hoveredPoint.close.toFixed(2)}
                    {hoveredPoint.sma_20 != null && showSma
                      ? ` · 20D Avg ${currencySymbol}${hoveredPoint.sma_20.toFixed(
                          2
                        )}`
                      : ""}
                  </span>
                ) : (
                  <span className="ml-2 text-[11px] text-[#94A3B8]">
                    Hover over chart to inspect daily prices
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowSma((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-[11px] transition ${
                  showSma
                    ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
                    : "border-white/[0.08] bg-[#141414] text-[#94A3B8]"
                }`}
              >
                {showSma ? "20-Day Avg: ON" : "20-Day Avg: OFF"}
              </button>
            </div>

            {chartGeom ? (
              <div className="rounded-xl border border-white/[0.06] bg-[#040404] p-2">
                <svg
                  viewBox={`0 0 ${chartGeom.W} ${chartGeom.H}`}
                  className="h-44 w-full select-none"
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <defs>
                    <linearGradient
                      id={`grad-${data.ticker}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={chartGeom.isUpTrend ? "#19C99A" : "#F87171"}
                        stopOpacity="0.32"
                      />
                      <stop
                        offset="100%"
                        stopColor={chartGeom.isUpTrend ? "#19C99A" : "#F87171"}
                        stopOpacity="0.0"
                      />
                    </linearGradient>
                  </defs>

                  {/* Area + Price Line */}
                  <polygon
                    points={chartGeom.areaPts}
                    fill={`url(#grad-${data.ticker})`}
                  />
                  <polyline
                    fill="none"
                    stroke={chartGeom.isUpTrend ? "#19C99A" : "#F87171"}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    points={chartGeom.linePts}
                  />

                  {/* SMA 20 Overlay */}
                  {showSma && chartGeom.smaPts && (
                    <polyline
                      fill="none"
                      stroke="#FBBF24"
                      strokeWidth="1.4"
                      strokeDasharray="4 3"
                      points={chartGeom.smaPts}
                    />
                  )}

                  {/* Volume Bars along bottom */}
                  {history.map((h, i) => {
                    const barH = ((h.volume || 0) / chartGeom.maxVol) * 16;
                    return (
                      <rect
                        key={h.date}
                        x={chartGeom.toX(i) - 3}
                        y={chartGeom.H - barH}
                        width={6}
                        height={barH}
                        rx={1}
                        fill="rgba(148,163,184,0.22)"
                      />
                    );
                  })}

                  {/* Hover Crosshair & Invisible Hit Columns */}
                  {hoverIdx !== null && history[hoverIdx] && (
                    <>
                      <line
                        x1={chartGeom.toX(hoverIdx)}
                        y1={8}
                        x2={chartGeom.toX(hoverIdx)}
                        y2={chartGeom.H - 18}
                        stroke="rgba(255,255,255,0.25)"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={chartGeom.toX(hoverIdx)}
                        cy={chartGeom.toY(history[hoverIdx].close)}
                        r={4.5}
                        fill="#3B82F6"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                    </>
                  )}

                  {history.map((h, i) => (
                    <rect
                      key={`hit-${h.date}`}
                      x={chartGeom.toX(i) - chartGeom.W / history.length / 2}
                      y={0}
                      width={chartGeom.W / history.length}
                      height={chartGeom.H}
                      fill="transparent"
                      onMouseEnter={() => setHoverIdx(i)}
                    />
                  ))}
                </svg>
                <div className="mt-1 flex justify-between px-2 font-mono text-[10px] text-[#94A3B8]">
                  <span>{history[0]?.date}</span>
                  <span>
                    Low {currencySymbol}
                    {chartGeom.minP.toFixed(1)} · High {currencySymbol}
                    {chartGeom.maxP.toFixed(1)}
                  </span>
                  <span>{history[history.length - 1]?.date}</span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-6 text-center text-xs text-[#94A3B8]">
                Historical price bars unavailable for this ticker.
              </div>
            )}
          </div>
        )}

        {activeTab === "health" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Profitability & Leverage Bars */}
            <div className="space-y-2.5 rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3.5">
              <div className="text-xs font-semibold text-[#F1F5F9]">
                Financial Strength
              </div>
              {[
                {
                  label: "Return on Equity (ROE)",
                  value: data.roe_pct != null ? `${data.roe_pct.toFixed(1)}%` : "N/A",
                  pct: clamp(((data.roe_pct ?? 12) / 35) * 100, 8, 100),
                  color: "bg-emerald-400",
                },
                {
                  label: "Net Profit Margin",
                  value:
                    data.profit_margin_pct != null
                      ? `${data.profit_margin_pct.toFixed(1)}%`
                      : "N/A",
                  pct: clamp(((data.profit_margin_pct ?? 10) / 30) * 100, 8, 100),
                  color: "bg-[#3B82F6]",
                },
                {
                  label: "Debt / Equity",
                  value:
                    data.debt_to_equity != null
                      ? `${data.debt_to_equity.toFixed(2)}x`
                      : "N/A",
                  pct: clamp(((data.debt_to_equity ?? 0.5) / 2.0) * 100, 8, 100),
                  color:
                    (data.debt_to_equity ?? 0) > 1.2
                      ? "bg-rose-400"
                      : "bg-[#19C99A]",
                },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#94A3B8]">{row.label}</span>
                    <span className="font-mono font-semibold text-[#F1F5F9]">
                      {row.value}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Risk & Volatility Meter */}
            <div className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#0E0E0E] p-3.5">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#F1F5F9]">
                  <span>Risk &amp; Volatility Check</span>
                  <span className={`font-mono text-[11px] ${riskTier.color}`}>
                    {riskTier.label}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
                  30-day annualized volatility is{" "}
                  <strong className="font-mono text-[#F1F5F9]">
                    {vol.toFixed(1)}%
                  </strong>
                  .{" "}
                  {vol < 22
                    ? "Price swings are relatively calm compared to typical mid-cap equities."
                    : vol < 35
                    ? "Expect moderate daily price swings around earnings and macro news."
                    : "Elevated price swings; position sizing and stop-losses matter."}
                </p>
              </div>
              <div className="mt-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500"
                    style={{ width: `${riskTier.pct}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-[#94A3B8]">
                  <span>Low Risk</span>
                  <span>Moderate</span>
                  <span>High Risk</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

