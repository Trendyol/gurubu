"use client";

import { IconChartBar, IconGitPullRequest, IconSearch } from "@tabler/icons-react";
import { useEffect, useRef, useState, type AnchorHTMLAttributes } from "react";
import { findingsPanel, listRequest, statuses, writeFindingsQuery, type FindingsList } from "./qa-findings-data";
import { useQaFindings } from "./use-qa-findings";
import QaTeamOverview, { type QueryPatch } from "./qa-team-overview";
import QaMrList from "./qa-mr-list";
import QaCategoryRanking from "./qa-category-ranking";
import styles from "./dashboard.module.css";
import qa from "./qa-findings.module.css";

export default function QaFindings({ queryString, listSearch, onChange }: {
  queryString: string; listSearch: string; onChange: (query: string, replace?: boolean) => void;
}) {
  const query = new URLSearchParams(queryString);
  const mode = findingsPanel(query);
  const status = query.get("status") || (mode === "mrs" ? "FAILED" : "all");
  const { data, lastData, error, retry } = useQaFindings<FindingsList>(listRequest(query), query.has("q") ? 160 : 0);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [moreFilters, setMoreFilters] = useState(false);
  const secondaryCount = ["category", "from", "to", "q"].filter(key => query.get(key)).length;
  const initialAnchor = useRef(false);
  useEffect(() => {
    initialAnchor.current = window.location.hash === "#qa-findings";
  }, []);
  useEffect(() => {
    if (data && initialAnchor.current) {
      section.current?.scrollIntoView({ block: "start", behavior: "instant" });
      initialAnchor.current = false;
    }
  }, [data]);

  function nextQuery(patch: QueryPatch) {
    const next = new URLSearchParams(query);
    next.set("panel", mode);
    if (!("page" in patch)) next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }
  function update(patch: QueryPatch, replace = false) {
    onChange(nextQuery(patch).toString(), replace);
  }
  function link(patch: QueryPatch): AnchorHTMLAttributes<HTMLAnchorElement> {
    const next = nextQuery(patch);
    const search = new URLSearchParams(listSearch);
    writeFindingsQuery(search, next);
    return { href: "/bot-insights?" + search + "#qa-findings", onClick(event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onChange(next.toString());
      heading.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView({ block: "start", behavior: "instant" });
    } };
  }

  const display = (patch: QueryPatch) => update({ ...patch, page: query.get("page") || "" });
  const lastInView = lastData && ((lastData.pageSize === 1) === (mode === "teams")) ? lastData : undefined;
  const visible = data ?? lastInView;
  const options = (data ?? lastData)?.options;
  function selectFilter(key: "team" | "category", values: string[] = []) {
    const value = query.get(key) || "";
    return <label>{key === "team" ? "Team" : "Category"}
      <select name={key} value={value} onChange={event => update({ [key]: event.target.value })}>
        <option value="">{key === "team" ? "All teams" : "All categories"}</option>
        {value && !values.includes(value) && <option>{value}</option>}
        {values.map(option => <option key={option}>{option}</option>)}
      </select></label>;
  }

  return <section ref={section} id="qa-findings" className={qa.section} aria-labelledby="qa-findings-heading">
    <header className={qa.header}><div>
      <h2 ref={heading} tabIndex={-1} id="qa-findings-heading">Team QA insights</h2>
      <p>Where testing gets stuck across merged Storefront MRs.</p>
    </div>
      <nav className={qa.mode} aria-label="QA insights views">
        <a {...link({ panel: "teams" })} aria-current={mode === "teams" ? "page" : undefined}><IconChartBar size={16} aria-hidden="true" />Team overview</a>
        <a {...link({ panel: "mrs" })} aria-current={mode === "mrs" ? "page" : undefined}><IconGitPullRequest size={16} aria-hidden="true" />Merge requests</a>
      </nav>
    </header>
    <div className={qa.filters} role="group" aria-label="QA insight filters">
      {selectFilter("team", options?.teams)}
      <label>Status<select name="status" value={status} onChange={e => update({ status: e.target.value })}>
        <option value="all">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
      <button type="button" className={qa.more} aria-expanded={moreFilters} aria-controls="qa-more-filters" onClick={() => setMoreFilters(!moreFilters)}>
        {moreFilters ? "Fewer filters" : "More filters"}{secondaryCount > 0 && ` (${secondaryCount})`}
      </button>
      <div className={qa.extraFilters} id="qa-more-filters" data-open={moreFilters}>
        {selectFilter("category", options?.categories)}
        <label>Merged from (UTC)<input name="from" type="date" value={query.get("from") || ""} max={query.get("to") || undefined}
          onChange={e => update({ from: e.target.value })} /></label>
        <label>Merged through (UTC)<input name="to" type="date" value={query.get("to") || ""} min={query.get("from") || undefined}
          onChange={e => update({ to: e.target.value })} /></label>
        <label>Search findings<span className={qa.search}><IconSearch size={15} aria-hidden="true" />
          <input type="search" name="q" autoComplete="off" spellCheck={false} placeholder="Jira, MR or scenario…" maxLength={256} value={query.get("q") || ""}
            onChange={e => update({ q: e.target.value }, true)} /></span></label>
      </div>
      <button type="button" className={qa.clear} onClick={() => onChange(new URLSearchParams({ panel: mode, status: "all" }).toString())}>Clear filters</button>
    </div>
    {error ? <div className={qa.feedback} role="alert"><p>{error}</p><button type="button" className={styles.secondary} onClick={retry}>Retry findings</button></div>
      : !visible ? <p className={qa.feedback} role="status">Loading QA insights…</p>
      : <>
        {!data && <p className={qa.updating} role="status">Updating results…</p>}
        {visible.stale && <p className={qa.feedback} role="status">Showing the last successful index from {new Date(visible.fetchedAt).toLocaleString()}.</p>}
        <div inert={!data} aria-busy={!data} className={qa.results}>
          {mode === "teams" && <QaTeamOverview summary={visible.summary} link={link} status={status} query={query} display={display} />}
          {(mode === "mrs" || query.has("team")) && <QaCategoryRanking summary={visible.summary}
            query={query} link={link} display={display} status={status} />}
          {mode === "mrs" && <QaMrList data={visible} update={update} listSearch={listSearch} />}
        </div>
      </>}
  </section>;
}
