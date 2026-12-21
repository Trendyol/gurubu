"use client";

import { IconArrowRight, IconChartBar, IconChecklist, IconClock, IconGitMerge, IconShield } from "@tabler/icons-react";
import { useMemo, type ReactNode } from "react";
import PerformanceTrend, { formatTrendValue as format, type TrendMetric } from "./performance-trend";
import {
  qaPerformanceByRisk, qaPerformanceByStoryPoint, qaQueues, qaRowsForCohort, summarizeQaPerformance, weeklyQaPerformance,
} from "./qa-performance-data";
import type { Review } from "./review-data";
import styles from "./review-performance.module.css";
import StoryPointWeeklyTrend from "./story-point-weekly-trend";

const number = new Intl.NumberFormat("en-US");
const count = (value: number) => number.format(value);
const duration = (hours: number | null) => hours !== null && hours < 1
  ? format(hours * 60, "count") + " min"
  : format(hours, "h");

type Week = ReturnType<typeof weeklyQaPerformance>[number];
type Metric = "reports" | "firstReport" | "averageFirstReport" | "approvalRate" | "firstApproval" | "averageFirstApproval"
  | "executorSpend" | "medianExecutorCost" | "averageExecutorCost" | "executorRuns";
const metrics = {
  reports: { label: "Recorded reports", unit: "count",
    value: (week: Week) => week.reports,
    sample: (week: Week) => count(week.recorded) + " MRs with QA data" },
  firstReport: { label: "Median first report", unit: "h",
    value: (week: Week) => week.firstReport.median,
    sample: (week: Week) => count(week.firstReport.count) + " timed reports" },
  averageFirstReport: { label: "Average first report", unit: "h",
    value: (week: Week) => week.firstReport.average,
    sample: (week: Week) => count(week.firstReport.count) + " timed reports" },
  approvalRate: { label: "QA approval rate", unit: "%",
    value: (week: Week) => week.results ? (week.approvals / week.results) * 100 : null,
    sample: (week: Week) => count(week.approvals) + " of " + count(week.results) + " known results" },
  firstApproval: { label: "Median first approval", unit: "h",
    value: (week: Week) => week.firstApproval.median,
    sample: (week: Week) => count(week.firstApproval.count) + " timed approvals" },
  averageFirstApproval: { label: "Average first approval", unit: "h",
    value: (week: Week) => week.firstApproval.average,
    sample: (week: Week) => count(week.firstApproval.count) + " timed approvals" },
  executorSpend: { label: "Executor spend", unit: "usd",
    value: (week: Week) => week.executor.totalUsd,
    sample: (week: Week) => count(week.executor.count) + " MRs with executor cost" },
  medianExecutorCost: { label: "Median executor cost", unit: "usd",
    value: (week: Week) => week.executor.median,
    sample: (week: Week) => count(week.executor.count) + " MRs with executor cost" },
  averageExecutorCost: { label: "Average executor cost", unit: "usd",
    value: (week: Week) => week.executor.average,
    sample: (week: Week) => count(week.executor.count) + " MRs with executor cost" },
  executorRuns: { label: "Executor runs", unit: "count",
    value: (week: Week) => week.executor.count,
    sample: (week: Week) => count(week.recorded) + " MRs with QA data" },
} satisfies Record<Metric, TrendMetric<Week>>;

const formatUsd = (value: number | null) => value === null ? "—" : format(value, "usd");

function QaStoryPointPerformance({ rows, open }: { rows: Review[]; open: (cohort: string) => void }) {
  const bands = useMemo(() => qaPerformanceByStoryPoint(rows), [rows]);
  return <section className={styles.panel} aria-labelledby="qa-story-heading">
    <div className={styles.panelHeading}>
      <span className={styles.icon}><IconShield size={17} aria-hidden="true" /></span>
      <div><h2 id="qa-story-heading">QA performance by story point</h2>
        <p>Use the arrow to open merge requests with QA data for a story point band.</p></div>
    </div>
    <div className={styles.riskTableScroll} tabIndex={0} role="region" aria-label="QA story point metrics">
      <table className={styles.riskTable}>
        <thead><tr>
          <th scope="col">Story point</th><th scope="col">MRs with QA data</th><th scope="col">QA approval rate</th>
          <th scope="col">Executor spend</th><th scope="col">Median executor cost</th>
          <th scope="col">Median first report</th><th scope="col">Median first approval</th><th scope="col">Merge duration</th><th scope="col">MRs with blocked tests</th>
        </tr></thead>
        <tbody>{bands.map(({ cohort, label, count: size, approvals, results, executor, firstReport, firstApproval, mergeTimed, blockedKnown, blockedMRs }) =>
          <tr key={cohort}>
            <th scope="row">{size > 0
              ? <span className={styles.storyBandControls}>
                  <span className={styles.storyBandLabel}>{label}</span>
                  <button type="button" className={styles.storyMrsLink} data-cohort={cohort}
                    aria-label={`Open QA merge requests for story point ${label}`}
                    onClick={() => open(cohort)}><IconArrowRight size={13} aria-hidden="true" /></button>
                </span>
              : label}</th>
            <td>{count(size)}</td>
            <td><strong>{results ? format(approvals / results * 100, "%") : "—"}</strong>
              {results > 0 && <small>{count(approvals)} of {count(results)} known results</small>}</td>
            <td><strong>{formatUsd(executor.totalUsd)}</strong>
              {executor.count > 0 && <small>{count(executor.count)} MRs with cost</small>}</td>
            <td><strong>{formatUsd(executor.median)}</strong>
              {executor.count > 0 && <small>{formatUsd(executor.average)} average</small>}</td>
            <td><strong>{duration(firstReport.median)}</strong>
              {firstReport.count > 0 && <small>{count(firstReport.count)} timed MRs</small>}</td>
            <td><strong>{duration(firstApproval.median)}</strong>
              {firstApproval.count > 0 && <small>{count(firstApproval.count)} timed MRs</small>}</td>
            <td><strong>{format(mergeTimed.median, "h")}{mergeTimed.count > 0 && " median"}</strong>
              {mergeTimed.count > 0 && <small>{format(mergeTimed.average, "h")} avg · {count(mergeTimed.count)} timed merges</small>}</td>
            <td><strong>{blockedKnown ? format(blockedMRs / blockedKnown * 100, "%") : "—"}</strong>
              {blockedKnown > 0 && <small>{count(blockedMRs)} of {count(blockedKnown)} recorded counts</small>}</td>
          </tr>)}</tbody>
      </table>
    </div>
    <p className={styles.riskNote}>Rows are MRs with QA export data in each story point band. Merge duration uses every MR with a recorded merge time.</p>
  </section>;
}

function QaRiskPerformance({ rows, open }: { rows: Review[]; open: (cohort: string) => void }) {
  const bands = useMemo(() => qaPerformanceByRisk(rows), [rows]);
  return <section className={styles.panel} aria-labelledby="qa-risk-heading">
    <div className={styles.panelHeading}>
      <span className={styles.icon}><IconShield size={17} aria-hidden="true" /></span>
      <div><h2 id="qa-risk-heading">QA performance by risk score</h2>
        <p>Compare QA results, approval timing, and merge duration across risk bands.</p></div>
    </div>
    <div className={styles.riskTableScroll} tabIndex={0} role="region" aria-label="QA risk band metrics">
      <table className={styles.riskTable}>
        <thead><tr>
          <th scope="col">Risk score</th><th scope="col">MRs with QA data</th><th scope="col">QA approval rate</th>
          <th scope="col">Executor spend</th><th scope="col">Median executor cost</th>
          <th scope="col">Median first report</th><th scope="col">Median first approval</th><th scope="col">Merge duration</th><th scope="col">MRs with blocked tests</th>
        </tr></thead>
        <tbody>{bands.map(({ cohort, label, count: size, approvals, results, executor, firstReport, firstApproval, approvedMerge, blockedKnown, blockedMRs }) =>
          <tr key={cohort}>
            <th scope="row">{size > 0 ? <button type="button" className={styles.riskBandAction} data-cohort={cohort}
              onClick={() => open(cohort)}>{label}<IconArrowRight size={13} aria-hidden="true" /></button> : label}</th>
            <td>{count(size)}</td>
            <td><strong>{results ? format(approvals / results * 100, "%") : "—"}</strong>
              {results > 0 && <small>{count(approvals)} of {count(results)} known results</small>}</td>
            <td><strong>{formatUsd(executor.totalUsd)}</strong>
              {executor.count > 0 && <small>{count(executor.count)} MRs with cost</small>}</td>
            <td><strong>{formatUsd(executor.median)}</strong>
              {executor.count > 0 && <small>{formatUsd(executor.average)} average</small>}</td>
            <td><strong>{duration(firstReport.median)}</strong>
              {firstReport.count > 0 && <small>{count(firstReport.count)} timed MRs</small>}</td>
            <td><strong>{duration(firstApproval.median)}</strong>
              {firstApproval.count > 0 && <small>{count(firstApproval.count)} timed MRs</small>}</td>
            <td><strong>{format(approvedMerge.median, "h")}{approvedMerge.count > 0 && " median"}</strong>
              {approvedMerge.count > 0 && <small>{format(approvedMerge.average, "h")} avg · {count(approvedMerge.count)} timed merges</small>}</td>
            <td><strong>{blockedKnown ? format(blockedMRs / blockedKnown * 100, "%") : "—"}</strong>
              {blockedKnown > 0 && <small>{count(blockedMRs)} of {count(blockedKnown)} recorded counts</small>}</td>
          </tr>)}</tbody>
      </table>
    </div>
    <p className={styles.riskNote}>Approval rates use MRs with a known QA result. Merge durations use QA-approved MRs with a recorded merge time. Other timing and blocked-test rates use the available records.</p>
  </section>;
}

export default function QaPerformance({ rows, from, to, open, findingsEntry }: {
  rows: Review[]; from: string; to: string; open: (cohort: string) => void; findingsEntry: ReactNode;
}) {
  const qa = useMemo(() => summarizeQaPerformance(rows), [rows]);
  const weeks = useMemo(() => weeklyQaPerformance(rows), [rows]);
  const approvalRate = qa.results ? format(qa.approvals / qa.results * 100, "%") : "—";
  const executorCostLabel = qa.executor.count > 0 ? formatUsd(qa.executor.median) : "—";

  return <div className={styles.performance}>
    <div className={styles.split}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><IconChartBar size={17} aria-hidden="true" /></span>
          <h2>QA performance overview</h2>
        </div>
        <div className={styles.hero}>
          <p>Recorded QA approval rate</p>
          <strong>{approvalRate}</strong>
          <p>{count(qa.approvals)} of {count(qa.results)} MRs with a recorded QA result</p>
        </div>
        {qa.results > 0 && <div className={styles.coverage}>
          <div className={styles.coverageBar} aria-hidden="true">
            <i style={{ flexGrow: qa.approvals }} /><i style={{ flexGrow: qa.results - qa.approvals }} />
          </div>
          <p><span><i />{count(qa.approvals)} approved</span><span><i />{count(qa.results - qa.approvals)} not approved</span></p>
        </div>}
        <dl className={styles.metricRows}>
          <div><dt>MRs with a recorded QA report<small>{count(qa.recorded)} MRs in the selection have QA data</small></dt>
            <dd>{count(qa.reports)}</dd></div>
          <div><dt>Time to first QA report<small>{count(qa.firstReport.count)} MRs with first-report timing</small></dt>
            <dd>{duration(qa.firstReport.median)} <small>Median · {duration(qa.firstReport.average)} average</small></dd></div>
          <div><dt>QA executor spend<small>{count(qa.executor.count)} MRs with recorded executor cost</small></dt>
            <dd>{formatUsd(qa.executor.totalUsd)} <small>Median {executorCostLabel} per MR</small></dd></div>
        </dl>
        <p className={styles.riskNote}>{qa.recorded === 0
          ? "No QA data for the selected filters."
          : "The export does not identify which MRs were expected to run QA."}</p>
      </section>
      <PerformanceTrend weeks={weeks} from={from} to={to} metrics={metrics} initialMetric="firstReport" />
    </div>
    {findingsEntry}
    <div className={styles.split}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><IconChecklist size={17} aria-hidden="true" /></span>
          <div><h2>Reported test counts</h2><p>Totals from the counts present in the export.</p></div>
        </div>
        <dl className={styles.qaTiles}>{qa.outcomes.map(({ key, label, total, count: size }) => <div key={key}>
          <dt>{label}</dt><dd><strong>{size ? count(total) : "—"}</strong><small>{count(size)} MRs with a recorded count</small></dd>
        </div>)}</dl>
        <p className={styles.riskNote}>Missing counts are excluded. Mock counts are shown separately.</p>
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><IconClock size={17} aria-hidden="true" /></span>
          <div><h2>Report and approval timing</h2><p>Recorded elapsed times by MR.</p></div>
        </div>
        <dl className={styles.qaTiles}>{qa.timings.map(({ key, label, median, average, count: size }) => <div key={key}>
          <dt>{label}</dt><dd><strong>{duration(median)}</strong><small>Median · {duration(average)} average · {count(size)} MRs</small></dd>
        </div>)}</dl>
      </section>
    </div>
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <span className={styles.icon}><IconGitMerge size={17} aria-hidden="true" /></span>
        <div><h2>Investigate QA merge requests</h2><p>Open the MRs behind test outcomes and reporting delays.</p></div>
      </div>
      <div className={styles.queues + " " + styles.qaQueues}>{qaQueues.map(({ key, title, detail }) => {
        const size = qaRowsForCohort(rows, key).length;
        return <button key={key} type="button" disabled={!size} data-cohort={key} onClick={() => open(key)}>
          <span><strong>{title}</strong><small>{detail}</small></span>
          <b>{count(size)}</b><IconArrowRight size={16} aria-hidden="true" />
        </button>;
      })}</div>
    </section>
    <QaRiskPerformance rows={rows} open={open} />
    <QaStoryPointPerformance rows={rows} open={open} />
    <StoryPointWeeklyTrend rows={rows} from={from} to={to} qaReportFilterToggle />
  </div>;
}
