import type { ReactNode } from "react";
import { BotInsightsReportDatesProvider } from "./bot-insights-report";

export default function BotInsightsLayout({ children }: { children: ReactNode }) {
  return <BotInsightsReportDatesProvider>{children}</BotInsightsReportDatesProvider>;
}
