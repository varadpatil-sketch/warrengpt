"use client";

import React from "react";
import { MarketSnapshot } from "@/lib/api";

interface PriceChartProps {
  snapshot: MarketSnapshot;
}

export function PriceChart({ snapshot }: PriceChartProps) {
  const bars = snapshot.history;
  if (!bars.length) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-gray-800 bg-[#0F0F0F] text-sm text-gray-500">
        No price history available
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padX = 14;
  const padY = 18;

  const closes = bars.map((b) => b.close);
  const minVal = Math.min(...closes) * 0.985;
  const maxVal = Math.max(...closes) * 1.015;
  const range = Math.max(0.01, maxVal - minVal);

  const toX = (i: number) => padX + (i / Math.max(1, bars.length - 1)) * (width - padX * 2);
  const toY = (v: number) => height - padY - ((v - minVal) / range) * (height - padY * 2);

  const pricePath = bars
    .map((b, i) => `${i === 0 ? "M" : "L"} ${toX(i).toFixed(1)} ${toY(b.close).toFixed(1)}`)
    .join(" ");

  const areaPath = `${pricePath} L ${toX(bars.length - 1).toFixed(1)} ${(height - padY).toFixed(1)} L ${toX(0).toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const sma20Points = bars
    .map((b, i) => (b.sma_20 ? `${toX(i).toFixed(1)},${toY(b.sma_20).toFixed(1)}` : null))
    .filter(Boolean)
    .join(" ");

  const isPositive = snapshot.change >= 0;
  const strokeColor = isPositive ? "#10b981" : "#f43f5e";
  const currencySym = snapshot.currency === "INR" ? "₹" : "$";

  return (
    <div className="rounded-xl border border-gray-800 bg-[#0F0F0F] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-gray-200">{snapshot.ticker} 60-Day Price Action</span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: strokeColor }} />
            Close
          </span>
          {sma20Points && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
              SMA 20
            </span>
          )}
        </div>
        <div className="flex items-center gap-4 font-mono">
          <span>RSI(14): <strong className="text-gray-200">{snapshot.technicals.rsi_14 ?? "—"}</strong></span>
          <span>MACD: <strong className="text-gray-200">{snapshot.technicals.macd ?? "—"}</strong></span>
          <span>30D Vol: <strong className="text-gray-200">{snapshot.technicals.volatility_30d_pct ? `${snapshot.technicals.volatility_30d_pct}%` : "—"}</strong></span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible">
        <defs>
          <linearGradient id="priceAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {[0.25, 0.5, 0.75].map((pct) => {
          const y = padY + pct * (height - padY * 2);
          const labelVal = maxVal - pct * range;
          return (
            <g key={pct}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#1f2937" strokeDasharray="4 4" />
              <text x={width - padX} y={y - 4} textAnchor="end" className="fill-gray-500 text-[10px] font-mono">
                {currencySym}{labelVal.toFixed(2)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#priceAreaGrad)" />
        <path d={pricePath} fill="none" stroke={strokeColor} strokeWidth="2.2" strokeLinejoin="round" />

        {sma20Points && (
          <polyline
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.4"
            strokeDasharray="4 3"
            points={sma20Points}
          />
        )}
      </svg>

      <div className="mt-2 flex justify-between text-[11px] font-mono text-gray-500">
        <span>{bars[0].date}</span>
        <span>Source: {snapshot.data_source}</span>
        <span>{bars[bars.length - 1].date}</span>
      </div>
    </div>
  );
}

