"use client";

import { IconActivity } from "@tabler/icons-react";
import type { EChartsOption } from "echarts";
import dynamic from "next/dynamic";
import { useMemo, useState, type ReactNode } from "react";
import styles from "./review-performance.module.css";

const Chart = dynamic(() => import("echarts-for-react"), {
  ssr: false,
  loading: () => <div className={styles.chart} role="status">Loading trend…</div>,
});

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const usdFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const percentFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const weekInMs = 7 * 86_400_000;

export type TrendUnit = "%" | "h" | "count" | "usd";
export type TrendMetric<Week> = {
  label: string;
  unit: TrendUnit;
  value: (week: Week) => number | null;
  sample: (week: Week) => string;
};

export function formatTrendValue(value: number | null, unit: TrendUnit) {
  if (value === null) return "—";
  if (unit === "%") return percentFormatter.format(value) + "%";
  if (unit === "usd") return usdFormatter.format(value);
  return decimal.format(value) + (unit === "h" ? " h" : "");
}

export default function PerformanceTrend<Week extends { week: number }, Metric extends string>({
  weeks, from, to, metrics, initialMetric, presentation,
}: {
  weeks: Week[]; from: string; to: string; metrics: Record<Metric, TrendMetric<Week>>; initialMetric: Metric;
  presentation?: { title: string; period: string; context: string; comparison: ReactNode; note: string };
}) {
  const [metric, setMetric] = useState(initialMetric);
  const descriptor = metrics[metric];
  const points = useMemo(() => weeks.map((week) => ({ week, value: descriptor.value(week) })), [weeks, descriptor]);
  const latest = points.filter(({ value }) => value !== null).at(-1);
  const recent = latest?.week;
  const isPartial = ({ week }: Week) => Date.parse(from) > week || Date.parse(to) < week + 6 * 86_400_000;
  const period = presentation?.period ?? "By collection week · Monday, UTC";
  const metricKeys = Object.keys(metrics) as Metric[];

  const options = useMemo<EChartsOption>(() => {
    const data: [number, number | null][] = [];
    for (const { week, value } of points) {
      const previous = data.at(-1)?.[0];
      if (previous !== undefined && week.week - previous > weekInMs) data.push([previous + weekInMs, null]);
      data.push([week.week, value]);
    }
    return {
      animation: false,
      useUTC: true,
      aria: { enabled: true, label: { description: `${descriptor.label}. ${period}. Exact values are available below the chart.` } },
      grid: { top: 16, bottom: 36, left: 45, right: 18 },
      tooltip: {
        trigger: "axis", confine: true,
        valueFormatter: (value) => typeof value === "number" ? formatTrendValue(value, descriptor.unit) : "—",
      },
      textStyle: { color: "#62636b", fontFamily: "system-ui, sans-serif" },
      xAxis: { type: "category", data: data.map(([week]) => fullDate.format(week)),
        axisLabel: { hideOverlap: true, formatter: (value: string) => value.replace(/ \d{4}$/, "") },
        axisTick: { show: false }, axisLine: { lineStyle: { color: "#dcdce1" } } },
      yAxis: { type: "value", min: 0, max: descriptor.unit === "%" ? 100 : undefined,
        minInterval: descriptor.unit === "count" && presentation ? 1 : undefined,
        axisLabel: { formatter: descriptor.unit === "%" ? "{value}%" : descriptor.unit === "h" ? "{value} h"
          : descriptor.unit === "usd" ? "${value}" : "{value}" },
        splitLine: { lineStyle: { type: "dashed", color: "#e9e8ed" } } },
      series: [{
        type: "line", name: descriptor.label, data: data.map(([, value]) => value),
        symbol: "circle", symbolSize: 6, color: "#b85d16",
        lineStyle: { width: 2, color: "#b85d16" }, areaStyle: { color: "rgba(235, 150, 65, 0.18)" },
      }],
    };
  }, [points, descriptor, period, presentation]);

  return <section className={styles.panel}>
    <div className={styles.panelHeading}>
      <span className={styles.icon}><IconActivity size={17} aria-hidden="true" /></span>
      <div><h2>{presentation?.title ?? "Weekly performance"}</h2><p>{period}</p></div>
    </div>
    {metricKeys.length > 1 && <div className={styles.switcher} role="group" aria-label="Trend metric">
      {metricKeys.map((key) => <button type="button" key={key} aria-pressed={key === metric}
        onClick={() => setMetric(key)}>{metrics[key].label}</button>)}
    </div>}
    {presentation && <p className={styles.trendContext}>{presentation.context}</p>}
    {recent ? <>
      <p className={styles.trendValue}><strong>{formatTrendValue(latest?.value ?? null, descriptor.unit)}</strong>
        <span>{presentation && `${descriptor.label} · `}{descriptor.sample(recent)} · Week of {shortDate.format(recent.week)}{isPartial(recent) ? " · Partial" : ""}</span></p>
      {presentation?.comparison}
      <Chart option={options} className={styles.chart} style={{ width: "100%", height: 224 }} />
      <details className={styles.values}>
        <summary>View weekly values</summary>
        <table>
          <thead><tr><th scope="col">Week of</th><th scope="col">{descriptor.label}</th><th scope="col">Sample</th></tr></thead>
          <tbody>{points.map(({ week, value }) => <tr key={week.week}><th scope="row">{fullDate.format(week.week)}{presentation && isPartial(week) ? " (partial)" : ""}</th>
            <td>{formatTrendValue(value, descriptor.unit)}</td><td>{descriptor.sample(week)}</td></tr>)}</tbody>
        </table>
      </details>
    </> : <p className={styles.noValues}>No recorded values for this metric in the selected period.</p>}
    {presentation && <p className={styles.riskNote}>{presentation.note}</p>}
  </section>;
}
