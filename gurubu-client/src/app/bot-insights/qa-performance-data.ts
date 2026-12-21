import {
  collectionWeek, durationStats, reviewsForCohort, riskBands, storyPointBands, type QaRecord, type Review,
} from "./review-data.ts";

export const qaOutcomeFields = [
  { key: "passed", label: "Pass" },
  { key: "failed", label: "Fail" },
  { key: "mocked", label: "Mock" },
  { key: "blocked", label: "Blocked" },
] as const;

export const qaTimingFields = [
  { key: "firstReport", label: "First QA report" },
  { key: "lastReport", label: "Last QA report" },
  { key: "firstApproval", label: "First QA approval" },
  { key: "lastApproval", label: "Last QA approval" },
] as const;

export const qaExecutorFields = [
  { key: "costUsd", label: "Executor cost" },
  { key: "inputTokens", label: "Input tokens" },
  { key: "outputTokens", label: "Output tokens" },
  { key: "turns", label: "Executor turns" },
] as const;

export const slowQaReportHours = 1;
export const highQaExecutorCostUsd = 5;

export const qaQueues = [
  { key: "qa-blocked", title: "Blocked tests", detail: "MRs with a positive blocked count", sort: "qa:blocked" },
  { key: "qa-failed", title: "Failed tests", detail: "MRs with a positive fail count", sort: "qa:failed" },
  { key: "qa-mocked", title: "Mocked tests", detail: "MRs with a positive mock count", sort: "qa:mocked" },
  { key: "qa-slow-report", title: "Slow first reports", detail: "First QA report took over 1 h", sort: "qa:firstReport" },
  { key: "qa-high-cost", title: "High executor cost", detail: "QA executor cost over $" + highQaExecutorCostUsd, sort: "qa:costUsd" },
  { key: "qa-has-executor", title: "Executor runs", detail: "MRs with recorded QA executor cost", sort: "qa:costUsd" },
] as const;

export function qaRiskBandForCohort(cohort: string) {
  return riskBands.find(({ key }) => cohort === "qa-risk-" + key);
}

export function qaStoryBandForCohort(cohort: string) {
  return storyPointBands.find(({ key }) => cohort === "qa-story-" + key);
}

function hasExecutorCost(qa: QaRecord | null | undefined) {
  return qa !== null && qa !== undefined && qa.costUsd !== null;
}

export function hasQaData(row: Review) {
  return row.qa !== null;
}

export function reviewsWithQaData(rows: Review[]) {
  return rows.filter(hasQaData);
}

export function hasRecordedQaReport(row: Review) {
  const qa = row.qa;
  return qa !== null && (qa.firstReport !== null || qa.lastReport !== null);
}

export function reviewsWithRecordedQaReport(rows: Review[]) {
  return rows.filter(hasRecordedQaReport);
}

export function qaRowsForCohort(rows: Review[], cohort: string) {
  const riskBand = qaRiskBandForCohort(cohort);
  if (riskBand) return reviewsForCohort(rows, "risk-" + riskBand.key).filter(({ qa }) => qa !== null);
  const storyBand = qaStoryBandForCohort(cohort);
  if (storyBand) return reviewsForCohort(rows, "story-" + storyBand.key).filter(({ qa }) => qa !== null);
  switch (cohort) {
    case "all-mrs": return rows;
    case "qa-blocked": return rows.filter(({ qa }) => (qa?.blocked ?? 0) > 0);
    case "qa-failed": return rows.filter(({ qa }) => (qa?.failed ?? 0) > 0);
    case "qa-mocked": return rows.filter(({ qa }) => (qa?.mocked ?? 0) > 0);
    case "qa-slow-report": return rows.filter(({ qa }) => (qa?.firstReport ?? 0) > slowQaReportHours);
    case "qa-high-cost": return rows.filter(({ qa }) => (qa?.costUsd ?? 0) > highQaExecutorCostUsd);
    case "qa-has-executor": return rows.filter(({ qa }) => hasExecutorCost(qa));
    default: return [];
  }
}

function qaRecords(rows: Review[]) {
  return rows.flatMap(({ qa }) => qa === null ? [] : [qa]);
}

function summarize(records: QaRecord[]) {
  const costs = records.flatMap(({ costUsd }) => costUsd === null ? [] : [costUsd]);
  const costTotal = costs.reduce((sum, value) => sum + value, 0);
  return {
    approvals: records.filter(({ approved }) => approved === true).length,
    results: records.filter(({ approved }) => approved !== null).length,
    reports: records.filter(({ firstReport, lastReport }) => firstReport !== null || lastReport !== null).length,
    firstReport: durationStats(records.map(({ firstReport }) => firstReport)),
    firstApproval: durationStats(records.map(({ firstApproval }) => firstApproval)),
    executor: {
      totalUsd: costs.length ? costTotal : null,
      ...durationStats(costs),
    },
    turns: durationStats(records.map(({ turns }) => turns)),
  };
}

export function summarizeQaPerformance(rows: Review[]) {
  const records = qaRecords(rows);
  return {
    ...summarize(records),
    recorded: records.length,
    outcomes: qaOutcomeFields.map(({ key, label }) => {
      const values = records.flatMap((record) => record[key] === null ? [] : [record[key]]);
      return { key, label, total: values.reduce((sum, count) => sum + count, 0), count: values.length };
    }),
    timings: qaTimingFields.map(({ key, label }) => ({
      key, label, ...durationStats(records.map((record) => record[key])),
    })),
  };
}

function qaPerformanceBand(rows: Review[], cohort: string, label: string) {
  const matches = qaRowsForCohort(rows, cohort);
  const records = qaRecords(matches);
  const approvedMerge = durationStats(matches.filter(({ qa }) => qa?.approved === true).map(({ mergeHours }) => mergeHours));
  const mergeTimed = durationStats(matches.map(({ mergeHours }) => mergeHours));
  const blockedCounts = records.flatMap(({ blocked }) => blocked === null ? [] : [blocked]);
  const summary = summarize(records);
  return {
    cohort, label, count: records.length, ...summary, approvedMerge, mergeTimed,
    blockedKnown: blockedCounts.length, blockedMRs: blockedCounts.filter((value) => value > 0).length,
  };
}

export function qaPerformanceByRisk(rows: Review[]) {
  return riskBands.map(({ key, label }) => qaPerformanceBand(rows, "qa-risk-" + key, label));
}

export function qaPerformanceByStoryPoint(rows: Review[]) {
  return storyPointBands.map(({ key, label }) => qaPerformanceBand(rows, "qa-story-" + key, label));
}

export function weeklyQaPerformance(rows: Review[]) {
  const weeks = new Map<number, QaRecord[]>();
  for (const { date, qa } of rows) {
    if (qa === null) continue;
    const week = collectionWeek(date);
    const records = weeks.get(week) ?? [];
    records.push(qa);
    weeks.set(week, records);
  }
  return [...weeks.entries()].sort(([a], [b]) => a - b).map(([week, records]) => ({
    week, recorded: records.length, ...summarize(records),
  }));
}
