"use client";

import React, { useEffect, useRef, useState } from "react";
import { RichMarkdown } from "@/components/RichMarkdown";

interface SmoothRichMarkdownProps {
  content: string;
  isStreaming?: boolean;
}

export function SmoothRichMarkdown({
  content,
  isStreaming = false,
}: SmoothRichMarkdownProps) {
  const [shownLen, setShownLen] = useState(0);
  const targetRef = useRef(content);
  targetRef.current = content;

  useEffect(() => {
    if (shownLen >= content.length) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.max(8, now - lastTime);
      lastTime = now;
      setShownLen((prev) => {
        const target = targetRef.current.length;
        if (prev >= target) return prev;
        const remaining = target - prev;
        // Smoothly pace ~120-260 chars/sec with adaptive catch-up for long replies
        const step = Math.max(
          2,
          Math.ceil((dt / 16) * (remaining > 300 ? 6 : remaining > 80 ? 3 : 2))
        );
        return Math.min(target, prev + step);
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [content.length, shownLen]);

  const visibleText = content.slice(0, shownLen);
  const isTyping = shownLen < content.length || isStreaming;

  return (
    <div className="animate-eq-fade">
      <RichMarkdown content={visibleText} />
      {isTyping && (
        <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-[#3B82F6] align-middle" />
      )}
    </div>
  );
}
