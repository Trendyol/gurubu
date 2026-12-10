"use client";

import { IconArrowLeft, IconChartBar, IconGitPullRequest, IconSearch } from "@tabler/icons-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type AnchorHTMLAttributes, type ReactNode, type Ref } from "react";
import { dashboardFilters, findingsHref, findingsPanel, listRequest, readFindingsQuery, statuses, withReportDates, type FindingsList } from "./qa-findings-data";
import { useQaFindings } from "./use-qa-findings";
import QaTeamOverview, { type QueryPatch } from "./qa-team-overview";
import QaIssueTrend from "./qa-issue-trend";
import QaMrList from "./qa-mr-list";
import QaCategoryRanking from "./qa-category-ranking";
import BotInsightsHeader, { type View } from "./bot-insights-header";
import BotInsightsFilters from "./bot-insights-filters";
import { loadBotInsightsReport, useBotInsightsReportDates } from "./bot-insights-report";
import styles from "./dashboard.module.css";
import performance from "./review-performance.module.css";
import qa from "./qa-findings.module.css";

export function QaFindingsShell({ search = new URLSearchParams(), children, heading, filters }: {
  search?: Pick<URLSearchParams, "get">; children: ReactNode; heading?: Ref<HTMLHeadingElement>; filters?: ReactNode;
}) {
  function hrefFor(view: View) {
    const filters = dashboardFilters(search);
    if (view !== "review") filters.set("view", view);
    return "/bot-insights" + (filters.size ? "?" + filters : "");
  }
  return <div className={styles.shell + " " + styles.reviewShell} data-clarity-mask="true">
    <BotInsightsHeader view="qa" hrefFor={hrefFor} />
    <main className={styles.main + " " + qa.page}>
      <a className={styles.back} href={hrefFor("qa")}><IconArrowLeft size={16} aria-hidden="true" />Back to QA Bot</a>
      <div className={styles.heading}><div>
        <h1 ref={heading} tabIndex={-1}>Most frequent QA issues</h1>
        <p>Compare why tests failed, were blocked, or used mocks across merged Storefront MRs.</p>
      </div>{filters}</div>
      {children}
    </main>
  </div>;
}

export default function QaFindings() {
  const search = useSearchParams();
  const query = readFindingsQuery(search);
  const mode = findingsPanel(query);
  const status = query.get("status") || (mode === "mrs" ? "FAILED" : "all");
  const { dates: reportDates, setDates: setReportDates } = useBotInsightsReportDates();
  const [reportDatesUnavailable, setReportDatesUnavailable] = useState(false);
  const effectiveQuery = withReportDates(query, reportDates);
  const { data, lastData, error, retry } = useQaFindings<FindingsList>(listRequest(effectiveQuery), query.has("q") ? 160 : 0);
  const heading = useRef<HTMLHeadingElement>(null);
  const global = dashboardFilters(query);
  const loadingReportDates = !reportDates && !reportDatesUnavailable;
  const needsDefaultDates = !query.has("from") || !query.has("to");

  useEffect(() => {
    if (reportDates) return;
    const controller = new AbortController();
    loadBotInsightsReport(controller.signal).then(({ from, to }) => {
      if (!controller.signal.aborted) setReportDates({ from, to });
    }).catch(() => {
      if (!controller.signal.aborted) setReportDatesUnavailable(true);
    });
    return () => controller.abort();
  }, [reportDates, setReportDates]);

  function navigate(next: URLSearchParams, replace = false) {
    const href = findingsHref(next);
    if (href === window.location.pathname + window.location.search) return;
    if (replace) window.history.replaceState(null, "", href);
    else window.history.pushState(null, "", href);
  }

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
    navigate(nextQuery(patch), replace);
  }
  function link(patch: QueryPatch): AnchorHTMLAttributes<HTMLAnchorElement> {
    const next = nextQuery(patch);
    return { href: findingsHref(next), onClick(event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(next);
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } };
  }

  const display = (patch: QueryPatch) => update({ ...patch, page: query.get("page") || "" });
  const lastInView = lastData && ((lastData.pageSize === 1) === (mode !== "mrs")) ? lastData : undefined;
  const visible = data ?? lastInView;
  const options = (data ?? lastData)?.options;
  const category = query.get("category") || "";
  const categories = options?.categories ?? [];
  const filters = <BotInsightsFilters from={effectiveQuery.get("from") || ""} to={effectiveQuery.get("to") || ""}
    project={global.get("project") || ""} projects={options?.projects ?? []} dirty={global.size > 0}
    resetPending={loadingReportDates} onChange={update} />;

  return <QaFindingsShell search={global} heading={heading} filters={filters}>
    <nav className={qa.mode} aria-label="QA issues views">
      <a {...link({ panel: "teams" })} aria-current={mode === "teams" ? "page" : undefined}><IconChartBar size={16} aria-hidden="true" />Team overview</a>
      <a {...link({ panel: "mrs" })} aria-current={mode === "mrs" ? "page" : undefined}><IconGitPullRequest size={16} aria-hidden="true" />Merge requests</a>
    </nav>
    <div className={qa.filters} role="group" aria-label="QA issue filters">
      <label>Status<select name="status" value={status} onChange={e => update({ status: e.target.value })}>
        <option value="all">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select></label>
      <label>Category<select name="category" value={category} onChange={event => update({ category: event.target.value })}>
        <option value="">All categories</option>
        {category && !categories.includes(category) && <option>{category}</option>}
        {categories.map(option => <option key={option}>{option}</option>)}
      </select></label>
      <label>Search findings<span className={qa.search}><IconSearch size={15} aria-hidden="true" />
          <input type="search" name="q" autoComplete="off" spellCheck={false} placeholder="Jira, MR or scenario…" maxLength={256} value={query.get("q") || ""}
            onChange={e => update({ q: e.target.value }, true)} /></span></label>
      <button type="button" className={styles.secondary + " " + qa.clear} onClick={() => update({ status: "all", category: "", q: "" })}>Clear filters</button>
    </div>
    {reportDatesUnavailable && needsDefaultDates && <p className={qa.note} role="status">Default dates are unavailable. You can set the date range manually.</p>}
    {loadingReportDates && needsDefaultDates ? <p className={qa.feedback} role="status">Loading the default date range…</p>
      : error ? <div className={qa.feedback} role="alert"><p>{error}</p><button type="button" className={styles.secondary} onClick={retry}>Retry findings</button></div>
      : !visible ? <p className={qa.feedback} role="status">Loading QA issues…</p>
      : <>
        {!data && <p className={qa.updating} role="status">Updating results…</p>}
        <div inert={!data} aria-busy={!data} className={qa.results}>
          {mode === "teams" && <QaTeamOverview summary={visible.summary} link={link} status={status} />}
          {mode === "teams" && visible.trend && <div className={performance.performance}>
            <QaIssueTrend trend={visible.trend} category={category} status={status} />
          </div>}
          {(mode === "mrs" || (mode === "teams" && query.has("project"))) && <QaCategoryRanking summary={visible.summary}
            query={query} link={link} display={display} status={status} />}
          {mode === "mrs" && <QaMrList data={visible} update={update} detailHref={(mrKey) => findingsHref(query, mrKey)} />}
        </div>
      </>}
  </QaFindingsShell>;
}
