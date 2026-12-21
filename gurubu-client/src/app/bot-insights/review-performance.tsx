"use client";

import { IconArrowRight, IconChartBar, IconGitMerge, IconShield } from "@tabler/icons-react";
import { useMemo } from "react";
import {
  countComments, firstApprovalTargetMinutes, reviewsForCohort, riskBands, storyPointBands,
  summarizeReviews, weeklyReviewPerformance, type Review,
} from "./review-data";
import styles from "./review-performance.module.css";
import PerformanceTrend, { formatTrendValue as format, type TrendMetric } from "./performance-trend";
import StoryPointWeeklyTrend from "./story-point-weekly-trend";

const count = new Intl.NumberFormat("en-US");
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const percent = (part: number, total: number) => total ? part / total * 100 : null;
type Week = ReturnType<typeof weeklyReviewPerformance>[number];
type Metric = "approval" | "speed" | "medianMerge" | "averageMerge";
const metrics = {
  approval: {
    label: "Approval rate", unit: "%",
    value: (week: Week) => week.decisions ? percent(week.approved, week.total) : null,
    sample: (week: Week) => count.format(week.approved) + " of " + count.format(week.total) + " MRs",
  },
  speed: {
    label: "First approval within " + firstApprovalTargetMinutes + " min", unit: "%",
    value: (week: Week) => percent(week.within30, week.first),
    sample: (week: Week) => count.format(week.within30) + " of " + count.format(week.first) + " timed approvals",
  },
  medianMerge: {
    label: "Median merge duration", unit: "h",
    value: (week: Week) => week.mergeTimed.median,
    sample: (week: Week) => count.format(week.mergeTimed.count) + " MRs with merge time",
  },
  averageMerge: {
    label: "Average merge duration", unit: "h",
    value: (week: Week) => week.mergeTimed.average,
    sample: (week: Week) => count.format(week.mergeTimed.count) + " MRs with merge time",
  },
} satisfies Record<Metric, TrendMetric<Week>>;

function formatApprovalTime(hours: number | null) {
  return hours !== null && hours < 1 ? decimal.format(hours * 60) + " min" : format(hours, "h");
}

function BandMetricsTable({ id, title, description, rowLabel, bands, open, activeCohort }: {
  id: string;
  title: string;
  description: string;
  rowLabel: string;
  bands: { cohort: string; label: string; count: number; review: ReturnType<typeof summarizeReviews>; comments: ReturnType<typeof countComments> }[];
  open: (cohort: string) => void;
  activeCohort?: string;
}) {
  return <section className={styles.panel} aria-labelledby={id}>
    <div className={styles.panelHeading}>
      <span className={styles.icon}><IconShield size={17} aria-hidden="true" /></span>
      <div><h2 id={id}>{title}</h2><p>{description}</p></div>
    </div>
    <div className={styles.riskTableScroll} tabIndex={0} role="region" aria-label={rowLabel + " metrics"}>
      <table className={styles.riskTable}>
        <thead><tr>
          <th scope="col">{rowLabel}</th><th scope="col">MRs</th><th scope="col">Bot approval rate</th>
          <th scope="col">Time to first bot approval</th><th scope="col">Merge duration</th><th scope="col">No human comments</th>
        </tr></thead>
        <tbody>{bands.map(({ cohort, label, count: size, review, comments }) => {
          const first = review.firstApproval;
          const merge = review.approvedMerge;
          const approvalRate = review.unknown === size ? null : percent(review.approved, size);
          return <tr key={cohort} data-active={cohort === activeCohort ? "true" : undefined}>
            <th scope="row">{size > 0
              ? <button type="button" data-cohort={cohort} className={styles.riskBandAction} onClick={() => open(cohort)}>
                  {label}<IconArrowRight size={13} aria-hidden="true" />
                </button>
              : label}</th>
            <td>{count.format(size)}</td>
            <td><strong>{format(approvalRate, "%")}</strong>
              {size > 0 && <small>{count.format(review.approved)} approved · {count.format(review.unknown)} unknown</small>}
            </td>
            <td><strong>{formatApprovalTime(first.median)}{first.count > 0 && " median"}</strong>
              {first.count > 0 && <small>{formatApprovalTime(first.average)} avg · {count.format(first.count)} timed approvals</small>}
            </td>
            <td><strong>{format(merge.median, "h")}{merge.count > 0 && " median"}</strong>
              {merge.count > 0 && <small>{format(merge.average, "h")} avg · {count.format(merge.count)} timed merges</small>}
            </td>
            <td><strong>{format(percent(comments.zero, comments.known), "%")}</strong>
              {comments.known > 0 && <small>{count.format(comments.zero)} of {count.format(comments.known)} MRs</small>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className={styles.riskNote}>First-approval time starts at MR opening. Approval and merge timing use bot-approved MRs with a recorded time.
      Comment percentages use MRs with a known human comment count.</p>
  </section>;
}

function RiskBandPerformance({ rows, open }: { rows: Review[]; open: (cohort: string) => void }) {
  const bands = useMemo(() => riskBands.map(({ key, label }) => {
    const cohort = "risk-" + key;
    const matches = reviewsForCohort(rows, cohort);
    return { cohort, label, count: matches.length, review: summarizeReviews(matches), comments: countComments(matches) };
  }), [rows]);

  return <BandMetricsTable id="performance-risk-heading" title="Performance by risk score"
    description="Compare approval coverage, first-approval speed, merge duration, and human comments."
    rowLabel="Risk score" bands={bands} open={open} />;
}

function StoryPointBandPerformance({ rows, open }: { rows: Review[]; open: (cohort: string) => void }) {
  const bands = useMemo(() => storyPointBands.map(({ key, label }) => {
    const cohort = "story-" + key;
    const matches = reviewsForCohort(rows, cohort);
    return { cohort, label, count: matches.length, review: summarizeReviews(matches), comments: countComments(matches) };
  }), [rows]);

  return <section className={styles.panel} aria-labelledby="performance-story-heading">
    <div className={styles.panelHeading}>
      <span className={styles.icon}><IconShield size={17} aria-hidden="true" /></span>
      <div><h2 id="performance-story-heading">Performance by story point</h2>
        <p>Use the arrow to open merge requests for a story point band.</p></div>
    </div>
    <div className={styles.riskTableScroll} tabIndex={0} role="region" aria-label="Story point metrics">
      <table className={styles.riskTable}>
        <thead><tr>
          <th scope="col">Story point</th><th scope="col">MRs</th><th scope="col">Bot approval rate</th>
          <th scope="col">Time to first bot approval</th><th scope="col">Merge duration</th><th scope="col">No human comments</th>
        </tr></thead>
        <tbody>{bands.map(({ cohort, label, count: size, review, comments }) => {
          const first = review.firstApproval;
          const merge = review.approvedMerge;
          const approvalRate = review.unknown === size ? null : percent(review.approved, size);
          return <tr key={cohort}>
            <th scope="row">{size > 0
              ? <span className={styles.storyBandControls}>
                  <span className={styles.storyBandLabel}>{label}</span>
                  <button type="button" className={styles.storyMrsLink} data-cohort={cohort}
                    aria-label={`Open merge requests for story point ${label}`}
                    onClick={() => open(cohort)}><IconArrowRight size={13} aria-hidden="true" /></button>
                </span>
              : label}</th>
            <td>{count.format(size)}</td>
            <td><strong>{format(approvalRate, "%")}</strong>
              {size > 0 && <small>{count.format(review.approved)} approved · {count.format(review.unknown)} unknown</small>}
            </td>
            <td><strong>{formatApprovalTime(first.median)}{first.count > 0 && " median"}</strong>
              {first.count > 0 && <small>{formatApprovalTime(first.average)} avg · {count.format(first.count)} timed approvals</small>}
            </td>
            <td><strong>{format(merge.median, "h")}{merge.count > 0 && " median"}</strong>
              {merge.count > 0 && <small>{format(merge.average, "h")} avg · {count.format(merge.count)} timed merges</small>}
            </td>
            <td><strong>{format(percent(comments.zero, comments.known), "%")}</strong>
              {comments.known > 0 && <small>{count.format(comments.zero)} of {count.format(comments.known)} MRs</small>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className={styles.riskNote}>First-approval time starts at MR opening. Approval and merge timing use bot-approved MRs with a recorded time.
      Comment percentages use MRs with a known human comment count.</p>
  </section>;
}

export default function ReviewPerformance({ rows, stats, from, to, open }: {
  rows: Review[]; stats: ReturnType<typeof summarizeReviews>; from: string; to: string;
  open: (cohort: string, trigger?: string) => void;
}) {
  const weeks = useMemo(() => weeklyReviewPerformance(rows), [rows]);
  const recordedRate = stats.unknown === rows.length ? null : percent(stats.approved, rows.length);
  const speedRate = percent(stats.firstApproval.within30Minutes, stats.firstApproval.count);
  const slow = stats.firstApproval.count - stats.firstApproval.within30Minutes;
  const later = rows.filter(({ approvalTiming }) => approvalTiming !== null && approvalTiming.betweenApprovals > 0).length;
  const queues = [
    { key: "slow-first-approval", title: "Slow first approvals", detail: "Over " + firstApprovalTargetMinutes + " min from MR opening", count: slow },
    { key: "longest-merge", title: "Longest merges", detail: "Bot-approved MRs with recorded merge time", count: stats.approvedMerge.count },
    { key: "approval-timing-betweenApprovals", title: "Later bot approvals", detail: "Last bot approval came after the first", count: later },
  ];

  return <div className={styles.performance}>
    <div className={styles.split}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><IconChartBar size={17} aria-hidden="true" /></span>
          <h2>Performance overview</h2>
        </div>
        <div className={styles.hero}>
          <p>Recorded bot approval rate</p>
          <strong>{format(recordedRate, "%")}</strong>
          <p>{count.format(stats.approved)} of {count.format(rows.length)} MRs have a recorded bot approval</p>
        </div>
        {rows.length > 0 && <div className={styles.coverage}>
          <div className={styles.coverageBar} aria-hidden="true">
            <i style={{ flexGrow: stats.approved }} /><i style={{ flexGrow: rows.length - stats.approved - stats.unknown }} />
            <i style={{ flexGrow: stats.unknown }} />
          </div>
          <p><span><i />{count.format(stats.approved)} approved</span>
            <span><i />{count.format(rows.length - stats.approved - stats.unknown)} not approved</span>
            <span><i />{count.format(stats.unknown)} unknown</span></p>
        </div>}
        <dl className={styles.metricRows}>
          <div><dt>First approval within {firstApprovalTargetMinutes} min
            <small>{count.format(stats.firstApproval.within30Minutes)} of {count.format(stats.firstApproval.count)} timed approvals · From MR opening</small>
          </dt><dd>{format(speedRate, "%")}</dd></div>
          <div><dt>Merge duration
            <small>{count.format(stats.approvedMerge.count)} timed merges · Bot-approved MRs</small>
          </dt><dd>{format(stats.approvedMerge.median, "h")} <small>Median · {format(stats.approvedMerge.average, "h")} average</small></dd></div>
        </dl>
      </section>
      <PerformanceTrend weeks={weeks} from={from} to={to} metrics={metrics} initialMetric="approval" />
      <p className={styles.riskNote}>Weekly merge duration uses every MR with a recorded merge time, not only bot-approved MRs.</p>
    </div>
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <span className={styles.icon}><IconGitMerge size={17} aria-hidden="true" /></span>
        <div><h2>Investigate merge requests</h2><p>Open the records behind approval and merge delays.</p></div>
      </div>
      <div className={styles.queues}>{queues.map(({ key, title, detail, count: size }) => <button type="button" key={key}
        disabled={!size} data-cohort={"performance-" + key} onClick={() => open(key, "performance-" + key)}>
        <span><strong>{title}</strong><small>{detail}</small></span>
        <b>{count.format(size)}</b><IconArrowRight size={16} aria-hidden="true" />
      </button>)}</div>
    </section>
    <RiskBandPerformance rows={rows} open={open} />
    <StoryPointBandPerformance rows={rows} open={open} />
    <StoryPointWeeklyTrend rows={rows} from={from} to={to} />
  </div>;
}
