"use client";

import { useEffect, useState } from "react";

export function useQaFindings<T>(path: string, delay = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const origin = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
        if (!origin) throw new Error("The Bot Insights backend is not configured.");
        const response = await fetch(origin + "/bot-insights/qa-findings" + path, {
          credentials: "include", cache: "no-store", signal: controller.signal,
        });
        const body = await response.json();
        if (!response.ok) throw new Error(typeof body?.error === "string" ? body.error : "QA findings are unavailable.");
        if (!controller.signal.aborted) setResult({ path, attempt, data: body });
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ path, attempt, error: cause instanceof Error &&
          !(cause instanceof SyntaxError) ? cause.message : "QA findings could not be loaded." });
      }
    }
    const timer = window.setTimeout(load, delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [path, attempt, delay]);
  const current = result?.path === path && result.attempt === attempt ? result : undefined;
  return { data: current?.data, error: current?.error, lastData: result?.data, retry: () => setAttempt((n) => n + 1) };
}
