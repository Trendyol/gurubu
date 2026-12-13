"use client";

import { useEffect, useState } from "react";

const findingsCache = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

export function readQaFindingsCache<T>(path: string): T | undefined {
  if (!path) return undefined;
  return findingsCache.get(path) as T | undefined;
}

async function fetchFindings<T>(path: string, signal: AbortSignal) {
  const origin = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!origin) throw new Error("The Bot Insights backend is not configured.");
  let pending = inflight.get(path);
  if (!pending) {
    pending = fetch(origin + "/bot-insights/qa-findings" + path, {
      credentials: "include", cache: "no-store",
    }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) {
        throw new Error(typeof body?.error === "string" ? body.error : "QA findings are unavailable.");
      }
      findingsCache.set(path, body);
      return body;
    }).finally(() => {
      if (inflight.get(path) === pending) inflight.delete(path);
    });
    inflight.set(path, pending);
  }
  const body = await pending;
  if (signal.aborted) return null;
  return body as T;
}

export function useQaFindings<T>(path: string, delay = 0, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; data?: T; error?: string }>();
  const cached = enabled && path && attempt === 0 ? readQaFindingsCache<T>(path) : undefined;

  useEffect(() => {
    if (!enabled || !path) return;
    if (attempt === 0 && findingsCache.has(path)) return;

    const controller = new AbortController();
    async function load() {
      try {
        const body = await fetchFindings<T>(path, controller.signal);
        if (body !== null) setResult({ path, attempt, data: body });
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ path, attempt, error: cause instanceof Error &&
          !(cause instanceof SyntaxError) ? cause.message : "QA findings could not be loaded." });
      }
    }
    const timer = window.setTimeout(load, delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [path, attempt, delay, enabled]);

  const matched = result?.path === path && result.attempt === attempt ? result : undefined;
  const data = matched?.data ?? cached;
  const error = matched?.error;
  return {
    data,
    error,
    lastData: data ?? result?.data,
    retry: () => {
      findingsCache.delete(path);
      inflight.delete(path);
      setAttempt((n) => n + 1);
    },
  };
}