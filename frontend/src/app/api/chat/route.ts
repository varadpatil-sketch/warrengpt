import { createUIMessageStream, createUIMessageStreamResponse, UIMessage } from "ai";
import type { EquityDashboardData } from "@/components/EquityDashboardWidget";

export const maxDuration = 30;

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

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

      const resp = await fetch(`${BACKEND_URL}/api/v1/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ticker,
          messages: backendMessages,
          top_k: 4,
          include_live_market: true,
        }),
      });

      if (!resp.ok) {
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

      const data: {
        ticker: string;
        reply: string;
        citations: BackendCitation[];
        llm_provider: string;
        dashboard?: EquityDashboardData | null;
      } = await resp.json();

      if (data.dashboard) {
        writer.write({
          type: "data-dashboard",
          data: data.dashboard,
        });
      }

      if (data.citations?.length) {
        writer.write({
          type: "data-citations",
          data: {
            ticker: data.ticker,
            provider: data.llm_provider,
            citations: data.citations,
          },
        });
      }

      const textId = `txt-${Date.now()}`;
      writer.write({ type: "text-start", id: textId });

      // Stream tokens in small chunks for responsive Vercel AI SDK typing UX
      const tokens = data.reply.split(/(\s+)/);
      for (let i = 0; i < tokens.length; i += 3) {
        const chunk = tokens.slice(i, i + 3).join("");
        writer.write({ type: "text-delta", id: textId, delta: chunk });
        await new Promise((r) => setTimeout(r, 12));
      }

      writer.write({ type: "text-end", id: textId });
      writer.write({ type: "finish" });
    },
  });

  return createUIMessageStreamResponse({ stream });
}

