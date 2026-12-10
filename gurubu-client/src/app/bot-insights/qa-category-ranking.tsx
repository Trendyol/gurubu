import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { statuses, type Counts, type FindingsList } from "./qa-findings-data";
import type { QueryLink, QueryPatch } from "./qa-team-overview";
import SortableHeading from "./sortable-heading";
import qa from "./qa-findings.module.css";

const outcomeLabels = { FAILED: "Failed", BLOCKED: "Blocked", MOCKED: "Mocked" };
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

export function OutcomeBadges({ counts }: { counts: Counts }) {
  return <span className={qa.badges}>{statuses.filter(s => counts[s] > 0).map(s =>
    <span key={s} className={qa.badge} data-status={s}><b>{counts[s]}</b> {outcomeLabels[s]}</span>)}</span>;
}

export default function QaCategoryRanking({ summary, query, link, display, status }: {
  summary: FindingsList["summary"]; query: URLSearchParams; link: QueryLink; display: (patch: QueryPatch) => void; status: string;
}) {
  const sort = query.get("categorySort") || "findingCount";
  const ascending = query.get("categoryDirection") === "asc";
  const expanded = query.get("expanded") === "1";
  const sorted = [...summary.categories].sort((a, b) => {
    const order = sort === "category" ? a.category.localeCompare(b.category, "en")
      : sort === "mrCount" ? a.mrCount - b.mrCount : a.findingCount - b.findingCount;
    return (ascending ? order : -order) || b.findingCount - a.findingCount || b.mrCount - a.mrCount || a.category.localeCompare(b.category, "en");
  });
  const leadingCount = summary.topCategories[0]?.findingCount || 0;
  const rows = expanded ? sorted : sorted.slice(0, 5);
  const scope = query.get("team") || "All teams";
  function heading(key: string, label: string) {
    return <SortableHeading label={label} active={sort === key} ascending={ascending}
      onSort={() => display({ categorySort: key, categoryDirection: (key === sort ? !ascending : key === "category") ? "asc" : "desc" })} />;
  }
  return <section className={qa.rankCard} aria-labelledby="qa-rank-heading">
    <div className={qa.rankHeading}><div>
      <h3 id="qa-rank-heading">Recurring categories <span>{scope}</span></h3>
      <p>{summary.findingCount} matching findings on {summary.mrsWithFindings} MRs · Each MR counts once per category.</p>
    </div></div>
    {rows.length ? <>
      <div className={qa.rankScroll} role="region" tabIndex={0} aria-label="Category ranking table">
        <table className={qa.rankTable} aria-label="Recurring categories">
          <thead><tr>{heading("category", "Category")}{heading("findingCount", "Findings")}{heading("mrCount", "Affected MRs")}<th scope="col">Outcomes</th></tr></thead>
          <tbody>{rows.map(c => <tr key={c.category} data-leading={c.findingCount === leadingCount}>
            <th scope="row"><a {...link({ panel: "mrs", category: c.category, status })} aria-label={`Show merge requests for ${c.category}`}>{c.category}</a></th>
            <td><div className={qa.frequency}><b>{c.findingCount}</b><span>{percent.format(c.findingCount / summary.findingCount)}</span>
              <i aria-hidden="true"><i style={{ width: percent.format(c.findingCount / summary.findingCount) }} /></i></div></td>
            <td>{c.mrCount}</td><td><OutcomeBadges counts={c.statusCounts} /></td>
          </tr>)}</tbody>
        </table>
      </div>
      {sorted.length > 5 && <button type="button" className={qa.expand} aria-expanded={expanded} onClick={() => display({ expanded: expanded ? "" : "1" })}>
        {expanded ? <IconChevronUp size={15} aria-hidden="true" /> : <IconChevronDown size={15} aria-hidden="true" />}
        {expanded ? "Show 5 categories" : `Show all ${sorted.length} categories`}</button>}
    </> : <p className={qa.rankEmpty}>No categorized findings match these filters.</p>}
  </section>;
}
