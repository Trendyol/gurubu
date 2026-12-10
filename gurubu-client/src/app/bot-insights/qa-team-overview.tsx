import { IconChartBar, IconListNumbers } from "@tabler/icons-react";
import type { AnchorHTMLAttributes } from "react";
import { statuses, type FindingsList, type QueryKey } from "./qa-findings-data";
import QaCategoryChart from "./qa-category-chart";
import performance from "./review-performance.module.css";
import qa from "./qa-findings.module.css";

export type QueryPatch = Partial<Record<QueryKey, string>>;
export type QueryLink = (patch: QueryPatch) => AnchorHTMLAttributes<HTMLAnchorElement>;

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const share = (count: number, total: number) => percent.format(total ? count / total : 0);
const outcomeNames = { FAILED: "Failed", BLOCKED: "Blocked", MOCKED: "Mocked" };

export default function QaTeamOverview({ summary, link, status }: {
  summary: FindingsList["summary"]; link: QueryLink; status: string;
}) {
  const { findingCount, caseFindingCount, reportFindingCount, mrCount, mrsWithFindings, qaReportMrCount, categories, statusCounts } = summary;
  const unknownScope = findingCount - caseFindingCount - reportFindingCount;
  const evidence = (patch: QueryPatch) => link({ panel: "mrs", status, ...patch });
  if (!mrCount) return <p className={qa.feedback} role="status">No merge requests match these filters. Try another Jira project or a wider date range.</p>;

  return <div className={performance.split}>
      <section className={performance.panel} aria-labelledby="qa-top-categories-heading">
        <div className={performance.panelHeading}>
          <span className={performance.icon}><IconListNumbers size={17} aria-hidden="true" /></span>
          <div><h2 id="qa-top-categories-heading">Top issue categories</h2>
            <p>Share of all {findingCount} matching findings</p></div>
        </div>
        {categories.length ? <QaCategoryChart summary={summary} limit={5} link={(category) => evidence({ category })} />
          : <p className={qa.note}>No categories to rank for these MRs.</p>}
      </section>
      <section className={performance.panel} aria-labelledby="qa-outcomes-heading">
        <div className={performance.panelHeading}>
          <span className={performance.icon}><IconChartBar size={17} aria-hidden="true" /></span>
          <h2 id="qa-outcomes-heading">QA issues by outcome</h2>
        </div>
        <div className={performance.hero}><p>Matching findings</p><strong>{findingCount}</strong>
          <p>{mrsWithFindings} of {mrCount} matching MRs have findings</p></div>
        <div className={performance.outcomeTrack + " " + qa.outcomeBar} aria-hidden="true">{statuses.filter(s => statusCounts[s] > 0).map(s => <i key={s} data-status={s}
          style={{ width: share(statusCounts[s], findingCount) }} />)}</div>
        <div className={qa.legend}>{statuses.map(s => <a key={s} className={qa.status} data-status={s} {...evidence({ status: s })}>
          {outcomeNames[s]} <b>{statusCounts[s]}</b></a>)}</div>
        <p className={qa.note}>{caseFindingCount} case-level · {reportFindingCount} report-level{unknownScope > 0 && ` · ${unknownScope} unspecified`} · {qaReportMrCount} MRs with a QA report</p>
      </section>
    </div>;
}
