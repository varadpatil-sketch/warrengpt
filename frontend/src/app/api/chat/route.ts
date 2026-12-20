import { createUIMessageStream, createUIMessageStreamResponse, UIMessage } from "ai";
import type { EquityDashboardData } from "@/components/EquityDashboardWidget";

export const maxDuration = 30;

const BACKEND_URL =
  process.env.BACKEND_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:8001";

interface BackendCitation {
  citation_id: string;
  title: string;
  ticker: string;
  filing_type: string;
  fiscal_year: number;
  section: string;
  rerank_score: number;
  excerpt: string;
}

export type AlphaLensUIMessage = UIMessage<
  never,
  {
    citations: {
      ticker: string;
      provider: string;
      citations: BackendCitation[];
    };
    dashboard: EquityDashboardData;
  }
>;

function extractTextFromUIMessage(msg: UIMessage): string {
  if (!Array.isArray(msg.parts)) return "";
  return msg.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
}

export async function POST(req: Request) {
  const body = await req.json();
  const messages: UIMessage[] = body.messages || [];
  const ticker: string = (body.ticker || "RELIANCE.NS").toUpperCase();
  const authHeader = req.headers.get("authorization");

  const backendMessages = messages
    .map((m) => ({
      role: m.role,
      content: extractTextFromUIMessage(m),
    }))
    .filter((m) => m.content.trim().length > 0);

  const stream = createUIMessageStream<AlphaLensUIMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: "start" });

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authHeader) headers["Authorization"] = authHeader;

      const reqBody = JSON.stringify({
        ticker,
        messages: backendMessages,
        top_k: 3,
        include_live_market: true,
      });

      let resp = await fetch(`${BACKEND_URL}/api/v1/chat/stream`, {
        method: "POST",
        headers,
        body: reqBody,
      });

      // If a stale/expired token was sent, retry cleanly as default Analyst session
      if (resp.status === 401 && authHeader) {
        resp = await fetch(`${BACKEND_URL}/api/v1/chat/stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: reqBody,
        });
      }

      if (!resp.ok || !resp.body) {
        const errText = await resp.text();
        const errId = `err-${Date.now()}`;
        writer.write({ type: "text-start", id: errId });
        writer.write({
          type: "text-delta",
          id: errId,
          delta: `Backend RAG Chat error (${resp.status}): ${errText}`,
        });
        writer.write({ type: "text-end", id: errId });
        writer.write({ type: "finish" });
        return;
      }

      const textId = `txt-${Date.now()}`;
      let textStarted = false;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() || "";

        for (const ev of events) {
          const line = ev
            .split(/\r?\n/)
            .find((l) => l.startsWith("data: "));
          if (!line) continue;
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.type === "dashboard" && parsed.data) {
              writer.write({ type: "data-dashboard", data: parsed.data });
            } else if (parsed.type === "citations" && parsed.citations?.length) {
              writer.write({
                type: "data-citations",
                data: {
                  ticker: parsed.ticker || ticker,
                  provider: parsed.provider || "gemini",
                  citations: parsed.citations,
                },
              });
            } else if (parsed.type === "delta" && typeof parsed.text === "string") {
              if (!textStarted) {
                writer.write({ type: "text-start", id: textId });
                textStarted = true;
              }
              // Smooth ChatGPT-like pacing even when backend emits large chunks or cache hits
              const pieces = parsed.text.split(/(\s+)/);
              if (pieces.length <= 4) {
                writer.write({ type: "text-delta", id: textId, delta: parsed.text });
              } else {
                for (let i = 0; i < pieces.length; i += 3) {
                  const sub = pieces.slice(i, i + 3).join("");
                  if (sub) {
                    writer.write({ type: "text-delta", id: textId, delta: sub });
                    await new Promise((r) => setTimeout(r, 14));
                  }
                }
              }
            }
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }

      if (!textStarted) {
        writer.write({ type: "text-start", id: textId });
      }
      writer.write({ type: "text-end", id: textId });
      writer.write({ type: "finish" });
    },
  });

  return createUIMessageStreamResponse({ stream });
}

