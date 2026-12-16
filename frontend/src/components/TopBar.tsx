"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpDown,
  ChevronDown,
  PanelLeft,
  Search,
  Shield,
  UserCheck,
} from "lucide-react";
import {
  AuthUser,
  IndianStockResult,
  searchIndianUniverse,
  UniverseSortOption,
} from "@/lib/api";

interface TopBarProps {
  ticker: string;
  exchange: "NSE" | "BSE";
  onExchangeChange: (ex: "NSE" | "BSE") => void;
  onSelectTicker: (ticker: string) => void;
  onToggleSidebar?: () => void;
  user: AuthUser;
  onOpenAuth: () => void;
}

export function TopBar({
  ticker,
  exchange,
  onExchangeChange,
  onSelectTicker,
  onToggleSidebar,
  user,
  onOpenAuth,
}: TopBarProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<IndianStockResult[]>([]);
  const [sortBy, setSortBy] = useState<UniverseSortOption>("alpha_asc");
  const [visibleCount, setVisibleCount] = useState(60);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    setVisibleCount(60);
    const timer = setTimeout(() => {
      searchIndianUniverse(query, exchange, 3000, sortBy)
        .then((res) => setResults(res.results))
        .catch(() => {});
    }, 120);
    return () => clearTimeout(timer);
  }, [query, exchange, sortBy]);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-white/[0.07] bg-[#000000]/95 px-4 sm:px-6 backdrop-blur">
      {/* Sidebar Toggle + Global Company / Document Search */}
      <div className="flex w-full max-w-xl items-center gap-2.5">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title="Toggle Sidebar"
            className="rounded-lg border border-white/[0.07] bg-[#0F0F0F] p-1.5 text-[#94A3B8] hover:text-white"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}
        <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
        <input
          ref={inputRef}
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            setQuery(e.target.value.toUpperCase());
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && query.trim()) {
              e.preventDefault();
              setOpen(false);
              onSelectTicker(query.trim());
              setQuery("");
            }
          }}
          placeholder={`Search companies, filings, or NSE/BSE symbols... (Active: ${ticker})`}
          className="w-full rounded-lg border border-[#242424] bg-[#0F0F0F] py-1.5 pl-9 pr-14 text-xs text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#3B82F6] focus:outline-none"
        />
        <span className="pointer-events-none absolute right-2.5 top-1.5 rounded border border-[#242424] bg-[#000000] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]">
          ⌘ K
        </span>

        {open && results.length > 0 && (
          <div className="absolute left-0 right-0 top-10 z-50 overflow-hidden rounded-xl border border-[#242424] bg-[#0A0A0A] shadow-2xl">
            {/* Sort Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.07] bg-[#060606] px-2.5 py-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-[#94A3B8]">
                <ArrowUpDown className="h-3 w-3" />
                Sort · {results.length.toLocaleString()} stocks
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "alpha_asc", label: "A–Z" },
                    { id: "alpha_desc", label: "Z–A" },
                    { id: "mcap_desc", label: "Market Cap ↓" },
                    { id: "mcap_asc", label: "Market Cap ↑" },
                  ] as const
                ).map((opt) => {
                  const active = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSortBy(opt.id);
                      }}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${
                        active
                          ? "bg-[#3B82F6] text-white"
                          : "bg-white/[0.05] text-[#94A3B8] hover:bg-white/[0.1] hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="max-h-72 overflow-y-auto p-1.5"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
                  setVisibleCount((prev) => Math.min(results.length, prev + 60));
                }
              }}
            >
              {results.slice(0, visibleCount).map((item) => (
                <button
                  key={item.ticker}
                  type="button"
                  onMouseDown={() => {
                    setQuery("");
                    setOpen(false);
                    onSelectTicker(item.ticker);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-white/[0.05]"
                >
                  <div className="truncate pr-3">
                    <span className="font-mono font-bold text-[#3B82F6]">
                      {item.ticker}
                    </span>
                    <div className="truncate text-[11px] text-[#94A3B8]">
                      {item.name}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.market_cap_cr != null && (
                      <span className="rounded bg-[#141414] px-1.5 py-0.5 font-mono text-[10px] text-[#CBD5E1]">
                        {item.market_cap_cr >= 100000
                          ? `₹${(item.market_cap_cr / 100000).toFixed(2)}L Cr`
                          : `₹${item.market_cap_cr.toLocaleString("en-IN")} Cr`}
                      </span>
                    )}
                    <span className="rounded bg-[#000000] px-1.5 py-0.5 font-mono text-[10px] text-[#19C99A]">
                      {item.exchange}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
        </div>
      </div>

      {/* Right Market Context & Profile */}
      <div className="flex items-center gap-2.5">
        <div className="relative">
          <select
            value={exchange}
            onChange={(e) => onExchangeChange(e.target.value as "NSE" | "BSE")}
            className="appearance-none rounded-lg border border-white/[0.08] bg-[#0F0F0F] py-1.5 pl-3 pr-7 font-mono text-xs font-semibold text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value="NSE">NSE</option>
            <option value="BSE">BSE</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
        </div>

        <button
          type="button"
          onClick={onOpenAuth}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
            user.role === "admin"
              ? "border-[#19C99A]/40 bg-[#19C99A]/10 text-[#19C99A]"
              : "border-[#3B82F6]/40 bg-[#3B82F6]/10 text-[#60A5FA]"
          }`}
          title="Switch Role / Sign In"
        >
          {user.role === "admin" ? (
            <Shield className="h-3.5 w-3.5" />
          ) : (
            <UserCheck className="h-3.5 w-3.5" />
          )}
          <span className="uppercase font-mono text-[10px]">{user.role}</span>
        </button>
      </div>
    </header>
  );
}
