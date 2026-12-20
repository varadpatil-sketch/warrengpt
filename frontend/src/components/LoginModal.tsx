"use client";

import React, { useState } from "react";
import { Shield, UserCheck, X } from "lucide-react";
import { AuthUser, loginUser } from "@/lib/api";

interface LoginModalProps {
  isOpen: boolean;
  currentUser: AuthUser;
  required?: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginModal({
  isOpen,
  currentUser,
  required = false,
  onClose,
  onAuthenticated,
}: LoginModalProps) {
  const [email, setEmail] = useState(currentUser.email);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleLogin = async (targetEmail: string, targetPassword: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await loginUser(targetEmail, targetPassword);
      onAuthenticated(res.user);
      onClose();
    } catch {
      setError("Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0F0F0F] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#F1F5F9]">
              <Shield className="h-4 w-4 text-[#3B82F6]" />
              WarrenGPT — Workspace Authentication
            </div>
            {required && (
              <p className="mt-1 text-[11px] text-[#94A3B8]">
                Select Analyst or Admin to sign in to WarrenGPT and save your workspace chats.
              </p>
            )}
          </div>
          {!required && (
            <button type="button" onClick={onClose} className="text-[#94A3B8] hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleLogin("admin@equityiq.ai", "admin123")}
            className={`rounded-xl border p-3 text-left transition ${
              currentUser.role === "admin"
                ? "border-[#19C99A] bg-[#19C99A]/10"
                : "border-white/[0.08] bg-[#0A0A0A] hover:border-[#19C99A]/50"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#19C99A]">
              <Shield className="h-3.5 w-3.5" /> Admin
            </div>
            <div className="mt-1 text-[10px] text-[#94A3B8]">
              Full RAG evidence, confidential memos, KB upload &amp; audit logs.
            </div>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => handleLogin("analyst@equityiq.ai", "analyst123")}
            className={`rounded-xl border p-3 text-left transition ${
              currentUser.role === "analyst"
                ? "border-[#3B82F6] bg-[#3B82F6]/10"
                : "border-white/[0.08] bg-[#0A0A0A] hover:border-[#3B82F6]/50"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#3B82F6]">
              <UserCheck className="h-3.5 w-3.5" /> Analyst
            </div>
            <div className="mt-1 text-[10px] text-[#94A3B8]">
              Answer-only Copilot, public filings &amp; restricted MNPI guardrails.
            </div>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleLogin(email, password);
          }}
          className="space-y-3 border-t border-white/[0.07] pt-4 text-xs"
        >
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (admin@equityiq.ai or analyst@equityiq.ai)"
            className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0A] px-3 py-2 text-white focus:border-[#3B82F6] focus:outline-none"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-lg border border-white/[0.08] bg-[#0A0A0A] px-3 py-2 text-white focus:border-[#3B82F6] focus:outline-none"
          />
          {error && <div className="text-[11px] text-[#F87171]">{error}</div>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#3B82F6] py-2 font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}

