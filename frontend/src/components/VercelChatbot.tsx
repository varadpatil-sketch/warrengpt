"use client";

import React, { useRef, useEffect, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Bot,
  User,
  Send,
  Square,
  Sparkles,
  FileText,
  Trash2,
  Search,
} from "lucide-react";
import type { AlphaLensUIMessage } from "@/app/api/chat/route";
import { IndianStockResult, searchIndianUniverse } from "@/lib/api";

interface VercelChatbotProps {
  ticker: string;
  onTickerChange?: (ticker: string) => void;
}

const SUGGESTED_PROMPTS = [
  "Summarize the latest revenue drivers, EBITDA margins, and management guidance.",
  "What are the top Item 1A regulatory, CapEx, and competitive risks?",
  "How does the current technical trend (RSI, MACD) compare to fundamentals?",
  "Give me a concise bull vs. bear thesis with filing citations.",
];

const TICKER_OPTIONS = ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS"];

export function VercelChatbot({ ticker, onTickerChange }: VercelChatbotProps) {
  const [input, setInput] = useState("");
  const [customTicker, setCustomTicker] = useState("");
  const [searchResults, setSearchResults] = useState<IndianStockResult[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      searchIndianUniverse(customTicker, "NSE", 15)
        .then((res) => setSearchResults(res.results))
        .catch(() => {});
    }, 120);
    return () => clearTimeout(timer);
  }, [customTicker]);

  const { messages, sendMessage, status, stop, setMessages, error } =
    useChat<AlphaLensUIMessage>({
      transport: new DefaultChatTransport({
        api: "/api/chat",
      }),
    });

  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, status]);

  const handleSend = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    sendMessage(
      { text: trimmed },
      { body: { ticker: ticker.toUpperCase() } }
    );
    setInput("");
  };

  return (
    <div className="flex h-[680px] flex-col overflow-hidden rounded-2xl border border-gray-800 bg-[#0F0F0F] shadow-2xl">
      {/* Chatbot Header (Vercel Chatbot Template Style) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 bg-[#000000]/90 px-5 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/15 text-cyan-400">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white">AlphaLens AI Copilot</h2>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                Vercel AI SDK
              </span>
            </div>
            <p className="text-[11px] text-gray-400">
              Grounded in Qdrant + BM25 NSE/BSE Filings &amp; Live Market Technicals
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-gray-800 bg-[#0F0F0F] p-1">
            {TICKER_OPTIONS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTickerChange?.(t)}
                className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition ${
                  ticker === t
                    ? "bg-cyan-500 text-slate-950"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                {t.replace(".NS", "")}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-gray-500" />
            <input
              value={customTicker || ticker}
              onFocus={() => setShowDropdown(true)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
              onChange={(e) => {
                setCustomTicker(e.target.value.toUpperCase());
                setShowDropdown(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && customTicker.trim()) {
                  e.preventDefault();
                  setShowDropdown(false);
                  onTickerChange?.(customTicker.trim());
                  setCustomTicker("");
                }
              }}
              placeholder="Search 50+ NSE/BSE..."
              className="w-44 rounded-lg border border-gray-800 bg-[#0F0F0F] py-1.5 pl-8 pr-2.5 font-mono text-[11px] font-semibold text-white focus:border-cyan-500 focus:outline-none"
            />
            {showDropdown && searchResults.length > 0 && (
              <div className="absolute right-0 top-9 z-40 max-h-60 w-64 overflow-y-auto rounded-xl border border-gray-700 bg-[#0F0F0F] p-1 shadow-2xl">
                {searchResults.map((item) => (
                  <button
                    key={item.ticker}
                    type="button"
                    onMouseDown={() => {
                      setCustomTicker("");
                      setShowDropdown(false);
                      onTickerChange?.(item.ticker);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-gray-800"
                  >
                    <div className="truncate pr-2">
                      <span className="font-mono font-bold text-cyan-400">{item.ticker}</span>
                      <div className="truncate text-[10px] text-gray-400">{item.name}</div>
                    </div>
                    <span className="shrink-0 rounded bg-gray-800 px-1.5 py-0.5 text-[10px] text-gray-300">
                      {item.exchange}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Clear conversation"
              className="rounded-lg border border-gray-800 p-1.5 text-gray-400 hover:border-gray-700 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto px-5 py-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-10 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-gray-800 bg-[#000000] text-cyan-400 shadow-lg">
              <Sparkles className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-white">
              Ask anything about {ticker}
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-gray-400">
              Powered by Vercel AI SDK streaming (`useChat`) and our Hybrid RAG
              pipeline over 10-K filings, earnings transcripts, and live technicals.
            </p>

            <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="rounded-xl border border-gray-800 bg-[#000000] p-3.5 text-left text-xs text-gray-300 transition hover:border-cyan-500/40 hover:bg-cyan-500/5 hover:text-white"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => {
            const isUser = message.role === "user";
            return (
              <div
                key={message.id}
                className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
              >
                {!isUser && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/15 text-cyan-400">
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`max-w-[82%] space-y-2.5 rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? "bg-cyan-500 text-slate-950 font-medium"
                      : "border border-gray-800 bg-[#000000] text-gray-200"
                  }`}
                >
                  {message.parts.map((part, idx) => {
                    if (part.type === "text") {
                      return (
                        <div key={idx} className="whitespace-pre-wrap">
                          {part.text}
                        </div>
                      );
                    }
                    if (part.type === "data-citations") {
                      const { citations, ticker: citedTicker } = part.data;
                      return (
                        <div
                          key={idx}
                          className="mt-2 border-t border-gray-800/90 pt-2.5"
                        >
                          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-gray-400">
                            <FileText className="h-3 w-3 text-emerald-400" />
                            <span>Retrieved SEC Sources ({citedTicker})</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {citations.map((c) => (
                              <span
                                key={c.citation_id}
                                title={c.excerpt}
                                className="inline-flex items-center gap-1 rounded-md border border-gray-800 bg-[#0F0F0F] px-2 py-1 font-mono text-[10px] text-cyan-300"
                              >
                                <strong>[{c.citation_id}]</strong>
                                <span className="text-gray-300">
                                  {c.filing_type} FY{c.fiscal_year}
                                </span>
                                <span className="text-emerald-400">
                                  {c.rerank_score.toFixed(2)}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })}
                </div>

                {isUser && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-gray-700 bg-gray-800 text-gray-300">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error.message}
          </div>
        )}
      </div>

      {/* Input Composer (Vercel Chatbot Template Footer) */}
      <div className="border-t border-gray-800 bg-[#000000]/90 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input);
          }}
          className="flex items-center gap-2.5"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask AlphaLens Copilot about ${ticker} filings, margins, or technicals...`}
            disabled={isBusy}
            className="flex-1 rounded-xl border border-gray-700 bg-[#0F0F0F] px-4 py-2.5 text-sm text-white placeholder-gray-500 focus:border-cyan-500 focus:outline-none disabled:opacity-60"
          />
          {isBusy ? (
            <button
              type="button"
              onClick={() => stop()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

