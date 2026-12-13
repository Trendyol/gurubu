import { IconArrowDownRight, IconArrowUpRight, IconMinus } from "@tabler/icons-react";
import PerformanceTrend, { type TrendMetric } from "./performance-trend";
import type { FindingsList, FindingWeek } from "./qa-findings-data";
import styles from "./review-performance.module.css";

const dayMs = 86_400_000;
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const value = (week: FindingWeek) => week.qaReportMrCount || week.findingCount ? week.findingCount : null;
const metrics = {
  findings: {
    label: "Findings", unit: "count", value,
    sample: (week) => `${week.affectedMrCount} affected MRs · ${week.qaReportMrCount} of ${week.mrCount} MRs with a QA report`,
  },
} satisfies Record<string, TrendMetric<FindingWeek>>;

export default function QaIssueTrend({ trend, category, status }: {
  trend: NonNullable<FindingsList["trend"]>; category: string; status: string;
}) {
  const firstDay = Date.parse(trend.from);
  const lastDay = Date.parse(trend.to);
  let [previous, latest] = trend.weeks.filter(({ week }) => week >= firstDay && week + 6 * dayMs <= lastDay).slice(-2);
  let period = "Full weeks";
  const matching = trend.matchingWeekdays;
  if ((!previous || !latest || value(previous) === null || value(latest) === null) && matching) {
    ({ previous, latest } = matching);
    period = matching.from === matching.to ? `${weekday.format(matching.from)} only`
      : `${weekday.format(matching.from)}–${weekday.format(matching.to)}`;
  }
  const previousValue = previous ? value(previous) : null;
  const latestValue = latest ? value(latest) : null;
  let comparison = <p className={styles.trendChange}>Not enough QA data in comparable weeks to show direction.</p>;
  if (previousValue !== null && latestValue !== null && latest.week - previous.week === 7 * dayMs) {
    const change = latestValue - previousValue;
    const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
    const Icon = change > 0 ? IconArrowUpRight : change < 0 ? IconArrowDownRight : IconMinus;
    const magnitude = Math.abs(change);
    comparison = <p className={styles.trendChange}>
      <b data-change={direction}><Icon size={15} aria-hidden="true" />{change === 0 ? "Unchanged" :
        `${change > 0 ? "Up" : "Down"} by ${magnitude} ${magnitude === 1 ? "finding" : "findings"}`}</b>
      <span>Week of {shortDate.format(latest.week)} vs {shortDate.format(previous.week)} · {period}</span>
    </p>;
  }

  return <PerformanceTrend weeks={trend.weeks} from={trend.from} to={trend.to} metrics={metrics} initialMetric="findings"
    presentation={{
      title: "Weekly QA issue trend",
      period: "By MR merge week · Monday, UTC",
      context: `${category || "All categories"} · ${status === "all" ? "All outcomes" : status}`,
      comparison,
      note: "Counts use current findings on indexed MRs. Weeks without QA data show a gap. Comparisons use full weeks or matching weekdays.",
    }} />;
}
