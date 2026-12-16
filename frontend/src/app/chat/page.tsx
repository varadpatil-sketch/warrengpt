"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, TrendingUp } from "lucide-react";
import { VercelChatbot } from "@/components/VercelChatbot";

export default function DedicatedChatPage() {
  const [ticker, setTicker] = useState("RELIANCE.NS");

  return (
    <div className="min-h-screen bg-[#000000] text-gray-100">
      <header className="border-b border-gray-800 bg-[#000000]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-white">AlphaLens AI · Copilot</span>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 bg-[#121212] px-3 py-1.5 text-xs font-medium text-gray-200 hover:border-cyan-500/50 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Terminal
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <VercelChatbot ticker={ticker} onTickerChange={setTicker} />
      </main>
    </div>
  );
}

