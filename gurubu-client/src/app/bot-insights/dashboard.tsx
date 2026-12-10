"use client";

import {
  IconArrowDown, IconArrowLeft, IconArrowUpRight,
  IconChecklist, IconCode, IconDatabase, IconGitMerge, IconLayoutDashboard,
  IconLoader2, IconRefresh, IconSearch,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  approvalStageForCohort, approvalStages, bothApprovedRiskBandForCohort, bothApprovedRowsForCohort, filterReviews, firstApprovalTargetMinutes, isOverviewCohort, mergeMonthForCohort,
  overlapCohortTitle, overlapRowsForCohort, parseBotInsightsRows,
  reviewShortcuts, reviewsForCohort, riskBands, summarizeReviews, validDay,
  type ApprovalStage, type QaRecord, type Review, type ReviewFilters, type ReviewImport,
} from "./review-data";
import styles from "./dashboard.module.css";
import ReviewPerformance from "./review-performance";
import QaFindings from "./qa-findings";
import { readFindingsQuery, writeFindingsQuery } from "./qa-findings-data";
import QaPerformance from "./qa-performance";
import BotOverview from "./bot-overview";
import {
  qaExecutorFields, qaOutcomeFields, qaQueues, qaRiskBandForCohort, qaRowsForCohort, qaTimingFields,
} from "./qa-performance-data";

const tabs = [
  { key: "overview", label: "Overview", icon: IconLayoutDashboard },
  { key: "qa", label: "QA Bot", icon: IconChecklist },
  { key: "review", label: "Code Review Bot", icon: IconCode },
] as const;

type View = typeof tabs[number]["key"];
type Location = ReviewFilters & { view: View; cohort: string; findings: string };
const initial: Location = { view: "review", from: "", to: "", project: "", cohort: "", findings: "" };
const allowedCohorts = new Set([
  ...reviewShortcuts.map(({ key }) => key), ...riskBands.map(({ key }) => "risk-" + key),
  "slow-first-approval", "longest-merge", "all-mrs",
]);

function readLocation(): Location {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  const cohort = params.get("cohort") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return {
    findings: readFindingsQuery(params).toString(),
    view: view === "overview" || view === "qa" ? view : "review",
    cohort: view === "overview" ? isOverviewCohort(cohort) ? cohort : "" : (view === "qa" ? cohort === "all-mrs" || qaQueues.some(({ key }) => key === cohort) || qaRiskBandForCohort(cohort)
      : allowedCohorts.has(cohort) || mergeMonthForCohort(cohort) || approvalStageForCohort(cohort)) ? cohort : "",
    project: params.get("project") ?? "",
    from: validDay(from) ? from : "",
    to: validDay(to) ? to : "",
  };
}

function locationHref(location: Location) {
  const params = new URLSearchParams();
  if (location.view !== "review") params.set("view", location.view);
  if (location.from) params.set("from", location.from);
  if (location.to) params.set("to", location.to);
  if (location.project) params.set("project", location.project);
  if (location.cohort) params.set("cohort", location.cohort);
  writeFindingsQuery(params, new URLSearchParams(location.findings));
  const query = params.toString();
  return "/bot-insights" + (query ? "?" + query : "");
}

const number = new Intl.NumberFormat("en-US");
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const metric = (value: number | null) => value === null ? "—" : decimal.format(value);
const amount = (count: number) => number.format(count);
const monthLabel = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const hours = (value: number | null) => value === null ? "—" : metric(value) + " h";
const displayDay = (day: string) => date.format(new Date(day));

function stageDuration(value: number | null) {
  if (value === null) return "—";
  return value < 1 ? metric(value * 60) + " min" : hours(value);
}

type QaSortKey = `qa:${keyof QaRecord}`;
type SortKey = "title" | "project" | "score" | "comments" | "approved" | "collectedAt" | "mergeHours" | ApprovalStage | QaSortKey;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const tokens = new Intl.NumberFormat("en-US");
const qaColumns: {
  key: QaSortKey; label: string; type: "status" | "duration" | "count" | "reason" | "currency" | "tokens";
}[] = [
  { key: "qa:approved", label: "QA result", type: "status" },
  ...qaOutcomeFields.map(({ key, label }) => ({ key: ("qa:" + key) as QaSortKey, label, type: "count" as const })),
  ...qaTimingFields.map(({ key, label }) => ({ key: ("qa:" + key) as QaSortKey, label, type: "duration" as const })),
  ...qaExecutorFields.map(({ key, label }) => ({
    key: ("qa:" + key) as QaSortKey,
    label,
    type: (key === "costUsd" ? "currency" : key === "turns" ? "count" : "tokens") as const,
  })),
  { key: "qa:reason", label: "Non-pass reason", type: "reason" },
];
const columns: { key: SortKey; label: string }[] = [
  { key: "title", label: "Merge request" }, { key: "score", label: "Risk score" },
  { key: "approved", label: "Bot result" }, { key: "comments", label: "Human comments" },
  { key: "project", label: "Jira project" }, { key: "collectedAt", label: "Collected" },
];

function isQaSortKey(key: SortKey): key is QaSortKey {
  return key.startsWith("qa:");
}

function sortValue(row: Review, key: SortKey) {
  if (key === "firstApproval") return row.approved === true ? row.firstApprovalHours : null;
  if (key === "betweenApprovals" || key === "afterLastApproval") {
    return row.approvalTiming?.[key] ?? null;
  }
  if (isQaSortKey(key)) return row.qa?.[key.slice(3) as keyof QaRecord] ?? null;
  return row[key];
}

function ReviewList({ rows, title, onClose, showMergeDuration, showFirstApproval, isQa, showQaResult, initialSort }: {
  rows: Review[]; title: string; onClose: () => void; showMergeDuration: boolean; showFirstApproval: boolean; isQa: boolean;
  showQaResult: boolean; initialSort: SortKey;
}) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(25);
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: initialSort, ascending: false });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  const matches = useMemo(() => rows
    .filter((row) => row.title.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((first, second) => {
      const a = sortValue(first, sort.key);
      const b = sortValue(second, sort.key);
      if (a === b) return second.collectedAt - first.collectedAt;
      if (a === null) return 1;
      if (b === null) return -1;
      const order = typeof a === "string" ? a.localeCompare(String(b)) : Number(a) - Number(b);
      return sort.ascending ? order : -order;
    }), [rows, search, sort]);

  const showTiming = showMergeDuration && !showFirstApproval && rows.some(({ approvalTiming }) => approvalTiming !== null);
  const firstApprovalColumn = approvalStages[0];
  const timingColumns = showTiming ? approvalStages : showFirstApproval || initialSort === "firstApproval" ? [firstApprovalColumn] : [];
  const mergeColumn = { key: "mergeHours" as const, label: "Merge duration" };
  const durationColumns = showMergeDuration
    ? initialSort === "firstApproval" ? [...timingColumns, mergeColumn] : [mergeColumn, ...timingColumns]
    : showFirstApproval ? [firstApprovalColumn] : [];
  const reviewColumns = showQaResult && !isQa
    ? [...columns.slice(0, 3), { key: "qa:approved" as const, label: "QA result" }, ...durationColumns, ...columns.slice(3)]
    : [...columns.slice(0, 3), ...durationColumns, ...columns.slice(3)];
  const listColumns = isQa
    ? [columns[0], ...qaColumns, ...(showMergeDuration ? [mergeColumn] : []), ...columns.slice(-2)]
    : reviewColumns;

  function sortBy(key: SortKey) {
    setSort(({ key: previous, ascending }) => ({
      key,
      ascending: previous === key ? !ascending : key === "title" || key === "project",
    }));
    setLimit(25);
  }

  return <section className={styles.panel}>
    <div className={styles.listHeader}>
      <button className={styles.back} type="button" onClick={onClose}><IconArrowLeft size={17} /> Back to dashboard</button>
      <h2 ref={heading} tabIndex={-1}>{title}</h2>
      <div className={styles.listTools}>
        <p aria-live="polite">{amount(matches.length)} of {amount(rows.length)} MRs</p>
        <label className={styles.search}><IconSearch size={17} />
          <input type="search" placeholder="Search MR titles" aria-label="Search MR titles" value={search}
            onChange={(event) => { setSearch(event.target.value); setLimit(25); }} />
        </label>
      </div>
    </div>
    {matches.length ? <>
      <div className={styles.tableScroll + (isQa ? " " + styles.qaListTable : "")}>
        <table>
          <thead><tr>{listColumns.map(({ key, label }) => <th key={key} scope="col"
            aria-sort={sort.key === key ? sort.ascending ? "ascending" : "descending" : "none"}>
            <button type="button" onClick={() => sortBy(key)}>{label}{sort.key === key &&
              <IconArrowDown size={13} style={sort.ascending ? { transform: "rotate(180deg)" } : undefined} />}</button>
          </th>)}</tr></thead>
          <tbody>{matches.slice(0, limit).map((row) => <tr key={row.link}>
            <td><a href={row.link} target="_blank" rel="noopener noreferrer" aria-label={row.title + " (opens in a new tab)"}>
              {row.title}<IconArrowUpRight size={15} aria-hidden="true" />
            </a></td>
            {isQa ? <>{qaColumns.map(({ key, type }) => {
              const value = sortValue(row, key);
              return <td key={key}>{
                type === "status" ? <span className={value === true ? styles.approved : styles.result}>
                  {value === true ? "Approved" : value === false ? "Not approved" : "Unknown"}
                </span>
                : type === "duration" ? stageDuration(typeof value === "number" ? value : null)
                : type === "currency" && typeof value === "number" ? usd.format(value)
                : type === "tokens" && typeof value === "number" ? tokens.format(value)
                : type === "reason" && typeof value === "string" ? <details className={styles.qaReason}>
                    <summary>View reason</summary><p>{value}</p>
                  </details>
                : value ?? "—"
              }</td>;
            })}
              {showMergeDuration && <td>{hours(row.mergeHours)}</td>}
            </> : <>
            <td>{row.score ?? "Unknown"}</td>
            <td><span className={row.approved === true ? styles.approved : styles.result}>
              {row.approved === true ? "Approved" : row.approved === false ? "Not approved" : "Unknown"}
            </span></td>
            {showQaResult && <td><span className={row.qa?.approved === true ? styles.approved : styles.result}>
              {row.qa?.approved === true ? "Approved" : row.qa?.approved === false ? "Not approved" : "Unknown"}
            </span></td>}
            {durationColumns.map(({ key }) => <td key={key}>
              {key === "mergeHours" ? hours(row.mergeHours)
                : stageDuration(key === "firstApproval" && row.approved === true ? row.firstApprovalHours : row.approvalTiming?.[key] ?? null)}
            </td>)}
            <td>{row.comments ?? "Unknown"}</td>
            </>}
            <td>{row.project ?? "Unmapped"}</td>
            <td>{date.format(row.collectedAt)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {matches.length > limit && <div className={styles.listFooter}>
        <button type="button" className={styles.secondary} onClick={() => setLimit(limit + 25)}>Show more MRs</button>
      </div>}
    </> : <p className={styles.listEmpty}>{search ? "No MR titles match your search." : "No MRs match this group and the current filters."}</p>}
  </section>;
}

function ReportLoading({ slow }: { slow: boolean }) {
  return <section className={styles.loadingReport} aria-labelledby="report-loading-title">
    <div className={styles.loadingMessage} role="status">
      <span className={styles.loadingIcon}><IconLoader2 size={23} className={styles.spinner} aria-hidden="true" /></span>
      <div><h2 id="report-loading-title">Loading bot results from Juno</h2>
        <p>{slow ? "Juno is still responding. The dashboard will open when the report is ready."
          : "Fetching merge requests and bot results."}</p>
      </div>
    </div>
    <div className={styles.loadingCards} aria-hidden="true">
      <div><i /><i /><i /></div>
      <div><i /><i /><i /></div>
    </div>
  </section>;
}

export default function Dashboard() {
  const [location, setLocation] = useState<Location>(initial);
  const [data, setData] = useState<ReviewImport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [slowLoad, setSlowLoad] = useState(false);
  const main = useRef<HTMLElement>(null);
  const activeTrigger = useRef("");

  useEffect(() => {
    const sync = () => {
      const next = readLocation();
      if (new URLSearchParams(window.location.search).get("view") === "iteration") {
        window.history.replaceState(null, "", locationHref(next));
      }
      setLocation(next);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function navigate(patch: Partial<Location>, replace = false) {
    const next = { ...location, ...patch };
    const href = locationHref(next) + ("findings" in patch ? "#qa-findings" : "");
    if (href === window.location.pathname + window.location.search + window.location.hash) return;
    if (replace) window.history.replaceState(null, "", href);
    else window.history.pushState(null, "", href);
    setLocation(next);
  }

  const loadReport = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setSlowLoad(false);
    setError("");
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");
      if (!apiUrl) throw new Error("The Bot Insights backend is not configured.");
      const response = await fetch(apiUrl + "/bot-insights", {
        cache: "no-store", credentials: "include", signal,
      });
      const report: unknown = await response.json();
      if (!response.ok) {
        const message = report && typeof report === "object" && "error" in report ? report.error : null;
        throw new Error(typeof message === "string" ? message : "Bot Insights data could not be loaded.");
      }
      setData(parseBotInsightsRows(report));
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error && !(cause instanceof SyntaxError)
        ? cause.message : "Juno data could not be loaded. Try refreshing.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadReport(controller.signal);
    return () => controller.abort();
  }, [loadReport]);

  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setSlowLoad(true), 8_000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  function openCohort(cohort: string, trigger = cohort) {
    activeTrigger.current = trigger;
    navigate({ cohort });
    main.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  function closeCohort() {
    navigate({ cohort: "" });
    requestAnimationFrame(() => {
      const trigger = [...(main.current?.querySelectorAll<HTMLButtonElement>("[data-cohort]") ?? [])]
        .find((button) => button.dataset.cohort === activeTrigger.current);
      if (trigger) trigger.focus();
      else main.current?.focus({ preventScroll: true });
    });
  }

  const from = location.from || data?.from || "";
  const to = location.to || data?.to || "";
  const project = location.project;
  const rows = useMemo(() => data ? filterReviews(data.rows, { from, to, project }) : [], [data, from, to, project]);
  const stats = useMemo(() => summarizeReviews(rows), [rows]);
  const isQa = location.view === "qa";
  const isOverview = location.view === "overview";
  const qaQueue = isQa ? qaQueues.find(({ key }) => key === location.cohort) : undefined;
  const qaRiskBand = isQa ? qaRiskBandForCohort(location.cohort) : undefined;
  const combinedRiskBand = isOverview ? bothApprovedRiskBandForCohort(location.cohort) : undefined;
  const list = useMemo(() => {
    if (isOverview) {
      if (bothApprovedRiskBandForCohort(location.cohort)) return bothApprovedRowsForCohort(rows, location.cohort);
      if (overlapCohortTitle(location.cohort)) return overlapRowsForCohort(rows, location.cohort);
      return [];
    }
    return isQa ? qaRowsForCohort(rows, location.cohort) : reviewsForCohort(rows, location.cohort);
  }, [rows, location.cohort, isOverview, isQa]);
  const slowFirstApproval = location.cohort === "slow-first-approval";
  const longestMerge = location.cohort === "longest-merge";
  const mergeMonth = mergeMonthForCohort(location.cohort);
  const approvalStage = approvalStageForCohort(location.cohort);
  const overlapTitle = isOverview ? overlapCohortTitle(location.cohort) : null;
  const cohortTitle = overlapTitle ?? (location.cohort === "all-mrs" ? "All merge requests" : combinedRiskBand ? "Both bots approved · " + combinedRiskBand.label : qaQueue ? qaQueue.title : qaRiskBand ? "QA by risk score · " + qaRiskBand.label : slowFirstApproval ? "First bot approval took over " + firstApprovalTargetMinutes + " minutes"
    : longestMerge ? "Longest merge durations"
    : mergeMonth ? "Longest merge durations · " + monthLabel.format(new Date(mergeMonth + "-01T00:00:00Z"))
    : approvalStage
      ? "Longest times · " + approvalStages.find(({ key }) => key === approvalStage)?.label
      : reviewShortcuts.find(({ key }) => key === location.cohort)?.title
    ?? riskBands.find(({ key }) => "risk-" + key === location.cohort)?.label
    ?? "Merge requests");

  const showQaResult = isOverview && !!location.cohort;
  const filtersDirty = !!(location.from || location.to || project);
  const isReview = location.view === "review";
  return <div className={styles.shell + " " + styles.reviewShell} data-clarity-mask="true">
    <header className={styles.header}><div className={styles.headerInner}>
      <a className={styles.brand} href={locationHref({ ...location, view: "review", cohort: "" })}
        onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault(); navigate({ view: "review", cohort: "" });
        } }}>
        <span><IconGitMerge size={21} /></span>Bot Insights
      </a>
      <nav aria-label="Bot Insights">{tabs.map(({ key, label, icon: Icon }) =>
        <a key={key} href={locationHref({ ...location, view: key, cohort: "" })}
          aria-current={location.view === key ? "page" : undefined}
          onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
            event.preventDefault(); navigate({ view: key, cohort: "" });
          } }}><Icon size={17} aria-hidden="true" />{label}</a>)}</nav>
      <button className={styles.primary} type="button" disabled={loading} onClick={() => void loadReport()}>
        {loading ? <IconLoader2 size={16} className={styles.spinner} aria-hidden="true" /> : <IconRefresh size={16} aria-hidden="true" />}
        {loading ? data ? "Refreshing…" : "Loading data…" : "Refresh data"}
      </button>
    </div></header>

    <main className={styles.main} ref={main} tabIndex={-1}>
      <div className={styles.heading}>
        <div>
          <h1>{tabs.find(({ key }) => key === location.view)?.label}</h1>
          {isReview && <p>Track bot approval coverage, first-approval speed, and merge times.</p>}
          {isQa && <p>Track QA reports, bot approvals, and test outcomes by merge request.</p>}
          {isOverview && <p>See how code review and QA results overlap on the same merge requests.</p>}
        </div>
        {data && <div className={styles.filters}>
          <label>Jira project<select value={project} onChange={(event) => navigate({ project: event.target.value })}>
            <option value="">All projects</option>
            {project && project !== "unmapped" && !data.projects.includes(project) &&
              <option value={project}>{project}</option>}
            {data.projects.map((key) => <option value={key} key={key}>{key}</option>)}
            <option value="unmapped">Unmapped</option>
          </select></label>
          <label>From (UTC)<input type="date" value={from} max={to || undefined}
            onChange={(event) => navigate({ from: event.target.value })} /></label>
          <label>To (UTC)<input type="date" value={to} min={from || undefined}
            onChange={(event) => navigate({ to: event.target.value })} /></label>
          <button type="button" className={styles.reset} disabled={!filtersDirty}
            onClick={() => navigate({ from: "", to: "", project: "" })}>Reset</button>
        </div>}
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!data ? loading ? <ReportLoading slow={slowLoad} /> : <section className={styles.empty}>
        <span className={styles.emptyIcon}><IconDatabase size={31} aria-hidden="true" /></span>
        <h2>Bot results unavailable</h2>
        <button className={styles.primary} type="button" onClick={() => void loadReport()}>Try again</button>
      </section> : <>
        {loading && <div className={styles.refreshStatus} role="status">
          <IconLoader2 size={17} className={styles.spinner} aria-hidden="true" />
          <div><strong>Refreshing data from Juno</strong>
            <p>{slowLoad ? "Juno is still responding. The last loaded report remains visible."
              : "Showing the last loaded report while the new data is fetched."}</p>
          </div>
        </div>}
        <p className={styles.context}>
          <button type="button" className={styles.contextCount} data-cohort="context-mrs"
            title="Show all merge requests in this filter"
            onClick={() => openCohort(isOverview ? "overlap-all" : "all-mrs", "context-mrs")}>
            {amount(rows.length)} MRs
          </button>
          <span className={styles.contextMeta} role="status">
            {from && to && " · " + displayDay(from) + " – " + displayDay(to)}
            {" · Juno"}
            {(data.rejected > 0 || data.duplicates > 0) &&
              " · Report skipped " + amount(data.rejected) + " invalid and " + amount(data.duplicates) + " duplicate rows"}
          </span>
        </p>
        {location.cohort ? <ReviewList key={location.cohort} rows={list} title={cohortTitle} onClose={closeCohort} isQa={isQa}
          showQaResult={showQaResult}
          showMergeDuration={!!(combinedRiskBand || qaRiskBand || mergeMonth || approvalStage || longestMerge || slowFirstApproval) || location.cohort.startsWith("risk-") || location.cohort === "below-false" || location.cohort === "overlap-both-approved" || location.cohort === "qa-high-cost" || location.cohort === "qa-has-executor"}
          showFirstApproval={data.hasFirstApprovalColumn && location.cohort.startsWith("risk-")}
          initialSort={qaQueue?.sort ?? (qaRiskBand ? "qa:firstReport" : undefined) ?? (slowFirstApproval ? "firstApproval" : approvalStage ?? (combinedRiskBand || mergeMonth || longestMerge ? "mergeHours" : "score"))} />
          : isOverview ? <BotOverview rows={rows} review={stats} openCohort={openCohort}
              hrefFor={(view) => locationHref({ ...location, view, cohort: "" })}
              onOpen={(view) => navigate({ view, cohort: "" })} />
          : isQa ? <QaPerformance rows={rows} open={openCohort}
              from={from < data.from ? data.from : from} to={to > data.to ? data.to : to} />
          : <ReviewPerformance rows={rows} stats={stats} open={openCohort}
              from={from < data.from ? data.from : from} to={to > data.to ? data.to : to} />}
      </>}
      {isQa && !location.cohort && <QaFindings queryString={location.findings}
        listSearch={locationHref(location).split("?")[1]} onChange={(findings, replace) => navigate({ findings }, replace)} />}
    </main>
  </div>;
}
