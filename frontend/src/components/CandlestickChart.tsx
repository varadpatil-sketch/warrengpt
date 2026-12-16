"use client";

import React, { useState } from "react";
import { Maximize2, BarChart2 } from "lucide-react";
import { MarketSnapshot } from "@/lib/api";

interface CandlestickChartProps {
  snapshot: MarketSnapshot;
  title?: string;
  subtitle?: string;
}

const TIMEFRAMES = ["1D", "1W", "1M", "3M", "6M", "1Y", "5Y"] as const;

export function CandlestickChart({ snapshot, title, subtitle }: CandlestickChartProps) {
  const [timeframe, setTimeframe] = useState<(typeof TIMEFRAMES)[number]>("3M");
  const allBars = snapshot.history;
  const sliceCount =
    timeframe === "1D" ? 15 : timeframe === "1W" ? 20 : timeframe === "1M" ? 30 : allBars.length;
  const bars = allBars.slice(-sliceCount);

  if (!bars.length) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-slate-800/80 bg-[#0F0F0F] text-xs text-slate-500">
        No OHLCV data available
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const padLeft = 10;
  const padRight = 58;
  const padTop = 18;
  const volHeight = 44;
  const chartBottom = height - volHeight - 22;

  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const minPrice = Math.min(...lows) * 0.992;
  const maxPrice = Math.max(...highs) * 1.008;
  const priceRange = Math.max(0.01, maxPrice - minPrice);

  const maxVol = Math.max(...bars.map((b) => b.volume), 1);

  const plotW = width - padLeft - padRight;
  const stepX = plotW / Math.max(1, bars.length);
  const candleW = Math.max(3, Math.min(9, stepX * 0.58));

  const toX = (i: number) => padLeft + i * stepX + stepX / 2;
  const toY = (p: number) => padTop + ((maxPrice - p) / priceRange) * (chartBottom - padTop);

  const ma20Points = bars
    .map((b, i) => (b.sma_20 ? `${toX(i).toFixed(1)},${toY(b.sma_20).toFixed(1)}` : null))
    .filter(Boolean)
    .join(" ");

  const ma50Points = bars
    .map((b, i) => (b.sma_50 ? `${toX(i).toFixed(1)},${toY(b.sma_50).toFixed(1)}` : null))
    .filter(Boolean)
    .join(" ");

  const lastPrice = bars[bars.length - 1].close;
  const lastY = toY(lastPrice);

  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#0F0F0F] p-4">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-sm font-bold text-white">{title || snapshot.ticker}</div>
          <div className="text-[11px] text-slate-400">
            {subtitle || `${snapshot.company_name} · ${snapshot.sector}`}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="rounded-md border border-slate-800 bg-[#000000] p-1.5 text-slate-400 hover:text-white"
            title="Candlestick View"
          >
            <BarChart2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded-md border border-slate-800 bg-[#000000] p-1.5 text-slate-400 hover:text-white"
            title="Expand"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Timeframe Row */}
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                timeframe === tf
                  ? "bg-blue-500/20 text-blue-400 border border-blue-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
        <span className="font-mono text-[10px] text-slate-500">{snapshot.currency}</span>
      </div>

      {/* Candlestick + Volume SVG */}
      <svg viewBox={`0 0 ${width} ${height}`} className="h-60 w-full overflow-visible">
        {/* Gridlines & Right Price Axis */}
        {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
          const y = padTop + pct * (chartBottom - padTop);
          const val = maxPrice - pct * priceRange;
          return (
            <g key={pct}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#1e293b"
                strokeDasharray="3 3"
              />
              <text
                x={width - padRight + 6}
                y={y + 3}
                className="fill-slate-500 font-mono text-[10px]"
              >
                {val.toFixed(0)}
              </text>
            </g>
          );
        })}

        {/* Volume Histogram */}
        {bars.map((b, i) => {
          const x = toX(i);
          const isUp = b.close >= b.open;
          const vh = (b.volume / maxVol) * volHeight;
          const vy = height - 18 - vh;
          return (
            <rect
              key={`v-${i}`}
              x={x - candleW / 2}
              y={vy}
              width={candleW}
              height={Math.max(2, vh)}
              rx={1}
              fill={isUp ? "rgba(16, 185, 129, 0.32)" : "rgba(244, 63, 94, 0.32)"}
            />
          );
        })}

        {/* Candlesticks */}
        {bars.map((b, i) => {
          const x = toX(i);
          const isUp = b.close >= b.open;
          const color = isUp ? "#10b981" : "#f43f5e";
          const yHigh = toY(b.high);
          const yLow = toY(b.low);
          const yOpen = toY(b.open);
          const yClose = toY(b.close);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(2, Math.abs(yClose - yOpen));

          return (
            <g key={`c-${i}`}>
              <line x1={x} y1={yHigh} x2={x} y2={yLow} stroke={color} strokeWidth="1.2" />
              <rect
                x={x - candleW / 2}
                y={bodyTop}
                width={candleW}
                height={bodyH}
                rx={1}
                fill={color}
              />
            </g>
          );
        })}

        {/* MA 20 & MA 50 */}
        {ma20Points && (
          <polyline fill="none" stroke="#38bdf8" strokeWidth="1.4" points={ma20Points} />
        )}
        {ma50Points && (
          <polyline fill="none" stroke="#f59e0b" strokeWidth="1.3" points={ma50Points} />
        )}

        {/* Current Price Tag */}
        <g>
          <line
            x1={padLeft}
            y1={lastY}
            x2={width - padRight}
            y2={lastY}
            stroke="#10b981"
            strokeDasharray="2 3"
            strokeOpacity="0.6"
          />
          <rect
            x={width - padRight + 2}
            y={lastY - 8}
            width={52}
            height={16}
            rx={3}
            fill="#10b981"
          />
          <text
            x={width - padRight + 28}
            y={lastY + 3}
            textAnchor="middle"
            className="fill-slate-950 font-mono text-[10px] font-bold"
          >
            {lastPrice.toFixed(1)}
          </text>
        </g>

        {/* Bottom Date Labels */}
        {[0, Math.floor(bars.length / 2), bars.length - 1].map((idx) => (
          <text
            key={idx}
            x={toX(idx)}
            y={height - 2}
            textAnchor="middle"
            className="fill-slate-500 font-mono text-[10px]"
          >
            {bars[idx]?.date.slice(5)}
          </text>
        ))}
      </svg>

      {/* Legend */}
      <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 bg-sky-400" /> MA 20
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 bg-amber-400" /> MA 50
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Volume
        </span>
      </div>
    </div>
  );
}

