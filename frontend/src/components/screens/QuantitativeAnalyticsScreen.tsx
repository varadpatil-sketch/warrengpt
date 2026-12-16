"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calculator, RotateCcw, Sparkles } from "lucide-react";
import { MarketSnapshot } from "@/lib/api";

interface QuantitativeAnalyticsScreenProps {
  ticker: string;
  snapshot: MarketSnapshot | null;
  financialMetrics?: Record<string, any>;
}

export function QuantitativeAnalyticsScreen({
  ticker,
  snapshot,
  financialMetrics,
}: QuantitativeAnalyticsScreenProps) {
  const currentPrice = snapshot?.price || 1284.5;

  const derivedBaseline = useMemo(() => {
    const mcapCr = (snapshot?.market_cap || 500_000_000_000) / 1e7;
    const fcfCr = financialMetrics?.free_cash_flow_cr || Math.round(mcapCr * 0.032);
    const shares = Math.max(1, Math.round(mcapCr / Math.max(1, currentPrice)));
    const netDebt = financialMetrics?.net_debt_cr ?? Math.round(mcapCr * 0.04);
    const opMargin = financialMetrics?.operating_margin_pct || Number(((snapshot?.profit_margin || 0.14) * 130).toFixed(1));
    const revGrowth = Number((((snapshot?.revenue_growth_yoy || 0.11) * 100)).toFixed(1));
    return { fcfCr, shares, netDebt, opMargin, revGrowth };
  }, [snapshot, financialMetrics, currentPrice]);

  const [baseFcfCr, setBaseFcfCr] = useState(derivedBaseline.fcfCr);
  const [revGrowthPct, setRevGrowthPct] = useState(derivedBaseline.revGrowth);
  const [opMarginPct, setOpMarginPct] = useState(derivedBaseline.opMargin);
  const [waccPct, setWaccPct] = useState(11.5);
  const [termGrowthPct, setTermGrowthPct] = useState(4.5);

  useEffect(() => {
    setBaseFcfCr(derivedBaseline.fcfCr);
    setRevGrowthPct(derivedBaseline.revGrowth);
    setOpMarginPct(derivedBaseline.opMargin);
  }, [ticker, derivedBaseline.fcfCr, derivedBaseline.revGrowth, derivedBaseline.opMargin]);

  const dcf = useMemo(() => {
    const wacc = waccPct / 100;
    const g = revGrowthPct / 100;
    const tg = termGrowthPct / 100;
    const marginScale = opMarginPct / Math.max(1, derivedBaseline.opMargin);

    let pvFcf = 0;
    let curr = baseFcfCr * marginScale;

    for (let yr = 1; yr <= 5; yr++) {
      curr = curr * (1 + g);
      pvFcf += curr / Math.pow(1 + wacc, yr);
    }

    const tv = (curr * (1 + tg)) / Math.max(0.01, wacc - tg);
    const pvTv = tv / Math.pow(1 + wacc, 5);
    const ev = pvFcf + pvTv;
    const eqVal = Math.max(0, ev - derivedBaseline.netDebt);
    const intrinsic = eqVal / Math.max(1, derivedBaseline.shares);
    const upside = ((intrinsic - currentPrice) / Math.max(0.01, currentPrice)) * 100;

    return {
      ev: Math.round(ev),
      eqVal: Math.round(eqVal),
      intrinsic: intrinsic.toFixed(2),
      upside: upside.toFixed(1),
    };
  }, [baseFcfCr, revGrowthPct, opMarginPct, waccPct, termGrowthPct, derivedBaseline, currentPrice]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6]">
            QUANTITATIVE ANALYTICS &amp; VALUATION MODELS
          </div>
          <h1 className="text-2xl font-bold text-[#F1F5F9]">
            Interactive DCF &amp; Ratio Workbench ({ticker})
          </h1>
          <p className="text-xs text-[#94A3B8]">
            Current Market Price: <span className="font-mono text-[#F1F5F9]">₹{currentPrice.toFixed(2)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBaseFcfCr(derivedBaseline.fcfCr);
              setRevGrowthPct(derivedBaseline.revGrowth);
              setOpMarginPct(derivedBaseline.opMargin);
              setWaccPct(11.5);
              setTermGrowthPct(4.5);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0F0F0F] px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Baseline
          </button>
          <span className="rounded-lg border border-[#19C99A]/30 bg-[#19C99A]/10 px-3 py-1.5 font-mono text-xs font-semibold text-[#19C99A]">
            Deterministic Math
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-4 lg:col-span-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
            <Calculator className="h-4 w-4 text-[#3B82F6]" />
            Editable DCF Assumptions
          </div>

          {[
            { label: "Base FCF (₹ Cr)", val: baseFcfCr, set: setBaseFcfCr, step: 1000 },
            { label: "Revenue / FCF Growth (%)", val: revGrowthPct, set: setRevGrowthPct, step: 0.5 },
            { label: "Operating Margin (%)", val: opMarginPct, set: setOpMarginPct, step: 0.5 },
            { label: "WACC (%)", val: waccPct, set: setWaccPct, step: 0.25 },
            { label: "Terminal Growth (%)", val: termGrowthPct, set: setTermGrowthPct, step: 0.25 },
          ].map((f) => (
            <div key={f.label}>
              <div className="flex justify-between text-xs">
                <span className="text-[#94A3B8]">{f.label}</span>
                <span className="font-mono font-bold text-[#F1F5F9]">{f.val}</span>
              </div>
              <input
                type="number"
                step={f.step}
                value={f.val}
                onChange={(e) => f.set(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-white/[0.08] bg-[#0A0A0A] px-3 py-1.5 font-mono text-xs text-white focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          ))}
        </div>

        <div className="space-y-4 lg:col-span-8">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-3.5">
              <div className="text-[11px] text-[#94A3B8]">Enterprise Value</div>
              <div className="mt-1 font-mono text-base font-bold text-[#F1F5F9]">
                ₹{dcf.ev.toLocaleString()} Cr
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-3.5">
              <div className="text-[11px] text-[#94A3B8]">Equity Value</div>
              <div className="mt-1 font-mono text-base font-bold text-[#F1F5F9]">
                ₹{dcf.eqVal.toLocaleString()} Cr
              </div>
            </div>
            <div className="rounded-xl border border-[#3B82F6]/40 bg-[#0F0F0F] p-3.5">
              <div className="text-[11px] text-[#3B82F6]">Intrinsic Value / Share</div>
              <div className="mt-1 font-mono text-lg font-bold text-white">₹{dcf.intrinsic}</div>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-3.5">
              <div className="text-[11px] text-[#94A3B8]">Implied Upside</div>
              <div
                className={`mt-1 font-mono text-lg font-bold ${
                  Number(dcf.upside) >= 0 ? "text-[#19C99A]" : "text-[#F87171]"
                }`}
              >
                {Number(dcf.upside) >= 0 ? "+" : ""}{dcf.upside}%
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0F0F0F] p-4">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">
              Sensitivity Analysis (WACC vs Terminal Growth)
            </div>
            <table className="w-full text-center font-mono text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[#94A3B8]">
                  <th className="py-1.5 text-left">WACC \ Term g</th>
                  <th>{(termGrowthPct - 0.5).toFixed(1)}%</th>
                  <th className="text-[#3B82F6]">{termGrowthPct.toFixed(1)}%</th>
                  <th>{(termGrowthPct + 0.5).toFixed(1)}%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {[waccPct - 1, waccPct, waccPct + 1].map((w) => (
                  <tr key={w}>
                    <td className="py-2 text-left text-[#94A3B8]">{w.toFixed(1)}%</td>
                    {[termGrowthPct - 0.5, termGrowthPct, termGrowthPct + 0.5].map((tg) => {
                      const ratio = (waccPct - termGrowthPct) / Math.max(0.5, w - tg);
                      const est = (Number(dcf.intrinsic) * ratio).toFixed(0);
                      return (
                        <td
                          key={tg}
                          className={`py-2 ${
                            w === waccPct && tg === termGrowthPct
                              ? "font-bold text-[#19C99A]"
                              : "text-[#F1F5F9]"
                          }`}
                        >
                          ₹{est}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-[#0F0F0F] p-4 text-xs">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              AI Interpretation (Distinct from Deterministic DCF)
            </div>
            <p className="text-[#94A3B8]">
              Seeded from {ticker}&apos;s live baseline (CMP ₹{currentPrice.toFixed(2)}, Base FCF ₹
              {baseFcfCr.toLocaleString()} Cr). At WACC {waccPct}% and terminal growth {termGrowthPct}%,
              implied fair value is ₹{dcf.intrinsic} ({Number(dcf.upside) >= 0 ? "+" : ""}{dcf.upside}%).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
