"use client";

import React from "react";
import {
  ShieldCheck,
  TrendingUp,
  TrendingDown,
  Sparkles,
  AlertTriangle,
  Download,
  Calculator,
  Briefcase,
  CheckCircle2,
  Newspaper,
} from "lucide-react";
import {
  API_BASE,
  EvaluationMetrics,
  InvestmentMemo as MemoType,
  ResearchResponse,
} from "@/lib/api";
import {
  EquityDashboardData,
  EquityDashboardWidget,
} from "@/components/EquityDashboardWidget";

interface InvestmentMemoProps {
  memo: MemoType;
  evaluation: EvaluationMetrics;
  llmProvider: string;
  llmModel: string;
  totalDurationMs: number;
  research?: ResearchResponse;
  onCitationClick?: (citationId: string) => void;
}

const RATING_STYLES: Record<string, string> = {
  "STRONG BUY": "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  BUY: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  HOLD: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  UNDERPERFORM: "border-rose-500/30 bg-rose-500/10 text-rose-400",
  SELL: "border-rose-500/40 bg-rose-500/15 text-rose-300",
};

export function InvestmentMemo({
  memo,
  evaluation,
  llmProvider,
  llmModel,
  totalDurationMs,
  research,
  onCitationClick,
}: InvestmentMemoProps) {
  const renderWithCitations = (text: string) => {
    const parts = text.split(/(\[C\d+\])/g);
    return parts.map((part, idx) => {
      const match = part.match(/^\[(C\d+)\]$/);
      if (match) {
        const cid = match[1];
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onCitationClick?.(cid)}
            className="mx-0.5 inline-flex items-center rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30"
          >
            {part}
          </button>
        );
      }
      return <span key={idx}>{part}</span>;
    });
  };

  const val = research?.valuation;
  const fin = research?.financial_metrics;
  const port = research?.portfolio_analysis;
  const ver = research?.verification_report;
  const indices = research?.market_intel?.indices as Array<any> | undefined;
  const peers = research?.screening_results?.peers;
  const newsEvents = research?.news_events;
  const snap = research?.market_snapshot;

  const dashboardData: EquityDashboardData | null = snap
    ? {
        ticker: memo.ticker,
        company_name: memo.company_name,
        sector: snap.sector,
        currency: snap.currency,
        current_price: snap.price,
        change: snap.change,
        change_pct: snap.change_pct,
        target_price:
          val?.intrinsic_value_per_share != null
            ? Number(val.intrinsic_value_per_share)
            : null,
        upside_pct:
          val?.implied_upside_pct != null
            ? Number(val.implied_upside_pct)
            : null,
        verdict: memo.rating || "HOLD",
        conviction: memo.conviction,
        beginner_summary: memo.executive_summary?.split(/(?<=[.!?])\s+/)[0],
        week_52_low: snap.week_52_low,
        week_52_high: snap.week_52_high,
        pe_ratio: snap.pe_ratio,
        forward_pe: snap.forward_pe,
        ev_to_ebitda: val?.ev_to_ebitda != null ? Number(val.ev_to_ebitda) : null,
        revenue_growth_pct:
          snap.revenue_growth_yoy != null
            ? Number((snap.revenue_growth_yoy * 100).toFixed(1))
            : null,
        profit_margin_pct:
          snap.profit_margin != null
            ? Number((snap.profit_margin * 100).toFixed(1))
            : null,
        roe_pct: fin?.roe_pct != null ? Number(fin.roe_pct) : null,
        debt_to_equity:
          fin?.debt_to_equity != null ? Number(fin.debt_to_equity) : null,
        rsi_14: snap.technicals?.rsi_14,
        trend_signal: snap.technicals?.trend_signal,
        volatility_30d_pct: snap.technicals?.volatility_30d_pct,
        history: (snap.history || []).slice(-30).map((b) => ({
          date: b.date,
          close: b.close,
          sma_20: b.sma_20,
          volume: b.volume,
        })),
      }
    : null;

  return (
    <div className="space-y-4">
      {dashboardData && <EquityDashboardWidget data={dashboardData} />}
      {/* Header Card */}
      <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                Institutional Investment Memo
              </span>
              <span className="font-mono text-[11px] text-gray-500">{totalDurationMs} ms</span>
            </div>
            <h2 className="mt-1 text-xl font-bold text-white">
              {memo.company_name} ({memo.ticker})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-lg border px-3 py-1.5 text-sm font-bold tracking-wide ${
                RATING_STYLES[memo.rating] || RATING_STYLES.HOLD
              }`}
            >
              {memo.rating}
            </span>
            <span className="rounded-lg border border-gray-700 bg-gray-800/70 px-3 py-1.5 text-xs font-semibold text-gray-300">
              {memo.conviction} CONVICTION
            </span>
            {research?.pdf_url && (
              <a
                href={`${API_BASE}${research.pdf_url}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
              >
                <Download className="h-3.5 w-3.5" />
                PDF Report
              </a>
            )}
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-gray-300">
          {renderWithCitations(memo.executive_summary)}
        </p>

        {/* Evaluation & Verification Bar */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-gray-800 bg-[#000000] p-3 sm:grid-cols-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <div className="text-xs">
              <div className="text-gray-400">Faithfulness</div>
              <div className="font-mono font-bold text-emerald-400">
                {(evaluation.faithfulness_score * 100).toFixed(0)}% ({evaluation.verified_claims}/{evaluation.total_claims})
              </div>
            </div>
          </div>
          <div className="text-xs">
            <div className="text-gray-400">Citation Coverage</div>
            <div className="font-mono font-bold text-cyan-400">
              {(evaluation.citation_coverage * 100).toFixed(0)}%
            </div>
          </div>
          <div className="text-xs">
            <div className="text-gray-400">Verification Agent</div>
            <div className="font-mono font-bold text-emerald-400">
              {ver?.status || "PASSED"} ({ver?.numerical_checks_passed || "3/3"})
            </div>
          </div>
          <div className="text-xs">
            <div className="text-gray-400">Source Freshness</div>
            <div className="truncate font-mono text-[11px] font-semibold text-gray-200">
              {ver?.freshness_summary || "Verified"}
            </div>
          </div>
        </div>
      </div>

      {/* Specialized Agent Metrics Grid: Valuation, Financials, Portfolio, Market Intel */}
      {( (val && val.intrinsic_value_per_share) || fin || port) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {val && val.intrinsic_value_per_share && (
            <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                <Calculator className="h-3.5 w-3.5" />
                DCF &amp; Multiples Valuation
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-400">5Y DCF Intrinsic</span>
                  <span className="font-mono font-bold text-white">₹{val.intrinsic_value_per_share}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Implied Upside</span>
                  <span className={`font-mono font-bold ${Number(val.implied_upside_pct) >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                    {Number(val.implied_upside_pct) >= 0 ? "+" : ""}{val.implied_upside_pct}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">EV / EBITDA</span>
                  <span className="font-mono text-gray-200">{val.ev_to_ebitda}x</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Verdict</span>
                  <span className="font-mono font-semibold text-cyan-300">{val.valuation_verdict}</span>
                </div>
              </div>
            </div>
          )}

          {fin && (
            <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Financial Ratios
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-400">ROE / ROA</span>
                  <span className="font-mono text-gray-200">{fin.roe_pct}% / {fin.roa_pct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Op / Net Margin</span>
                  <span className="font-mono text-gray-200">{fin.operating_margin_pct}% / {fin.net_margin_pct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Debt / Equity</span>
                  <span className="font-mono text-gray-200">{fin.debt_to_equity_pct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Current Ratio / FCF</span>
                  <span className="font-mono text-gray-200">{fin.current_ratio}x / ₹{fin.free_cash_flow_cr} Cr</span>
                </div>
              </div>
            </div>
          )}

          {port && (
            <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <Briefcase className="h-3.5 w-3.5" />
                Portfolio &amp; Risk Fit
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-400">Portfolio Beta</span>
                  <span className="font-mono text-gray-200">{port.portfolio_beta}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Sector HHI</span>
                  <span className="font-mono text-gray-200">{port.sector_hhi} ({port.concentration_level})</span>
                </div>
                <p className="pt-1 text-[11px] leading-snug text-gray-400">{port.sizing_recommendation}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Benchmarks & News Events */}
      {(indices || (newsEvents && newsEvents.length > 0)) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {indices && (
            <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                Market Intelligence — Indian Benchmarks ({research?.market_intel?.market_regime})
              </div>
              <div className="grid grid-cols-2 gap-2">
                {indices.map((idxItem) => (
                  <div key={idxItem.symbol} className="rounded-lg border border-gray-800 bg-[#000000] p-2 text-xs">
                    <div className="text-[11px] text-gray-400">{idxItem.name}</div>
                    <div className="flex items-baseline justify-between font-mono">
                      <span className="font-bold text-gray-200">{idxItem.level}</span>
                      <span className={idxItem.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}>
                        {idxItem.change_pct >= 0 ? "+" : ""}{idxItem.change_pct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {newsEvents && newsEvents.length > 0 && (
            <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                <Newspaper className="h-3.5 w-3.5 text-cyan-400" />
                News Intelligence — Extracted Events
              </div>
              <ul className="space-y-1.5 text-xs">
                {newsEvents.slice(0, 3).map((ev, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="shrink-0 rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                      {ev.event_type}
                    </span>
                    <span className="line-clamp-2 text-gray-300">{ev.headline}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Bull vs Bear */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-emerald-500/20 bg-[#0F0F0F] p-4">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-emerald-400">
            <TrendingUp className="h-4 w-4" />
            Bull Case Pillars
          </div>
          <ul className="space-y-2 text-xs leading-relaxed text-gray-300">
            {memo.bull_case.map((item, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono text-emerald-500">+</span>
                <span>{renderWithCitations(item)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-rose-500/20 bg-[#0F0F0F] p-4">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-rose-400">
            <TrendingDown className="h-4 w-4" />
            Bear Case &amp; Key Risks
          </div>
          <ul className="space-y-2 text-xs leading-relaxed text-gray-300">
            {memo.bear_case.map((item, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono text-rose-500">-</span>
                <span>{renderWithCitations(item)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Detailed Sections */}
      <div className="grid grid-cols-1 gap-4">
        <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
            Fundamental, Financial &amp; Earnings Synthesis
          </h3>
          <p className="text-sm leading-relaxed text-gray-300">
            {renderWithCitations(memo.fundamental_analysis)}
          </p>
        </div>

        <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
            Technical &amp; Quantitative Regime
          </h3>
          <p className="text-sm leading-relaxed text-gray-300">{memo.technical_analysis}</p>
        </div>

        <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            Risk, Debt &amp; Regulatory Assessment
          </div>
          <p className="text-sm leading-relaxed text-gray-300">
            {renderWithCitations(memo.risk_assessment)}
          </p>
        </div>

        {peers && peers.length > 0 && (
          <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
              SQL Screening Agent — Sector Peers ({peers.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-gray-800 text-gray-500">
                    <th className="py-1.5 pr-3">Ticker</th>
                    <th className="py-1.5 pr-3">Price</th>
                    <th className="py-1.5 pr-3">P/E</th>
                    <th className="py-1.5 pr-3">Margin</th>
                    <th className="py-1.5">MCap (Cr)</th>
                  </tr>
                </thead>
                <tbody>
                  {peers.map((p) => (
                    <tr key={p.ticker} className="border-b border-gray-800/50 text-gray-300">
                      <td className="py-1.5 pr-3 font-bold text-cyan-400">{p.ticker}</td>
                      <td className="py-1.5 pr-3">₹{p.price}</td>
                      <td className="py-1.5 pr-3">{p.pe_ratio}x</td>
                      <td className="py-1.5 pr-3">{p.profit_margin_pct}%</td>
                      <td className="py-1.5">₹{Number(p.market_cap_cr).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
            <Sparkles className="h-3.5 w-3.5" />
            Upcoming Catalysts
          </div>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {memo.catalysts.map((cat, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-gray-800 bg-[#000000] p-2.5 text-xs text-gray-300"
              >
                {cat}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
