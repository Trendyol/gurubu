"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { parseBotInsightsRows, type ReviewFilters } from "./review-data";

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

export async function loadBotInsightsReport(signal?: AbortSignal) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
  if (!apiUrl) throw new Error("The Bot Insights backend is not configured.");
  const response = await fetch(apiUrl + "/bot-insights", {
    cache: "no-store", credentials: "include", signal,
  });
  const report: unknown = await response.json();
  if (!response.ok) {
    const message = report && typeof report === "object" && "error" in report ? report.error : null;
    throw new Error(typeof message === "string" ? message : "Bot Insights data could not be loaded.");
  }
  return parseBotInsightsRows(report);
}
