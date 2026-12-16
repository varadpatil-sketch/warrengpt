"use client";

import React from "react";

interface RichMarkdownProps {
  content: string;
  onCitationClick?: (citationId: string) => void;
}

function renderInline(text: string, onCitationClick?: (cid: string) => void): React.ReactNode[] {
  // Split by **bold**, `code`, and [C#] citations
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[C\d+\])/g);
  return parts.map((part, idx) => {
    const citeMatch = part.match(/^\[(C\d+)\]$/);
    if (citeMatch) {
      const cid = citeMatch[1];
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onCitationClick?.(cid)}
          className="mx-0.5 inline-flex items-center rounded bg-[#3B82F6]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#60A5FA] transition hover:bg-[#3B82F6]/35"
        >
          {part}
        </button>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#F1F5F9]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[11px] text-[#19C99A]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function RichMarkdown({ content, onCitationClick }: RichMarkdownProps) {
  const lines = content.split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Markdown Table detection
    if (trimmed.startsWith("|") && i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
        .map((l) =>
          l
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim())
        );
      if (rows.length > 0) {
        const [header, ...body] = rows;
        elements.push(
          <div
            key={`tbl-${i}`}
            className="my-2 overflow-x-auto rounded-lg border border-white/[0.07] bg-[#0A0A0A] p-2.5"
          >
            <table className="w-full text-left font-mono text-[11px]">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#94A3B8]">
                  {header.map((h, hi) => (
                    <th key={hi} className="py-1.5 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[#F1F5F9]">
                {body.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci} className="py-1.5 pr-3">
                        {renderInline(cell, onCitationClick)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      elements.push(
        <div
          key={`h-${i}`}
          className={`mt-2 font-bold text-[#F1F5F9] ${
            level === 1 ? "text-sm" : level === 2 ? "text-[13px]" : "text-xs text-[#60A5FA]"
          }`}
        >
          {renderInline(hMatch[2], onCitationClick)}
        </div>
      );
      i++;
      continue;
    }

    // Bullet lists
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 pl-3">
          {items.map((it, idx) => (
            <li key={idx} className="flex gap-2 text-[#CBD5E1]">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#3B82F6]" />
              <span>{renderInline(it, onCitationClick)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Standard paragraph
    elements.push(
      <p key={`p-${i}`} className="leading-relaxed text-[#CBD5E1]">
        {renderInline(trimmed, onCitationClick)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1.5">{elements}</div>;
}

