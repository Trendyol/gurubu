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
type TeamTotal = { team: string; mrCount: number; mrsWithFindings: number; findingCount: number; leadingCategories: CategoryTotal[] };
export type FindingsList = {
  items: (Mr & { findingCount: number; statusCounts: Counts; categoryCounts: { category: string; findingCount: number }[] })[];
  options: { teams: string[]; categories: string[]; statuses: Status[] };
  summary: { mrCount: number; qaReportMrCount: number; mrsWithFindings: number; findingCount: number;
    caseFindingCount: number; reportFindingCount: number; statusCounts: Counts;
    topCategories: CategoryTotal[]; categories: (CategoryTotal & { statusCounts: Counts })[]; teams: TeamTotal[] };
  sort: { field: string; direction: string };
  page: number; pageSize: number; totalPages: number; fetchedAt: string; stale: boolean;
};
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

// The dashboard date filters use collection time. These dates use merge time.
const params = {
  q: "qaSearch", status: "qaStatus", category: "qaCategory", team: "qaTeam", from: "qaFrom", to: "qaTo",
  sort: "qaSort", direction: "qaDirection", page: "qaPage", panel: "qaPanel",
  categorySort: "qaCategorySort", categoryDirection: "qaCategoryDirection", expanded: "qaAllCategories",
  teamSort: "qaTeamSort", teamDirection: "qaTeamDirection",
};
export type QueryKey = keyof typeof params;
export function readFindingsQuery(search: URLSearchParams) {
  const query = new URLSearchParams();
  for (const [key, name] of Object.entries(params)) {
    const value = search.get(name);
    if (value) query.set(key, value);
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
  // Older shared list links contain filters or a page but no panel.
  return query.get("panel") === "teams" || !query.size ? "teams" : "mrs";
}

export function listRequest(query: URLSearchParams) {
  const request = new URLSearchParams(query);
  const overview = findingsPanel(query) === "teams";
  for (const key of ["panel", "categorySort", "categoryDirection", "expanded", "teamSort", "teamDirection"]) request.delete(key);
  if (overview) {
    request.delete("sort");
    request.delete("direction");
    request.delete("page");
    request.set("pageSize", "1");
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
