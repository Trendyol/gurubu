import { IconArrowRight, IconChevronRight } from "@tabler/icons-react";
import type { AnchorHTMLAttributes } from "react";
import { statuses, type FindingsList, type QueryKey } from "./qa-findings-data";
import SortableHeading from "./sortable-heading";
import qa from "./qa-findings.module.css";

export type QueryPatch = Partial<Record<QueryKey, string>>;
export type QueryLink = (patch: QueryPatch) => AnchorHTMLAttributes<HTMLAnchorElement>;

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const share = (count: number, total: number) => percent.format(total ? count / total : 0);
const outcomeNames = { FAILED: "Failed", BLOCKED: "Blocked", MOCKED: "Mocked" };

export default function QaTeamOverview({ summary, link, status, query, display }: {
  summary: FindingsList["summary"]; link: QueryLink; status: string; query: URLSearchParams; display: (patch: QueryPatch) => void;
}) {
  const { findingCount, caseFindingCount, reportFindingCount, mrCount, mrsWithFindings, qaReportMrCount, topCategories, teams, statusCounts } = summary;
  const leading = topCategories[0];
  const unknownScope = findingCount - caseFindingCount - reportFindingCount;
  const categories = topCategories.slice(0, 5);
  const evidence = (patch: QueryPatch) => link({ panel: "mrs", status, ...patch });
  const categoryLink = (team: string, category: string) => <a {...evidence({ team, category })}
    aria-label={`Inspect ${team} merge requests for ${category}`}>{category}</a>;
  const sort = query.get("teamSort") || "leading";
  const ascending = query.get("teamDirection") === "asc";
  const rankedTeams = [...teams].sort((a, b) => {
    const value = (t: typeof a) => sort === "findingCount" ? t.findingCount : sort === "affected" ? t.mrsWithFindings : t.leadingCategories[0]?.findingCount || 0;
    const order = sort === "team" ? (a.team || "").localeCompare(b.team || "", "en") : value(a) - value(b);
    return (ascending ? order : -order) || b.findingCount - a.findingCount || (a.team || "").localeCompare(b.team || "", "en");
  });
  function heading(key: string, label: string) {
    return <SortableHeading label={label} active={sort === key} ascending={ascending}
      onSort={() => display({ teamSort: key, teamDirection: (sort === key ? !ascending : key === "team") ? "asc" : "desc" })} />;
  }
  if (!mrCount) return <p className={qa.feedback} role="status">No merge requests match these filters. Try another team or a wider merge date range.</p>;
  return <>
    <div className={qa.highlights}>
      <div className={qa.lead}>
        <div className={qa.leadLabel}>{leading && topCategories[1]?.findingCount === leading.findingCount ? "Joint leading category" : "Leading category"}</div>
        <h3>{leading?.category || (findingCount ? "No categorized findings" : "No findings recorded")}</h3>
        {leading && <p><strong>{share(leading.findingCount, findingCount)}</strong> of findings · {leading.findingCount} across {leading.mrCount} MRs</p>}
        <a {...evidence(leading ? { category: leading.category } : {})}>{leading ? "Inspect category" : "Inspect merge requests"} <IconArrowRight size={16} aria-hidden="true" /></a>
      </div>
      <div className={qa.outcomes}>
        <h3>Findings by outcome</h3>
        <div className={qa.volume}><strong>{findingCount}</strong><span>findings on <b>{mrsWithFindings}</b> of <b>{mrCount}</b> matching MRs</span></div>
        <div className={qa.outcomeBar} aria-hidden="true">{statuses.map(s => <i key={s} data-status={s}
          style={{ width: share(statusCounts[s], findingCount) }} />)}</div>
        <div className={qa.legend}>{statuses.map(s => <a key={s} {...evidence({ status: s })} aria-label={`Inspect ${outcomeNames[s]} merge requests`}>
          <i data-status={s} aria-hidden="true" />{outcomeNames[s]} <b>{statusCounts[s]}</b></a>)}</div>
        <p className={qa.note}>{caseFindingCount} case-level · {reportFindingCount} report-level{unknownScope > 0 && ` · ${unknownScope} unspecified`} · {qaReportMrCount} MRs with a QA report</p>
      </div>
    </div>
    {!query.has("team") && <div className={qa.analysisGrid}>
      <div className={qa.card}>
        <div className={qa.cardHead}><h3>Team comparison</h3>
          <p>Compare each team’s most frequent category. Select a team for its full ranking.</p></div>
        <div className={qa.teamScroll} role="region" tabIndex={0} aria-label="Team comparison table">
          <table className={qa.teamTable}><thead><tr>
            {heading("team", "Team")}{heading("leading", "Leading category hits")}{heading("findingCount", "Findings")}{heading("affected", "Affected MRs")}
          </tr></thead>
            <tbody>{rankedTeams.map(team => <tr key={team.team}>
              <th scope="row">{team.team ? <a {...link({ panel: "teams", team: team.team })}>{team.team}<IconChevronRight size={13} aria-hidden="true" /></a> : "Unassigned"}</th>
              <td>{team.leadingCategories.length > 1 ? <details className={qa.ties}>
                <summary>{team.leadingCategories.length} categories tied</summary>
                {team.leadingCategories.map(c => <div key={c.category}>{categoryLink(team.team, c.category)}</div>)}
                <small>{team.leadingCategories[0].findingCount} findings per category</small>
              </details> : team.leadingCategories.length === 1 ? <>
                {categoryLink(team.team, team.leadingCategories[0].category)}
                <small className={qa.teamShare}><b>{team.leadingCategories[0].findingCount} hits</b> · {share(team.leadingCategories[0].findingCount, team.findingCount)} of team findings</small>
                <span className={qa.teamTrack} aria-hidden="true"><i style={{ width: share(team.leadingCategories[0].findingCount, team.findingCount) }} /></span>
              </> : team.findingCount ? "Unclassified" : "No findings"}</td>
              <td>{team.findingCount}</td><td>{team.mrsWithFindings} <span>of {team.mrCount}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className={qa.card}>
        <div className={qa.cardHead}><h3>Top categories</h3>
          <p>Share of all {findingCount} matching findings</p></div>
        {categories.length ? <ol className={qa.ranking}>{categories.map(c => <li key={c.category}>
          <a {...evidence({ category: c.category })}><span className={qa.rankLabel}><span>{c.category}</span><b>{c.findingCount}</b></span>
            <span className={qa.track} aria-hidden="true"><i style={{ width: share(c.findingCount, findingCount) }} /></span>
            <small>{share(c.findingCount, findingCount)} · {c.mrCount} MRs</small></a>
        </li>)}</ol> : <p className={qa.feedback}>No categories to rank for these MRs.</p>}
      </div>
    </div>}
  </>;
}
