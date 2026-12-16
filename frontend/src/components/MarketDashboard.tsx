"use client";

import React, { useState } from "react";
import { ArrowRight, ArrowUpRight, Globe, Sparkles, Clock } from "lucide-react";
import { MarketSnapshot } from "@/lib/api";
import { CandlestickChart } from "@/components/CandlestickChart";

interface MarketDashboardProps {
  snapshot: MarketSnapshot | null;
  onSelectTicker: (ticker: string) => void;
  onOpenCopilot: () => void;
  onOpenScreener: () => void;
  onOpenAgents: () => void;
}

const INDEX_CARDS = [
  { name: "NIFTY 50", exchange: "NSE", value: "24,836.35", delta: "+182.45 (+0.74%)", positive: true, spark: [20, 18, 22, 19, 25, 24, 28, 30] },
  { name: "SENSEX", exchange: "BSE", value: "81,633.02", delta: "+521.48 (+0.64%)", positive: true, spark: [18, 20, 19, 22, 23, 25, 27, 29] },
  { name: "BANK NIFTY", exchange: "NSE", value: "55,862.15", delta: "+412.60 (+0.74%)", positive: true, spark: [16, 17, 21, 20, 24, 26, 25, 29] },
  { name: "NIFTY IT", exchange: "NSE", value: "38,142.80", delta: "-218.35 (-0.57%)", positive: false, spark: [28, 27, 25, 26, 23, 22, 20, 19] },
  { name: "INDIA VIX", exchange: "NSE", value: "16.42", delta: "-0.38 (-2.26%)", positive: false, spark: [26, 25, 23, 22, 21, 19, 18, 17] },
];

const SECTORS = [
  { name: "Banking", change: "+1.24%", positive: true },
  { name: "IT", change: "-0.57%", positive: false },
  { name: "Energy", change: "+0.86%", positive: true },
  { name: "FMCG", change: "+0.32%", positive: true },
  { name: "Pharma", change: "+1.08%", positive: true },
  { name: "Automotive", change: "-0.21%", positive: false },
  { name: "Metals", change: "+1.62%", positive: true },
  { name: "Infrastructure", change: "+0.48%", positive: true },
];

const MOVERS = {
  gainers: [
    { symbol: "TATASTEEL", ticker: "TATASTEEL.NS", price: "₹157.84", change: "+3.24%" },
    { symbol: "JSWSTEEL", ticker: "JSWSTEEL.NS", price: "₹1,028.35", change: "+2.81%" },
    { symbol: "SUNPHARMA", ticker: "SUNPHARMA.NS", price: "₹1,731.20", change: "+2.43%" },
    { symbol: "ICICIBANK", ticker: "ICICIBANK.NS", price: "₹1,312.75", change: "+1.85%" },
  ],
  losers: [
    { symbol: "INFY", ticker: "INFY.NS", price: "₹1,918.25", change: "-1.14%" },
    { symbol: "WIPRO", ticker: "WIPRO.NS", price: "₹562.40", change: "-0.92%" },
    { symbol: "TATAMOTORS", ticker: "TATAMOTORS.NS", price: "₹788.60", change: "-0.69%" },
    { symbol: "MARUTI", ticker: "MARUTI.NS", price: "₹13,655.00", change: "-0.54%" },
  ],
  active: [
    { symbol: "RELIANCE", ticker: "RELIANCE.NS", price: "₹1,284.50", change: "+1.12%" },
    { symbol: "HDFCBANK", ticker: "HDFCBANK.NS", price: "₹1,796.40", change: "+0.84%" },
    { symbol: "TCS", ticker: "TCS.NS", price: "₹4,142.80", change: "+0.42%" },
    { symbol: "SBIN", ticker: "SBIN.NS", price: "₹1,127.10", change: "+0.95%" },
  ],
};

function MiniSparkline({ points, positive }: { points: number[]; positive: boolean }) {
  const w = 64;
  const h = 24;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = Math.max(1, max - min);
  const coords = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w;
      const y = h - ((p - min) / range) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-6 w-16 shrink-0">
      <polyline
        fill="none"
        stroke={positive ? "#10b981" : "#f43f5e"}
        strokeWidth="1.6"
        points={coords}
      />
    </svg>
  );
}

export function MarketDashboard({
  snapshot,
  onSelectTicker,
  onOpenCopilot,
  onOpenScreener,
  onOpenAgents,
}: MarketDashboardProps) {
  const [moverTab, setMoverTab] = useState<"gainers" | "losers" | "active">("gainers");

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-blue-400">
            <Globe className="h-3.5 w-3.5" />
            MARKET WORKSPACE
          </div>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-white">Market Dashboard</h1>
          <p className="text-xs text-slate-400">
            A cross-market view of Indian equities, sectors and institutional flows.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0F0F0F] px-3 py-1.5 font-mono text-[11px] text-slate-300">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            15 Dec 2026 · 15:30 IST
          </span>
        </div>
      </div>

      {/* 5 Index Sparkline Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {INDEX_CARDS.map((card) => (
          <div
            key={card.name}
            className="rounded-xl border border-slate-800/80 bg-[#0F0F0F] p-3.5 transition hover:border-slate-700"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">{card.name}</span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-400">
                {card.exchange}
              </span>
            </div>

            <div className="mt-2 flex items-end justify-between gap-2">
              <div>
                <div className="font-mono text-lg font-bold text-white">{card.value}</div>
                <div
                  className={`font-mono text-[11px] font-semibold ${
                    card.positive ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {card.delta}
                </div>
              </div>
              <MiniSparkline points={card.spark} positive={card.positive} />
            </div>

            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span>15:30 IST · NSE/BSE</span>
            </div>
          </div>
        ))}
      </div>

      {/* Main Chart (8 cols) + Sector Heatmap (4 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {snapshot ? (
            <CandlestickChart
              snapshot={snapshot}
              title={snapshot.ticker}
              subtitle={`${snapshot.company_name} · ${snapshot.sector} · CMP ₹${snapshot.price.toFixed(2)} (${snapshot.change_pct >= 0 ? "+" : ""}${snapshot.change_pct.toFixed(2)}%)`}
            />
          ) : (
            <div className="flex h-80 items-center justify-center rounded-xl border border-slate-800 bg-[#0F0F0F] text-xs text-slate-500">
              Loading market candlestick data...
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0F0F0F] p-4 lg:col-span-4">
          <div>
            <div className="mb-3">
              <div className="text-sm font-bold text-white">Sector Heatmap</div>
              <div className="text-[11px] text-slate-400">Daily performance · NSE</div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {SECTORS.map((sec) => (
                <button
                  key={sec.name}
                  type="button"
                  onClick={onOpenScreener}
                  className={`rounded-lg border p-3 text-left transition hover:brightness-110 ${
                    sec.positive
                      ? "border-emerald-500/20 bg-emerald-950/35"
                      : "border-rose-500/20 bg-rose-950/35"
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-200">{sec.name}</div>
                  <div
                    className={`mt-1 font-mono text-xs font-bold ${
                      sec.positive ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {sec.change}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-[11px]">
            <div className="flex items-center gap-3 text-slate-400">
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-rose-400" /> Decline
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Advance
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenScreener}
              className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300"
            >
              Explore <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Market Movers (8 cols) + AI Briefing (4 cols) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800/80 bg-[#0F0F0F] p-4 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-white">Market Movers</div>
              <div className="mt-2 flex items-center gap-4 border-b border-slate-800 text-xs">
                {(
                  [
                    { id: "gainers", label: "Top gainers" },
                    { id: "losers", label: "Top losers" },
                    { id: "active", label: "Most active" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMoverTab(t.id)}
                    className={`pb-2 font-medium transition ${
                      moverTab === t.id
                        ? "border-b-2 border-blue-500 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenScreener}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300"
            >
              View screener <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-slate-500">
                <th className="py-2 font-medium">Company</th>
                <th className="py-2 text-right font-medium">Price</th>
                <th className="py-2 text-right font-medium">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {MOVERS[moverTab].map((m) => (
                <tr
                  key={m.ticker}
                  onClick={() => {
                    onSelectTicker(m.ticker);
                    onOpenAgents();
                  }}
                  className="cursor-pointer transition hover:bg-slate-800/40"
                >
                  <td className="py-2.5 font-mono font-bold text-slate-200">{m.symbol}</td>
                  <td className="py-2.5 text-right font-mono text-slate-300">{m.price}</td>
                  <td
                    className={`py-2.5 text-right font-mono font-semibold ${
                      m.change.startsWith("+") ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {m.change}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Market Intelligence AI Briefing */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/80 bg-[#0F0F0F] p-4 lg:col-span-4">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-bold text-white">Market Intelligence</div>
              <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-400">
                <Sparkles className="h-3 w-3" />
                AI BRIEFING
              </span>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#000000] p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-blue-400">
                <Sparkles className="h-3.5 w-3.5" />
                Session Brief
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                Metals and banking lead the session, while IT trails. Positive breadth suggests the
                advance extends beyond index heavyweights across NSE/BSE midcaps.
              </p>
              <button
                type="button"
                onClick={onOpenCopilot}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300"
              >
                Open research copilot <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3 text-xs">
            <div>
              <div className="text-[11px] text-slate-500">FII net flow</div>
              <div className="font-mono font-bold text-emerald-400">+₹1,420 Cr</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">DII net flow</div>
              <div className="font-mono font-bold text-emerald-400">+₹2,185 Cr</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

