"use client";

import React, { useEffect, useState } from "react";
import { Filter, Play } from "lucide-react";
import { API_BASE } from "@/lib/api";

interface StockScreenerViewProps {
  onSelectAndAnalyze: (ticker: string) => void;
}

export function StockScreenerView({ onSelectAndAnalyze }: StockScreenerViewProps) {
  const [sector, setSector] = useState("");
  const [maxPe, setMaxPe] = useState("");
  const [minMargin, setMinMargin] = useState("");
  const [data, setData] = useState<{
    sql_executed: string;
    match_count: number;
    peers: Array<Record<string, any>>;
  } | null>(null);

  const runScreen = async () => {
    const params = new URLSearchParams({ limit: "25" });
    if (sector.trim()) params.set("sector", sector.trim());
    if (maxPe.trim()) params.set("max_pe", maxPe.trim());
    if (minMargin.trim()) params.set("min_margin_pct", minMargin.trim());

    const res = await fetch(`${API_BASE}/api/v1/market/screener?${params.toString()}`);
    if (res.ok) {
      setData(await res.json());
    }
  };

  useEffect(() => {
    runScreen();
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-400">
          EQUITY SCREENER
        </div>
        <h1 className="text-2xl font-bold text-white">NSE / BSE Stock Explorer</h1>
        <p className="text-xs text-slate-400">
          Screen Indian equities by sector, valuation, and profitability, and launch deep research on any match.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-[#0F0F0F] p-4">
        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Sector</label>
          <select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#000000] px-3 py-1.5 text-xs text-white focus:border-blue-500 focus:outline-none"
          >
            <option value="">All Sectors</option>
            <option value="Banking">Banking &amp; Financial Services</option>
            <option value="IT">IT Services</option>
            <option value="Energy">Energy &amp; Telecom</option>
            <option value="Automobiles">Automobiles</option>
            <option value="Pharmaceuticals">Pharmaceuticals</option>
            <option value="Metals">Metals &amp; Mining</option>
            <option value="FMCG">FMCG</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Max P/E Ratio</label>
          <input
            type="number"
            value={maxPe}
            onChange={(e) => setMaxPe(e.target.value)}
            placeholder="e.g. 30"
            className="w-28 rounded-lg border border-slate-700 bg-[#000000] px-3 py-1.5 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Min Profit Margin (%)</label>
          <input
            type="number"
            value={minMargin}
            onChange={(e) => setMinMargin(e.target.value)}
            placeholder="e.g. 12"
            className="w-36 rounded-lg border border-slate-700 bg-[#000000] px-3 py-1.5 font-mono text-xs text-white focus:border-blue-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={runScreen}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <Filter className="h-3.5 w-3.5" />
          Run SQL Screen
        </button>
      </div>

      {data && (
        <div className="rounded-xl border border-slate-800 bg-[#0F0F0F] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              {data.match_count} Equities Matched
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-500">
                  <th className="py-2 pr-3">Ticker</th>
                  <th className="py-2 pr-3">Company</th>
                  <th className="py-2 pr-3">Sector</th>
                  <th className="py-2 pr-3 text-right">Price</th>
                  <th className="py-2 pr-3 text-right">P/E</th>
                  <th className="py-2 pr-3 text-right">Margin</th>
                  <th className="py-2 pr-3 text-right">MCap (Cr)</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.peers.map((p) => (
                  <tr key={p.ticker} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-mono font-bold text-blue-400">{p.ticker}</td>
                    <td className="py-2.5 pr-3 text-slate-200">{p.company_name}</td>
                    <td className="py-2.5 pr-3 text-slate-400">{p.sector}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-slate-200">₹{p.price}</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-slate-300">{p.pe_ratio}x</td>
                    <td className="py-2.5 pr-3 text-right font-mono text-emerald-400">
                      {p.profit_margin_pct}%
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono text-slate-300">
                      ₹{Number(p.market_cap_cr).toLocaleString()}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectAndAnalyze(p.ticker)}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-500/15 px-2.5 py-1 text-[11px] font-semibold text-blue-400 hover:bg-blue-500/25"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Analyze
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

