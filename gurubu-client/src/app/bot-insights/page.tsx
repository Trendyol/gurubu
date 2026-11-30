import type { Metadata } from "next";
import Dashboard from "./dashboard";

export const metadata: Metadata = {
  title: "Code Review Bot | Bot Insights",
  description: "Review approval coverage and investigate merge requests by risk score.",
};

export default function BotInsightsPage() {
  return <Dashboard />;
}
