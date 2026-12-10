import { columns, mergedDay, type FindingsList } from "./qa-findings-data";
import type { QueryPatch } from "./qa-team-overview";
import { OutcomeBadges } from "./qa-category-ranking";
import SortableHeading from "./sortable-heading";
import styles from "./dashboard.module.css";
import qa from "./qa-findings.module.css";

export default function QaMrList({ data, detailHref, update }: {
  data: FindingsList; detailHref: (mrKey: string) => string; update: (patch: QueryPatch) => void;
}) {
  const { page, summary } = data;
  const sort = data.sort.field;
  const ascending = data.sort.direction === "asc";
  return <section className={styles.panel} aria-labelledby="qa-mrs-heading">
    <div className={qa.cardHead}><h2 id="qa-mrs-heading">Matching merge requests</h2>
      <p>{summary.findingCount} findings across {summary.mrsWithFindings} of {summary.mrCount} matching MRs · {summary.mrCount - summary.mrsWithFindings} MRs without findings</p>
    </div>
    {data.items.length ? <div className={styles.tableScroll} role="region" aria-label="Matching merge requests" tabIndex={0}>
      <table aria-label="QA findings by merge request">
        <thead><tr>{columns.map(([key, label]) => key === "categories" ? <th key={key} scope="col">{label}</th> : <SortableHeading key={key} label={label} active={sort === key}
          ascending={ascending} onSort={() => update({ sort: key, direction: (sort === key ? !ascending :
            ["title", "jiraKey", "team"].includes(key)) ? "asc" : "desc" })} />)}</tr></thead>
        <tbody>{data.items.map((mr) => <tr key={mr.mrKey}>
          <td><a href={detailHref(mr.mrKey)}>{mr.title || "MR !" + mr.iid}</a></td>
          <td>!{mr.iid}</td><td>{mr.jiraKey || "Unlinked"}</td><td>{mr.team || "Unassigned"}</td><td>{mergedDay(mr.mergedAt)}</td>
          <td className={qa.mrCategories}>{mr.categoryCounts.length ? <>
            {mr.categoryCounts.slice(0, 2).map(c => <span key={c.category}>{c.category} <b>×{c.findingCount}</b></span>)}
            {mr.categoryCounts.length > 2 && <small>+{mr.categoryCounts.length - 2} more</small>}
          </> : <small>{mr.findingCount ? "Unclassified" : "—"}</small>}</td>
          <td><strong>{mr.findingCount}</strong>{mr.findingCount ? <OutcomeBadges counts={mr.statusCounts} /> :
            <small className={qa.breakdown}>{mr.hasReport ? "No current findings" : "No QA report"}</small>}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className={styles.listEmpty}>{data.summary.mrCount ? "This page is outside the matching results." : "No merge requests match these filters."}</p>}
    <nav className={styles.listFooter + " " + qa.pager} aria-label="QA findings pages">
      <span role="status">{data.totalPages ? "Page " + page + " of " + data.totalPages : "0 matching pages"} · {data.pageSize} MRs per page</span>
      <div>{page > data.totalPages && page > 1
        ? <button className={styles.secondary} onClick={() => update({ page: "1" })}>First page</button>
        : <button className={styles.secondary} disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>Previous</button>}
        <button className={styles.secondary} disabled={page >= data.totalPages} onClick={() => update({ page: String(page + 1) })}>Next</button></div>
    </nav>
  </section>;
}
