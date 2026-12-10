const { FindingsError } = require("./qaFindings");

const statuses = ["FAILED", "BLOCKED", "MOCKED"];
const sortFields = ["iid", "title", "jiraKey", "team", "mergedAt", "findingCount"];
const filterKeys = ["team", "category", "status", "mockUsed", "from", "to", "q"];
const keys = new Set([...filterKeys, "sort", "direction", "page", "pageSize"]);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const counts = () => ({ FAILED: 0, BLOCKED: 0, MOCKED: 0 });

function invalid(field) {
  throw new FindingsError(400, "Invalid QA findings parameter: " + field + ".");
}

function readQuery(query) {
  for (const [key, value] of Object.entries(query)) {
    if (!keys.has(key) || typeof value !== "string" || !value.trim() || value.length > 256) invalid(key);
  }
  const { sort = "mergedAt", direction = "desc", page = "1", pageSize = "25", ...filters } = query;
  if (!sortFields.includes(sort)) invalid("sort");
  if (!["asc", "desc"].includes(direction)) invalid("direction");
  if (filters.status && !statuses.includes(filters.status)) invalid("status");
  if (filters.mockUsed !== undefined) {
    if (!["true", "false"].includes(filters.mockUsed)) invalid("mockUsed");
    filters.mockUsed = filters.mockUsed === "true";
  }
  for (const key of ["from", "to"]) {
    if (!filters[key]) continue;
    const date = new Date(filters[key] + "T00:00:00Z");
    if (!/^\d{4}-\d\d-\d\d$/.test(filters[key]) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== filters[key]) invalid(key);
  }
  if (filters.from && filters.to && filters.from > filters.to) invalid("date range");
  if (!/^[1-9]\d*$/.test(page) || Number(page) > 1_000_000) invalid("page");
  if (!/^[1-9]\d*$/.test(pageSize) || Number(pageSize) > 100) invalid("pageSize");
  return { filters, sort, direction, page: Number(page), pageSize: Number(pageSize) };
}

function countCategory(buckets, category, mrKey, status) {
  if (!buckets.has(category)) buckets.set(category, { findingCount: 0, mrs: new Set() });
  const bucket = buckets.get(category);
  bucket.findingCount++;
  bucket.mrs.add(mrKey);
  if (statuses.includes(status)) {
    bucket.statusCounts ??= counts();
    bucket.statusCounts[status]++;
  }
}

function rankCategories(buckets) {
  return Array.from(buckets, ([category, bucket]) => ({
    category, findingCount: bucket.findingCount, mrCount: bucket.mrs.size,
  })).sort((a, b) => b.findingCount - a.findingCount || b.mrCount - a.mrCount || compare(a.category, b.category));
}

function listFindings(index, { filters, sort, direction, page, pageSize }) {
  const items = [];
  const buckets = new Map();
  const teams = new Map();
  const summary = { mrCount: 0, qaReportMrCount: 0, mrsWithFindings: 0, findingCount: 0,
    caseFindingCount: 0, reportFindingCount: 0, mockUsedCount: 0, statusCounts: counts() };
  const needle = filters.q?.trim().toLowerCase();
  const matchesText = (...fields) => fields.some((value) => value?.toLowerCase().includes(needle));
  for (const mr of index.mrs) {
    if (filters.team && mr.team !== filters.team) continue;
    if (filters.from || filters.to) {
      const day = mr.mergedAt && new Date(mr.mergedAt).toISOString().slice(0, 10);
      if (!day || (filters.from && day < filters.from) || (filters.to && day > filters.to)) continue;
    }
    const matchesMr = !needle || matchesText(mr.mrKey, mr.jiraKey, mr.title, mr.mrUrl);
    const selected = (index.findingsByMr.get(mr.mrKey) || []).filter((row) =>
      (!filters.status || row.status === filters.status) && (!filters.category || row.category === filters.category) &&
      (filters.mockUsed === undefined || filters.mockUsed === row.mockUsed) &&
      (matchesMr || matchesText(row.findingKey, row.scenarioName, row.category)));
    if (!selected.length && (!matchesMr || filters.status || filters.category || filters.mockUsed !== undefined)) continue;
    if (!teams.has(mr.team)) teams.set(mr.team, {
      team: mr.team, mrCount: 0, mrsWithFindings: 0, findingCount: 0, categories: new Map(),
    });
    const team = teams.get(mr.team);
    team.mrCount++;
    team.findingCount += selected.length;
    if (selected.length) team.mrsWithFindings++;
    const statusCounts = counts();
    const categories = new Map();
    for (const row of selected) {
      if (statuses.includes(row.status)) {
        summary.statusCounts[row.status]++;
        statusCounts[row.status]++;
      }
      if (row.mockUsed === true) summary.mockUsedCount++;
      if (row.scope === "case") summary.caseFindingCount++;
      if (row.scope === "report") summary.reportFindingCount++;
      if (row.category) {
        countCategory(buckets, row.category, mr.mrKey, row.status);
        countCategory(team.categories, row.category, mr.mrKey);
        categories.set(row.category, (categories.get(row.category) || 0) + 1);
      }
    }
    summary.findingCount += selected.length;
    if (selected.length) summary.mrsWithFindings++;
    if (mr.hasReport) summary.qaReportMrCount++;
    const categoryCounts = Array.from(categories, ([category, findingCount]) => ({ category, findingCount }))
      .sort((a, b) => b.findingCount - a.findingCount || compare(a.category, b.category));
    items.push({ ...mr, findingCount: selected.length, statusCounts, categoryCounts });
  }
  summary.mrCount = items.length;
  const rankedCategories = rankCategories(buckets);
  summary.topCategories = rankedCategories.slice(0, 10);
  summary.categories = rankedCategories.map(item => ({
    ...item, statusCounts: buckets.get(item.category).statusCounts ?? counts(),
  }));
  summary.teams = Array.from(teams.values(), ({ categories, ...team }) => {
    const ranked = rankCategories(categories);
    return { ...team, leadingCategories: ranked.filter((item) => item.findingCount === ranked[0].findingCount) };
  }).sort((a, b) => b.findingCount - a.findingCount || b.mrsWithFindings - a.mrsWithFindings || compare(a.team, b.team));
  const value = (row) => sort === "mergedAt" ? Date.parse(row.mergedAt) : row[sort] ?? "";
  const sign = direction === "desc" ? -1 : 1;
  items.sort((a, b) => sign * compare(value(a), value(b)) || compare(a.mrKey, b.mrKey));
  const offset = (page - 1) * pageSize;
  return { ok: true, op: "list", schemaVersion: 1, sort: { field: sort, direction }, items: items.slice(offset, offset + pageSize), summary, options: index.options, page, pageSize,
    totalPages: Math.ceil(items.length / pageSize) };
}

module.exports = { readQuery, listFindings };
