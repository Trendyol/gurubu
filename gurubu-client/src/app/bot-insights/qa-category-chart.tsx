import type { AnchorHTMLAttributes } from "react";
import { statuses, type FindingsList } from "./qa-findings-data";
import { OutcomeBadges } from "./qa-category-ranking";
import performance from "./review-performance.module.css";
import qa from "./qa-findings.module.css";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("en-US");

export default function QaCategoryChart({ summary, limit, link }: {
  summary: FindingsList["summary"]; limit: number;
  link?: (category: string) => AnchorHTMLAttributes<HTMLAnchorElement>;
}) {
  const categories = summary.categories.slice(0, limit);
  return <ol className={performance.outcomes} aria-label="Most frequent QA issue categories">
    {categories.map(({ category, findingCount, mrCount, statusCounts }) => <li key={category}>
      <div className={qa.rankLabel}>
        <strong>{link ? <a {...link(category)}>{category}</a> : category}</strong>
        <span><b>{number.format(findingCount)} {findingCount === 1 ? "finding" : "findings"}</b>
          {" · " + percent.format(findingCount / summary.findingCount)}</span>
      </div>
      <div className={performance.outcomeTrack + " " + qa.outcomeBar} aria-hidden="true">
        {statuses.filter(status => statusCounts[status] > 0).map(status => <i key={status} data-status={status}
          style={{ width: percent.format(statusCounts[status] / summary.findingCount) }} />)}
      </div>
      <div className={qa.rankDetails}>
        <OutcomeBadges counts={statusCounts} />
        <small>{number.format(mrCount)} affected {mrCount === 1 ? "MR" : "MRs"}</small>
      </div>
    </li>)}
  </ol>;
}
