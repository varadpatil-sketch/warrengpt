"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { ArrowUp, Bot, Plus, Sparkles, Square } from "lucide-react";
import type { AlphaLensUIMessage } from "@/app/api/chat/route";
import { getAuthHeaders } from "@/lib/api";
import { RichMarkdown } from "@/components/RichMarkdown";

interface AIResearchHomeProps {
  ticker: string;
  onRunDeepResearch: (prompt: string, ticker?: string) => void;
  onRecordQuery?: (query: string, ticker: string) => void;
}

const SUGGESTED_PROMPTS = [
  "Analyze Reliance Industries' 5-year financial performance",
  "Compare HDFC Bank and ICICI Bank financials",
  "What are Tata Motors' key annual report risks?",
  "Evaluate TCS GenAI pipeline and margin outlook",
];

export function AIResearchHome({
  ticker,
  onRunDeepResearch,
  onRecordQuery,
}: AIResearchHomeProps) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, status, stop, setMessages } =
    useChat<AlphaLensUIMessage>({
      transport: new DefaultChatTransport({
        api: "/api/chat",
        headers: () => getAuthHeaders(),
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
    sendMessage({ text: trimmed }, { body: { ticker } });
    onRecordQuery?.(trimmed, ticker);
    setInput("");
  };

  // Empty state: centered Grok-style hero + prompt composer
  if (messages.length === 0) {
    return (
      <div className="mx-auto flex h-[calc(100vh-7.5rem)] max-w-3xl flex-col items-center justify-center px-4">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3B82F6] to-[#19C99A] text-white shadow-lg shadow-[#3B82F6]/20">
          <Sparkles className="h-5 w-5" />
        </div>
        <h1 className="text-center text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
          What do you want to research?
        </h1>
        <p className="mt-1.5 text-center text-xs text-[#94A3B8]">
          Ask about any Indian listed company, financial statement, or market trend.
        </p>

        {/* Grok-style Central Prompt Box */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input);
          }}
          className="mt-7 w-full rounded-2xl border border-white/[0.09] bg-[#0F0F0F] p-3.5 shadow-2xl focus-within:border-[#3B82F6]/70"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend(input);
              }
            }}
            rows={3}
            placeholder="Ask anything about Indian equities..."
            className="w-full resize-none bg-transparent text-sm text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:outline-none"
          />
          <div className="mt-2 flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() =>
                onRunDeepResearch(
                  input.trim() ||
                    `Perform a complete financial analysis of ${ticker} using its annual reports and market data.`,
                  ticker
                )
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#0A0A0A] px-3 py-1 text-[11px] font-medium text-[#94A3B8] transition hover:border-[#3B82F6]/50 hover:text-[#F1F5F9]"
            >
              <Bot className="h-3.5 w-3.5 text-[#3B82F6]" />
              Deep Research
            </button>

            <button
              type="submit"
              disabled={!input.trim() || isBusy}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F1F5F9] text-[#000000] transition hover:bg-white disabled:opacity-35"
              title="Send"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Minimal Suggested Prompts */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {SUGGESTED_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleSend(q)}
              className="rounded-full border border-white/[0.07] bg-[#0F0F0F]/70 px-3.5 py-1.5 text-xs text-[#94A3B8] transition hover:border-[#3B82F6]/50 hover:text-[#F1F5F9]"
            >
              {q}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Active Grok-style conversation view
  return (
    <div className="mx-auto flex h-[calc(100vh-6.5rem)] max-w-3xl flex-col">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-medium text-[#94A3B8]">
          Active context: <strong className="font-mono text-[#F1F5F9]">{ticker}</strong>
        </span>
        <button
          type="button"
          onClick={() => setMessages([])}
          className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0F0F0F] px-2.5 py-1 text-xs text-[#94A3B8] hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" /> New Chat
        </button>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto pr-1 pb-4">
        {messages.map((message) => {
          const isUser = message.role === "user";
          const textContent = message.parts
            .filter((p): p is { type: "text"; text: string } => p.type === "text")
            .map((p) => p.text)
            .join("");

          return (
            <div key={message.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? "bg-[#3B82F6] font-medium text-white"
                    : "border border-white/[0.07] bg-[#0F0F0F] text-[#F1F5F9]"
                }`}
              >
                {isUser ? (
                  <div className="whitespace-pre-wrap">{textContent}</div>
                ) : (
                  <RichMarkdown content={textContent} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(input);
        }}
        className="mt-2 flex items-center gap-2 rounded-2xl border border-white/[0.09] bg-[#0F0F0F] px-3.5 py-2.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a follow-up..."
          disabled={isBusy}
          className="flex-1 bg-transparent text-sm text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:outline-none"
        />
        {isBusy ? (
          <button
            type="button"
            onClick={() => stop()}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F87171]/20 text-[#F87171]"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F1F5F9] text-[#000000] transition hover:bg-white disabled:opacity-35"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  );
}
