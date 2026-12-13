"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { parseBotInsightsRows, type ReviewFilters, type ReviewImport } from "./review-data";

type ReportDates = Pick<ReviewFilters, "from" | "to">;
const ReportDatesContext = createContext<{
  dates?: ReportDates;
  setDates: (dates: ReportDates) => void;
} | null>(null);

export function BotInsightsReportDatesProvider({ children }: { children: ReactNode }) {
  const [dates, setDates] = useState<ReportDates>();
  return <ReportDatesContext.Provider value={{ dates, setDates }}>{children}</ReportDatesContext.Provider>;
}

export function useBotInsightsReportDates() {
  const context = useContext(ReportDatesContext);
  if (!context) throw new Error("Bot Insights report dates are unavailable outside Bot Insights.");
  return context;
}

const requestCache: { report: ReviewImport | null } = { report: null };
let inflight: Promise<ReviewImport> | null = null;

// The same full Juno report backs the review, QA and overview views and the QA
// findings date defaults, so it is fetched once per session and reused across
// mounts. Switching tabs therefore no longer re-requests it; only a forced
// reload (the "Refresh data" action) bypasses the cache.
async function requestReport(): Promise<ReviewImport> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!apiUrl) throw new Error("The Bot Insights backend is not configured.");
  const response = await fetch(apiUrl + "/bot-insights", { cache: "no-store", credentials: "include" });
  const report: unknown = await response.json();
  if (!response.ok) {
    const message = report && typeof report === "object" && "error" in report ? report.error : null;
    throw new Error(typeof message === "string" ? message : "Bot Insights data could not be loaded.");
  }
  return parseBotInsightsRows(report);
}

export function getCachedBotInsightsReport() {
  return requestCache.report;
}

export function loadBotInsightsReport(signal?: AbortSignal, force = false): Promise<ReviewImport> {
  if (force) { requestCache.report = null; inflight = null; }
  else if (requestCache.report) return Promise.resolve(requestCache.report);
  if (inflight) return inflight;

  // The shared request is not bound to any single caller's signal so one remount
  // or StrictMode double-invoke cannot cancel another's fetch; callers guard their
  // own state updates with signal.aborted.
  const pending = requestReport().then((report) => {
    if (inflight === pending) { requestCache.report = report; inflight = null; }
    return report;
  }).catch((cause) => {
    if (inflight === pending) inflight = null;
    throw cause;
  });
  inflight = pending;
  void signal;
  return pending;
}
