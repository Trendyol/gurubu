"use client";

import { IconArrowRight, IconChecklist, IconCode, IconGitMerge, IconLayersIntersect, IconShield } from "@tabler/icons-react";
import { useMemo } from "react";
import { formatTrendValue as format } from "./performance-trend";
import { summarizeQaPerformance } from "./qa-performance-data";
import { bothApprovedMergeByRisk, summarizeBotOverlap, summarizeReviews, type Review } from "./review-data";
import styles from "./review-performance.module.css";

const count = new Intl.NumberFormat("en-US");
const n = (value: number) => count.format(value);
const percent = (part: number, total: number) => format(total ? part / total * 100 : null, "%");
type Bot = "review" | "qa";

function BothApprovedRisk({ rows, open }: { rows: Review[]; open: (cohort: string) => void }) {
  const bands = useMemo(() => bothApprovedMergeByRisk(rows), [rows]);
  const timed = bands.reduce((sum, band) => sum + band.duration.count, 0);
  return <section className={styles.panel} aria-labelledby="combined-risk-heading">
    <div className={styles.panelHeading}>
      <span className={styles.icon}><IconShield size={17} aria-hidden="true" /></span>
      <div><h2 id="combined-risk-heading">Merge duration by risk score</h2>
        <p>{n(timed)} MRs with approval from both bots and a recorded merge duration.</p></div>
    </div>
    <div className={styles.riskTableScroll}>
      <table className={styles.riskTable + " " + styles.overlapRiskTable}>
        <thead><tr>
          <th scope="col">Risk score</th><th scope="col">MRs</th><th scope="col">Median merge</th><th scope="col">Average merge</th>
        </tr></thead>
        <tbody>{bands.map(({ cohort, label, total, duration }) => <tr key={cohort}>
          <th scope="row">{total ? <button type="button" className={styles.riskBandAction} data-cohort={cohort}
            onClick={() => open(cohort)}>{label}<IconArrowRight size={13} aria-hidden="true" /></button> : label}</th>
          <td>{n(total)}{total !== duration.count && <small>{n(duration.count)} timed</small>}</td>
          <td>{format(duration.median, "h")}</td>
          <td>{format(duration.average, "h")}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className={styles.riskNote}>Select a risk band to inspect its MRs. Bands with few MRs can be sensitive to individual long merges.</p>
  </section>;
}

export default function BotOverview({ rows, review, hrefFor, onOpen, openCohort }: {
  rows: Review[];
  review: ReturnType<typeof summarizeReviews>;
  hrefFor: (bot: Bot) => string;
  onOpen: (bot: Bot) => void;
  openCohort: (cohort: string) => void;
}) {
  const overlap = useMemo(() => summarizeBotOverlap(rows), [rows]);
  const qa = useMemo(() => summarizeQaPerformance(rows), [rows]);
  const outcomes = [
    { label: "Both approved", count: overlap.bothApproved, cohort: "overlap-both-approved", color: "#23805a" },
    { label: "Code Review Bot approved only", count: overlap.reviewApproved, cohort: "overlap-review-approved", color: "#b85d16" },
    { label: "QA Bot approved only", count: overlap.qaApproved, cohort: "overlap-qa-approved", color: "#8166a2" },
    { label: "Neither approved", count: overlap.neitherApproved, cohort: "overlap-neither", color: "#777986" },
  ];
  const sharedMetrics = [
    { label: "Both decisions recorded", count: overlap.paired, cohort: "overlap-paired" },
    { label: "One decision recorded", count: overlap.reviewDecisionOnly + overlap.qaDecisionOnly, cohort: "overlap-one-decision" },
    { label: "No decision recorded", count: overlap.noDecision, cohort: "overlap-no-decision" },
  ];
  const cards = [
    { key: "review" as const, name: "Code Review Bot", icon: IconCode,
      description: "Reviews code changes and records an approval decision.",
      result: n(review.approved) + " of " + n(rows.length) + " MRs with a recorded approval",
      speed: n(review.firstApproval.within30Minutes) + " of " + n(review.firstApproval.count) + " timed approvals within 30 min" },
    { key: "qa" as const, name: "QA Bot", icon: IconChecklist,
      description: "Runs test cases, publishes QA reports, and records an approval decision.",
      result: n(qa.approvals) + " of " + n(qa.results) + " known QA results approved",
      speed: n(qa.reports) + " MRs with a recorded QA report" },
  ];

  return <div className={styles.performance}>
    <div className={styles.split}>
      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><IconGitMerge size={17} aria-hidden="true" /></span>
          <div><h2>Shared merge requests</h2><p>Approval decisions matched on the same MR.</p></div>
        </div>
        <div className={styles.hero}>
          <p>Approved by both bots</p>
          <button type="button" className={styles.heroCount} data-cohort="overlap-both-approved" disabled={!overlap.bothApproved}
            onClick={() => openCohort("overlap-both-approved")}>{n(overlap.bothApproved)} MRs</button>
          <p>{overlap.paired > 0 ? percent(overlap.bothApproved, overlap.paired) + " of " + n(overlap.paired) + " MRs with both decisions recorded"
            : "No MRs in this selection have both decisions recorded."}</p>
        </div>
        <dl className={styles.metricRows}>
          {sharedMetrics.map(({ label, count, cohort }) => <div key={cohort}>
            <dt>{label}{label === "One decision recorded" &&
              <small>{n(overlap.reviewDecisionOnly)} Code Review Bot · {n(overlap.qaDecisionOnly)} QA Bot</small>}</dt>
            <dd>{count ? <button type="button" className={styles.metricAction} data-cohort={cohort}
              onClick={() => openCohort(cohort)}>{n(count)}</button> : n(count)}</dd>
          </div>)}
        </dl>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><IconLayersIntersect size={17} aria-hidden="true" /></span>
          <div><h2>Combined approval outcomes</h2><p>{n(overlap.paired)} MRs with a known result from each bot.</p></div>
        </div>
        {overlap.paired > 0 ? <ul className={styles.outcomes}>
          {outcomes.map((outcome) => <li key={outcome.label}>
            <div><strong>{outcome.label}</strong><span>
              {outcome.count ? <button type="button" className={styles.outcomeAction} data-cohort={outcome.cohort}
                onClick={() => openCohort(outcome.cohort)}>{n(outcome.count)} MRs</button>
                : n(outcome.count) + " MRs"}
              {" · " + percent(outcome.count, overlap.paired)}
            </span></div>
            <div className={styles.outcomeTrack} aria-hidden="true">
              <i style={{ width: (outcome.count / overlap.paired * 100) + "%", background: outcome.color }} />
            </div>
          </li>)}
        </ul> : <p className={styles.noValues}>No merge requests with both results in the selected filters.</p>}
        {overlap.paired > 0 && <p className={styles.riskNote}>One-bot approvals require a recorded non-approval from the other bot. Missing results are counted in Shared merge requests.</p>}
      </section>
    </div>

    <BothApprovedRisk rows={rows} open={openCohort} />
    <div className={styles.botCards}>
      {cards.map(({ key, name, icon: Icon, description, result, speed }) => <section key={key} className={styles.panel}>
        <div className={styles.panelHeading}>
          <span className={styles.icon}><Icon size={17} aria-hidden="true" /></span>
          <div><h2>{name}</h2><p>{description}</p></div>
        </div>
        <ul className={styles.botFacts}><li>{result}</li><li>{speed}</li></ul>
        <a href={hrefFor(key)} className={styles.botLink} onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onOpen(key);
        }}>Open {name} <IconArrowRight size={15} aria-hidden="true" /></a>
      </section>)}
    </div>
  </div>;
}
