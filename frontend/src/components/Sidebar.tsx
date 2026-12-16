"use client";

import React from "react";
import {
  Sparkles,
  MessageSquareText,
  Bot,
  History,
  Library,
  Building2,
  Calculator,
  GitCompare,
  FileCheck2,
  Activity,
  BrainCircuit,
} from "lucide-react";

export type NavSection =
  | "home"
  | "history"
  | "documents"
  | "company"
  | "quant"
  | "comparisons"
  | "reports"
  | "monitoring";

import { UserRole } from "@/lib/api";

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  userRole?: UserRole;
  collapsed?: boolean;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    title: "AI RESEARCH",
    items: [
      { id: "home", label: "Research Chat", icon: Sparkles },
      { id: "history", label: "Research History", icon: History },
    ],
  },
  {
    title: "INTELLIGENCE & DATA",
    items: [
      { id: "documents", label: "Knowledge Base", icon: Library },
      { id: "company", label: "Company Intelligence", icon: Building2 },
      { id: "quant", label: "Quantitative & DCF", icon: Calculator },
      { id: "comparisons", label: "Stock Screener", icon: GitCompare },
      { id: "reports", label: "Report Studio", icon: FileCheck2 },
    ],
  },
  {
    title: "SYSTEM",
    items: [{ id: "monitoring", label: "System Monitoring", icon: Activity }],
  },
];

export function Sidebar({ active, onSelect, userRole = "analyst", collapsed = false }: SidebarProps) {
  if (collapsed) return null;
  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => {
      if (userRole === "analyst" && (item.id === "documents" || item.id === "monitoring")) {
        return false;
      }
      return true;
    }),
  })).filter((g) => g.items.length > 0);

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-white/[0.07] bg-[#000000] text-[#94A3B8]">
      {/* Brand Header */}
      <div className="flex items-center gap-2.5 border-b border-[#242424] px-4 py-3.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#19C99A] text-white shadow-md shadow-[#3B82F6]/20">
          <BrainCircuit className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold tracking-tight text-[#F1F5F9]">EquityIQ</span>
            <span className="rounded bg-[#3B82F6]/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#3B82F6]">
              AI
            </span>
          </div>
          <div className="truncate text-[10px] text-[#94A3B8]">Financial Intelligence</div>
        </div>
      </div>

      {/* Clean Minimal Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        {visibleGroups.map((group) => (
          <div key={group.title}>
            <div className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-slate-500">
              {group.title}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[12px] font-medium transition-colors ${
                      isActive
                        ? "border border-[#3B82F6]/35 bg-[#0F0F0F] text-[#F1F5F9]"
                        : "text-[#94A3B8] hover:bg-[#0F0F0F]/60 hover:text-[#F1F5F9]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? "text-[#3B82F6]" : "text-slate-500"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isActive && <span className="h-1.5 w-1.5 rounded-full bg-[#19C99A]" />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Workspace Status */}
      <div className="border-t border-white/[0.07] p-3">
        <div className="rounded-lg border border-white/[0.07] bg-[#0F0F0F] px-3 py-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#F1F5F9]">
            <span className="h-2 w-2 rounded-full bg-[#19C99A]" />
            <span>Research Workspace</span>
          </div>
          <div className="mt-0.5 text-[10px] text-[#94A3B8]">
            NSE &amp; BSE Coverage
          </div>
        </div>
      </div>
    </aside>
  );
}
