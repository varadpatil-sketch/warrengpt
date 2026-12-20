"use client";

import React, { useEffect, useState } from "react";
import { Bot, ChevronDown, ChevronUp, Loader2 } from "lucide-react";

export interface ThinkingStep {
  id: string;
  label: string;
  toolCount: number;
  detail?: string;
  status?: "running" | "done";
}

interface AgenticThinkingProcessProps {
  steps: ThinkingStep[];
  isRunning?: boolean;
  defaultOpen?: boolean;
}

export function AgenticThinkingProcess({
  steps,
  isRunning = false,
  defaultOpen = false,
}: AgenticThinkingProcessProps) {
  const [open, setOpen] = useState(defaultOpen || isRunning);
  const [expandedStep, setExpandedStep] = useState<string | null>(null);
  const [visibleSteps, setVisibleSteps] = useState<number>(
    isRunning ? 1 : steps.length
  );

  // Stagger thinking steps smoothly when running so they glide in sequentially
  useEffect(() => {
    if (!isRunning) {
      setVisibleSteps(steps.length);
      return;
    }
    setVisibleSteps((prev) => Math.max(1, prev));
    if (visibleSteps >= steps.length) return;
    const t = setTimeout(() => {
      setVisibleSteps((prev) => Math.min(steps.length, prev + 1));
    }, 180);
    return () => clearTimeout(t);
  }, [isRunning, steps.length, visibleSteps]);

  if (!steps.length && !isRunning) return null;

  const shownSteps = steps.slice(0, visibleSteps);

  return (
    <div className="animate-eq-fade mb-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 text-xs font-medium text-[#94A3B8] transition-colors duration-200 hover:text-[#F1F5F9]"
      >
        {isRunning ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B82F6]" />
        ) : (
          <Bot className="h-3.5 w-3.5 text-[#94A3B8]" />
        )}
        <span className={isRunning ? "animate-pulse text-[#CBD5E1]" : ""}>
          Agentic thinking process
        </span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 transition-transform duration-200" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 transition-transform duration-200" />
        )}
      </button>

      <div
        className={`grid transition-all duration-300 ease-out ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <div className="overflow-hidden">
          <div className="mt-2.5 ml-1.5 space-y-2 border-l border-white/[0.12] pl-4">
            {shownSteps.map((step, idx) => {
              const isStepExpanded = expandedStep === step.id;
              const stepRunning =
                step.status === "running" ||
                (isRunning && idx === shownSteps.length - 1);
              return (
                <div
                  key={step.id}
                  className="animate-eq-fade text-xs"
                  style={{ animationDelay: `${idx * 60}ms` }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedStep(isStepExpanded ? null : step.id)
                    }
                    className="flex w-full items-center justify-between gap-4 py-0.5 text-left transition-colors duration-200 hover:text-white"
                  >
                    <span
                      className={
                        stepRunning
                          ? "animate-pulse font-medium text-[#94A3B8]"
                          : "font-medium text-[#E2E8F0]"
                      }
                    >
                      {step.label}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[#94A3B8]">
                      {step.toolCount}{" "}
                      {step.toolCount === 1 ? "tool call" : "tool calls"}
                      {step.detail && (
                        <ChevronDown
                          className={`h-3 w-3 transition-transform duration-200 ${
                            isStepExpanded ? "rotate-180" : ""
                          }`}
                        />
                      )}
                    </span>
                  </button>
                  {isStepExpanded && step.detail && (
                    <div className="animate-eq-fade mt-1 rounded-lg border border-white/[0.06] bg-[#0A0A0A] px-2.5 py-1.5 font-mono text-[11px] text-[#94A3B8]">
                      {step.detail}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
