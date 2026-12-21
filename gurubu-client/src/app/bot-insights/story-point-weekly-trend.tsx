"use client";

import { IconActivity } from "@tabler/icons-react";
import type { EChartsOption } from "echarts";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { formatTrendValue } from "./performance-trend";
import { reviewsWithQaData } from "./qa-performance-data";
import {
  mrsPerAverageMergeHour, mrsPerMedianMergeHour, storyPointBandFor, storyPointBandForCohort, storyPointBands,
  weeklyReviewPerformance,
  weeklyReviewPerformanceByStoryPoint,
  type Review,
  type ReviewWeekStats, type StoryPointBandKey,
} from "./review-data";
import styles from "./review-performance.module.css";

const Chart = dynamic(() => import("echarts-for-react"), {
  ssr: false,
  loading: () => <div className={styles.chart} role="status">Loading trend…</div>,
});

const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const bandColors: Record<StoryPointBandKey, string> = {
  "0-5": "#78716c",
  "1": "#b85d16",
  "2": "#c97533",
  "3": "#23805a",
  "5": "#2f6fb3",
  "8": "#6b4fa3",
  "13-plus": "#9d3042",
  other: "#878795",
  unknown: "#c4c4ce",
};

type Metric = "medianMerge" | "averageMerge" | "mrsPerMedianMerge" | "mrsPerAverageMerge";

const metricLabels: Record<Metric, string> = {
  medianMerge: "Median merge duration",
  averageMerge: "Average merge duration",
  mrsPerMedianMerge: "MRs ÷ median merge",
  mrsPerAverageMerge: "MRs ÷ average merge",
};

const ratioDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function isRatioMetric(metric: Metric) {
  return metric === "mrsPerMedianMerge" || metric === "mrsPerAverageMerge";
}

function formatMetricValue(metric: Metric, value: number | null) {
  if (value === null) return "—";
  if (isRatioMetric(metric)) return `${ratioDecimal.format(value)} MR/h`;
  return formatTrendValue(value, "h");
}

const axisCountColor = "#62636b";
const mrCountLineColor = "#9ca3af";
const allMrsColor = "#1b1c20";
const allLegendLabel = "All";

function cohortForKey(key: StoryPointBandKey) {
  return "story-" + key;
}

function weekChartValue(metric: Metric, stats: ReviewWeekStats) {
  if (metric === "mrsPerMedianMerge") return mrsPerMedianMergeHour(stats);
  if (metric === "mrsPerAverageMerge") return mrsPerAverageMergeHour(stats);
  const timing = stats.mergeTimed;
  if (!timing.count) return null;
  return metric === "medianMerge" ? timing.median : timing.average;
}

function hasWeekChartValue(metric: Metric, stats: ReviewWeekStats) {
  return weekChartValue(metric, stats) !== null;
}

function formatCell(metric: Metric, stats: ReviewWeekStats) {
  const value = weekChartValue(metric, stats);
  const count = mrCountForWeek(stats);
  if (isRatioMetric(metric)) {
    const mergeHours = metric === "mrsPerMedianMerge" ? stats.mergeTimed.median : stats.mergeTimed.average;
    return <>
      {formatMetricValue(metric, value)}
      {count !== null && mergeHours !== null
        ? ` · ${formatTrendValue(count, "count")} MRs ÷ ${formatTrendValue(mergeHours, "h")}`
        : ""}
    </>;
  }
  return <>
    {formatMetricValue(metric, value)}
    {count !== null ? ` · ${formatTrendValue(count, "count")} MRs` : ""}
  </>;
}

function mrCountForWeek(stats: ReviewWeekStats) {
  return stats.total > 0 ? stats.total : null;
}

function activeBands(rows: Review[]) {
  const totals = new Map<StoryPointBandKey, number>();
  for (const band of storyPointBands) totals.set(band.key, 0);
  for (const row of rows) {
    const key = storyPointBandFor(row.storyPoint);
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  return storyPointBands.filter(({ key }) => (totals.get(key) ?? 0) > 0);
}

function bandsForTable(rows: Review[], storyCohort: string) {
  const all = activeBands(rows);
  const selected = storyPointBandForCohort(storyCohort);
  if (!selected) return all;
  return all.filter(({ key }) => key === selected.key);
}

export default function StoryPointWeeklyTrend({ rows, from, to, title, scopeHint, qaReportFilterToggle }: {
  rows: Review[]; from: string; to: string;
  title?: string;
  scopeHint?: string;
  qaReportFilterToggle?: boolean;
}) {
  const [metric, setMetric] = useState<Metric>("medianMerge");
  const [showAllMrs, setShowAllMrs] = useState(false);
  const [qaReportOnly, setQaReportOnly] = useState(false);
  const [storyCohort, setStoryCohort] = useState("");
  const chartRows = useMemo(() => {
    if (!qaReportFilterToggle || !qaReportOnly) return rows;
    return reviewsWithQaData(rows);
  }, [rows, qaReportFilterToggle, qaReportOnly]);
  const lineBands = useMemo(() => activeBands(chartRows), [chartRows]);
  const tableBands = useMemo(() => bandsForTable(chartRows, storyCohort), [chartRows, storyCohort]);
  const selectedBand = storyPointBandForCohort(storyCohort);
  const countBands = useMemo(() => {
    if (selectedBand) return lineBands.filter(({ key }) => key === selectedBand.key);
    return lineBands;
  }, [lineBands, selectedBand]);
  const filtered = Boolean(selectedBand);
  const weeks = useMemo(() => weeklyReviewPerformanceByStoryPoint(chartRows), [chartRows]);
  const allWeeks = useMemo(() => weeklyReviewPerformance(chartRows), [chartRows]);
  const allWeekStatsByWeek = useMemo(
    () => new Map(allWeeks.map((week) => [week.week, week])),
    [allWeeks],
  );
  const fromMs = from ? Date.parse(from) : null;
  const toMs = to ? Date.parse(to) : null;
  const isPartial = (week: number) => (fromMs !== null && fromMs > week)
    || (toMs !== null && toMs < week + 6 * 86_400_000);

  const legendSelected = useMemo(() => {
    const selected: Record<string, boolean> = { [allLegendLabel]: showAllMrs };
    for (const { key, label } of lineBands) {
      if (showAllMrs) selected[label] = false;
      else if (selectedBand) selected[label] = key === selectedBand.key;
      else selected[label] = true;
    }
    return selected;
  }, [lineBands, selectedBand, showAllMrs]);

  const isRatio = isRatioMetric(metric);
  const showMrsVolume = !isRatio;

  const options = useMemo<EChartsOption>(() => {
    if (!weeks.length || !lineBands.length) return {};
    const categories = weeks.map(({ week }) => fullDate.format(week));
    const leftAxisName = isRatio ? "MR/h" : "Merge";
    return {
      animation: false,
      useUTC: true,
      aria: {
        enabled: true,
        label: { description: showAllMrs
          ? `${metricLabels[metric]} for all merge requests. By collection week, Monday UTC.`
          : `${metricLabels[metric]} by story point. By collection week, Monday UTC.` },
      },
      grid: { top: 16, bottom: 72, left: 45, right: showMrsVolume ? 40 : 12 },
      legend: {
        type: "scroll",
        bottom: 0,
        selectedMode: true,
        data: [allLegendLabel, ...lineBands.map(({ label }) => label)],
        selected: legendSelected,
        textStyle: { fontSize: 11, color: "#62636b" },
      },
      tooltip: {
        trigger: "axis", confine: true,
        formatter: (raw) => {
          const items = (Array.isArray(raw) ? raw : [raw]).filter((item) => item.value !== null && item.value !== undefined);
          if (!items.length) return "";
          const title = items[0].axisValueLabel ?? items[0].name ?? "";
          const lines = items.map((item) => {
            const n = typeof item.value === "number" ? item.value : null;
            const isCount = String(item.seriesName ?? "").endsWith("· MRs");
            const text = n === null ? "—" : isCount ? formatTrendValue(n, "count") : formatMetricValue(metric, n);
            return `${item.marker} ${item.seriesName}: ${text}`;
          });
          return [title, ...lines].join("<br/>");
        },
      },
      textStyle: { color: "#62636b", fontFamily: "system-ui, sans-serif" },
      xAxis: {
        type: "category", data: categories,
        axisLabel: { hideOverlap: true, formatter: (value: string) => value.replace(/ \d{4}$/, "") },
        axisTick: { show: false }, axisLine: { lineStyle: { color: "#dcdce1" } },
      },
      yAxis: [
        {
          type: "value", min: 0, name: leftAxisName,
          nameTextStyle: { fontSize: 11, color: "#62636b" },
          axisLabel: { formatter: isRatio ? "{value}" : "{value} h" },
          splitLine: { lineStyle: { type: "dashed", color: "#e9e8ed" } },
        },
        ...(showMrsVolume ? [{
          type: "value" as const, min: 0, minInterval: 1, name: "MRs",
          nameTextStyle: { fontSize: 11, color: axisCountColor },
          axisLabel: { formatter: "{value}", color: axisCountColor },
          splitLine: { show: false },
        }] : []),
      ],
      series: [
        {
          type: "line" as const,
          name: allLegendLabel,
          yAxisIndex: 0,
          data: weeks.map(({ week }) => {
            if (!showAllMrs) return null;
            const stats = allWeekStatsByWeek.get(week);
            if (!stats || !hasWeekChartValue(metric, stats)) return null;
            return weekChartValue(metric, stats);
          }),
          symbol: "circle",
          symbolSize: 6,
          color: allMrsColor,
          lineStyle: { width: 2, color: allMrsColor },
          connectNulls: false,
        },
        ...(showMrsVolume ? [{
          type: "line" as const,
          name: `${allLegendLabel} · MRs`,
          yAxisIndex: 1,
          legendHoverLink: false,
          data: weeks.map(({ week }) => {
            if (!showAllMrs) return null;
            const stats = allWeekStatsByWeek.get(week);
            return stats ? mrCountForWeek(stats) : null;
          }),
          symbol: "circle",
          symbolSize: 5,
          color: mrCountLineColor,
          lineStyle: { width: 1.5, type: "dashed" as const, color: mrCountLineColor },
          itemStyle: { color: mrCountLineColor },
          connectNulls: false,
        }] : []),
        ...(showAllMrs ? [] : lineBands.map(({ key, label }) => ({
          type: "line" as const,
          name: label,
          yAxisIndex: 0,
          data: weeks.map(({ bands: weekBands }) => {
            const stats = weekBands[key];
            if (!hasWeekChartValue(metric, stats)) return null;
            return weekChartValue(metric, stats);
          }),
          symbol: "circle",
          symbolSize: 6,
          color: bandColors[key],
          lineStyle: { width: 2, color: bandColors[key] },
          connectNulls: false,
        }))),
        ...(showMrsVolume && !showAllMrs ? countBands.map(({ key, label }) => ({
          type: "line" as const,
          name: `${label} · MRs`,
          yAxisIndex: 1,
          showSymbol: true,
          legendHoverLink: false,
          data: weeks.map(({ bands: weekBands }) => mrCountForWeek(weekBands[key])),
          symbol: "circle",
          symbolSize: 5,
          color: mrCountLineColor,
          lineStyle: { width: 1.5, type: "dashed" as const, color: mrCountLineColor },
          itemStyle: { color: mrCountLineColor },
          connectNulls: false,
        })) : []),
      ],
    };
  }, [weeks, lineBands, countBands, metric, legendSelected, showAllMrs, allWeekStatsByWeek, isRatio, showMrsVolume]);

  const chartEvents = useMemo(() => ({
    legendselectchanged: (params: { name?: string }) => {
      if (params.name === allLegendLabel) {
        setShowAllMrs((on) => {
          const next = !on;
          if (next) setStoryCohort("");
          return next;
        });
        return;
      }
      const band = storyPointBands.find(({ label }) => label === params.name);
      if (!band) return;
      setShowAllMrs(false);
      const cohort = cohortForKey(band.key);
      setStoryCohort(storyCohort === cohort ? "" : cohort);
    },
  }), [storyCohort]);

  const hasValues = showAllMrs
    ? allWeeks.some((week) => hasWeekChartValue(metric, week) || mrCountForWeek(week) !== null)
    : weeks.some(({ bands: weekBands }) =>
      lineBands.some(({ key }) => hasWeekChartValue(metric, weekBands[key]) || mrCountForWeek(weekBands[key]) !== null));

  return <section className={styles.panel} aria-labelledby="story-weekly-heading">
    <div className={styles.panelTop}>
      <div className={styles.panelHeading}>
        <span className={styles.icon}><IconActivity size={17} aria-hidden="true" /></span>
        <div>
          <h2 id="story-weekly-heading">{title ?? "Weekly merge duration by story point"}</h2>
          <p>
            {showAllMrs
              ? "All merge requests in the period — not split by story point"
              : isRatio
                ? "MR count ÷ merge duration for that week · Use All for the whole period"
                : filtered
                  ? `Showing ${selectedBand?.label} only · Click the same legend item to show all story points`
                  : "Colored solid: merge time (left) · Gray dashed: MR count (right) · Legend focuses one story point"}
            {qaReportOnly ? " · Chart uses MRs with any QA data in the export" : ""}
            {scopeHint ? ` · ${scopeHint}` : ""}
            {" · By collection week, Monday UTC"}
          </p>
        </div>
      </div>
      {qaReportFilterToggle && <label className={styles.qaReportSwitch}>
        <span className={styles.qaReportSwitchLabel}>MRs with QA data</span>
        <input
          type="checkbox"
          className={styles.qaReportSwitchInput}
          role="switch"
          checked={qaReportOnly}
          onChange={(e) => setQaReportOnly(e.target.checked)}
        />
        <span className={styles.qaReportSwitchTrack} aria-hidden="true" />
      </label>}
    </div>
    <div className={styles.switcher} role="group" aria-label="Weekly chart metric">
      {(Object.keys(metricLabels) as Metric[]).map((key) => <button type="button" key={key} aria-pressed={key === metric}
        onClick={() => setMetric(key)}>{metricLabels[key]}</button>)}
    </div>
    {hasValues
      ? <Chart notMerge option={options} onEvents={chartEvents} className={styles.chart} style={{ width: "100%", height: 280 }} />
      : <p className={styles.noValues}>No recorded values for this metric in the selected period.</p>}
    {hasValues && (showAllMrs ? allWeeks.length : weeks.length) > 0 && <details className={styles.values}>
      <summary>View weekly values</summary>
      <div className={styles.riskTableScroll}>
        <table>
          <thead>
            <tr>
              <th scope="col">Week of</th>
              {showAllMrs
                ? <th scope="col">{allLegendLabel}</th>
                : tableBands.map(({ label }) => <th key={label} scope="col">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {showAllMrs
              ? allWeeks.map((stats) => <tr key={stats.week}>
                <th scope="row">{fullDate.format(stats.week)}{isPartial(stats.week) ? " (partial)" : ""}</th>
                <td>{formatCell(metric, stats)}</td>
              </tr>)
              : weeks.map(({ week, bands: weekBands }) => <tr key={week}>
                <th scope="row">{fullDate.format(week)}{isPartial(week) ? " (partial)" : ""}</th>
                {tableBands.map(({ key }) => <td key={key}>{formatCell(metric, weekBands[key])}</td>)}
              </tr>)}
          </tbody>
        </table>
      </div>
    </details>}
    <p className={styles.riskNote}>
      {isRatio
        ? "Ratio is MR count ÷ merge duration (median or average) in the band. Merge duration uses MRs with merge_duration_hours."
        : "Merge time (solid) uses every MR with a recorded merge duration. Gray dashed line is MR count on the right axis."}
      {" "}<strong>All</strong> in the legend is every merge request, not split by story point.
    </p>
  </section>;
}