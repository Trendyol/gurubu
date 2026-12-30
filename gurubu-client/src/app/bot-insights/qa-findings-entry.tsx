import { IconAlertTriangle, IconArrowRight } from "@tabler/icons-react";
import Link from "next/link";
import type { ReviewFilters } from "./review-data";
import { findingsHref, listRequest, readFindingsQuery, snapshotNotice, type FindingsList } from "./qa-findings-data";
import { useQaFindings } from "./use-qa-findings";
import QaCategoryChart from "./qa-category-chart";
import performance from "./review-performance.module.css";
import qa from "./qa-findings.module.css";

const number = new Intl.NumberFormat("en-US");

export default function QaFindingsEntry({ from, to, project }: ReviewFilters) {
  const filters = new URLSearchParams({ from, to, project });
  const { data, error } = useQaFindings<FindingsList>(listRequest(readFindingsQuery(filters), { weekly: false }));
  const summary = data?.summary;

  return <section className={performance.panel + " " + qa.entry} aria-labelledby="qa-findings-entry">
    <div className={qa.entryHeader}>
      <div className={performance.panelHeading}>
        <span className={performance.icon}><IconAlertTriangle size={17} aria-hidden="true" /></span>
        <div><h2 id="qa-findings-entry">Most frequent QA issues</h2>
          <p>Top reasons tests failed, were blocked, or used mocks.</p></div>
      </div>
      <Link className={performance.queueLink} href={findingsHref(filters)}>
        <strong>View findings</strong><IconArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
    {data?.stale && <p className={qa.note} role="status">{snapshotNotice(data)}</p>}
    {summary?.categories.length ? <>
      <QaCategoryChart summary={summary} limit={3} />
      <p className={performance.riskNote}>Share of {number.format(summary.findingCount)} findings across {number.format(summary.mrsWithFindings)} of {number.format(summary.mrCount)} matching MRs.</p>
    </> : <p className={performance.riskNote} role="status">{error ? "QA issue preview unavailable." : summary
      ? "No QA issue categories match these filters." : "Loading QA issues…"}</p>}
  </section>;
}
