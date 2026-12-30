export const statuses = ["FAILED", "BLOCKED", "MOCKED"] as const;
type Status = typeof statuses[number];
export type Counts = Record<Status, number>;
export const columns = [
  ["title", "Merge request"], ["iid", "MR ID"], ["jiraKey", "Jira"], ["team", "Team"],
  ["mergedAt", "Merged (UTC)"], ["categories", "Categories"], ["findingCount", "Findings"],
] as const;

export type Mr = {
  mrKey: string; iid: number; title: string; jiraKey: string | null; mrUrl: string;
  team: string; mergedAt: string | null; hasReport: boolean; reportStatus: string | null;
};
type CategoryTotal = { category: string; findingCount: number; mrCount: number };
export type FindingWeek = { week: number; mrCount: number; qaReportMrCount: number; affectedMrCount: number; findingCount: number };
export type FindingsList = {
  items: (Mr & { findingCount: number; statusCounts: Counts; categoryCounts: { category: string; findingCount: number }[] })[];
  options: { projects: string[]; categories: string[]; statuses: Status[] };
  summary: { mrCount: number; qaReportMrCount: number; mrsWithFindings: number; findingCount: number;
    caseFindingCount: number; reportFindingCount: number; statusCounts: Counts;
    topCategories: CategoryTotal[]; categories: (CategoryTotal & { statusCounts: Counts })[]; teams: { team: string }[] };
  sort: { field: string; direction: string };
  trend?: { from: string; to: string; weeks: FindingWeek[];
    matchingWeekdays?: { from: number; to: number; previous: FindingWeek; latest: FindingWeek } };
  page: number; pageSize: number; totalPages: number; fetchedAt: string; stale: boolean;
  source?: { pendingMrs: number | null; skippedMrs: number | null; coveredThrough: string | null; publishedAt: string | null };
};
export function snapshotNotice(data: Pick<FindingsList, "stale" | "source">) {
  if (!data.stale) return "";
  const pending = data.source?.pendingMrs;
  return pending
    ? `Showing verified QA results. ${pending} ${pending === 1 ? "MR is" : "MRs are"} pending across all teams.`
    : "Showing the last verified QA results. Recent changes may be missing.";
}

export type Finding = {
  findingKey: string; scenarioId: string | null; scenarioName: string | null; scope: string;
  status: Status; category: string | null; confidence: string | null; reason: string | null;
  actualResult: string | null; reviewNotes: string | null; nextAction: string | null; mockUsed: boolean | null;
  reportUrl: string | null; screenshots: string[];
};
export type Detail = {
  mr: Mr; task: { key: string | null; title: string; titleSource: string; url: string | null };
  report: { url: string | null; summary: string | null; status: string | null; updatedAt: string | null;
    counts: Record<string, number | null> | null } | null;
  totalCurrentFindings: number; findings: Finding[];
};

// Both pages share the project and UTC date range. Findings apply it to the MR merge date.
const params = {
  q: "qaSearch", status: "qaStatus", category: "qaCategory", project: "project", from: "from", to: "to",
  sort: "qaSort", direction: "qaDirection", page: "qaPage", panel: "qaPanel",
  categorySort: "qaCategorySort", categoryDirection: "qaCategoryDirection", expanded: "qaAllCategories",
};
const dashboardKeys = ["from", "to", "project"] as const;
export type QueryKey = keyof typeof params;
export function readFindingsQuery(search: Pick<URLSearchParams, "get">) {
  const query = new URLSearchParams();
  for (const [key, name] of Object.entries(params)) {
    const value = search.get(name) ?? (key === "from" ? search.get("qaFrom") : key === "to" ? search.get("qaTo") : null);
    if (value) query.set(key, key === "panel" && value === "comparison" ? "teams" : value);
  }
  return query;
}
export function writeFindingsQuery(search: URLSearchParams, query: URLSearchParams) {
  for (const [key, name] of Object.entries(params)) {
    const value = query.get(key);
    if (value) search.set(name, value);
    else search.delete(name);
  }
}
export function findingsPanel(query: URLSearchParams) {
  const panel = query.get("panel");
  if (panel === "teams" || panel === "mrs") return panel;
  // Older shared list links contain filters or a page but no panel.
  return [...query.keys()].some((key) => !dashboardKeys.some((global) => global === key)) ? "mrs" : "teams";
}

export const findingsPath = "/bot-insights/qa";

export function dashboardFilters(search: Pick<URLSearchParams, "get">) {
  const filters = new URLSearchParams();
  for (const key of dashboardKeys) {
    const value = search.get(key);
    if (value) filters.set(key, value);
  }
  return filters;
}

export function withReportDates(query: URLSearchParams, dates?: { from: string; to: string }) {
  if (!dates) return query;
  const result = new URLSearchParams(query);
  const from = query.get("from");
  const to = query.get("to");
  if (!from && dates.from) result.set("from", to && to < dates.from ? to : dates.from);
  if (!to && dates.to) result.set("to", from && from > dates.to ? from : dates.to);
  return result;
}

export function findingsHref(query: URLSearchParams, mrKey?: string) {
  const params = new URLSearchParams();
  writeFindingsQuery(params, query);
  return findingsPath + (mrKey ? "/" + encodeURIComponent(mrKey) : "") + (params.size ? "?" + params : "");
}

export function listRequest(query: URLSearchParams, { weekly = true } = {}) {
  const request = new URLSearchParams(query);
  const overview = findingsPanel(query) !== "mrs";
  for (const key of ["panel", "categorySort", "categoryDirection", "expanded"]) request.delete(key);
  if (overview) {
    request.delete("sort");
    request.delete("direction");
    request.delete("page");
    request.set("pageSize", "1");
    if (weekly) request.set("weekly", "true");
  } else if (!request.has("sort")) request.set("sort", "findingCount");
  if (request.get("status") === "all") request.delete("status");
  else if (!overview && !request.has("status")) request.set("status", "FAILED");
  if (!request.get("q")?.trim()) request.delete("q");
  return "?" + request.toString();
}

export function safeSource(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function mergedDay(value: string | null) {
  return value ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value)) : "Unknown";
}
