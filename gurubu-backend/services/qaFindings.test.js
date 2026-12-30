const { createSnapshotCache, execute, freshness } = require("./qaFindings");
const { getBotInsightsJunoConnection } = require("./botInsightsJuno");
const { listFindings, readQuery } = require("./qaFindingsList");

const options = { teams: ["Web"], categories: ["Fixture", "Layout"], statuses: ["FAILED", "BLOCKED"] };
const mrs = [1, 2, 3].map((id) => ({ mrKey: "42!" + id, iid: id, team: "Web", hasReport: id !== 3,
  mergedAt: "2026-12-01T12:00:00Z", title: "Update " + id, jiraKey: "WEB-" + id }));
const findings = [
  { mrKey: "42!1", scope: "case", status: "FAILED", category: "Layout", scenarioName: "Small screen" },
  { mrKey: "42!1", scope: "report", status: "BLOCKED", category: "Fixture" },
  { mrKey: "42!2", scope: "case", status: "FAILED", category: "Layout", scenarioName: "Large screen" },
];
const data = { mrs, findings, options };

test("uses Juno’s live workflow for snapshots and details with the shared or scoped token", async () => {
  const request = { op: "snapshot" };
  const response = { ok: true, op: "snapshot", schemaVersion: 1 };
  jest.replaceProperty(process, "env", { ...process.env, TYAI_BASE_URL: "",
    BOT_INSIGHTS_JUNO_AGENT: "example-agent", BOT_INSIGHTS_JUNO_TOKEN: "example-shared",
    BOT_INSIGHTS_JUNO_WORKFLOW_ID: "legacy-id", QA_FINDINGS_JUNO_WORKFLOW_ID: "findings-id", QA_FINDINGS_JUNO_TOKEN: "" });
  const fetch = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true, json: async () => ({ status: "completed", output: { response } }),
  });
  try {
    await expect(execute(request)).rejects.toMatchObject({ status: 503 });
    for (const base of ["http://example.invalid", "https://user:example@example.invalid"]) {
      process.env.TYAI_BASE_URL = base;
      await expect(execute(request)).rejects.toMatchObject({ status: 503 });
    }
    expect(fetch).not.toHaveBeenCalled();
    process.env.TYAI_BASE_URL = "https://example.invalid/api/v1/";
    await expect(execute(request)).resolves.toEqual(response);
    const [url, options] = fetch.mock.calls[0];
    expect(url.href).toBe("https://example.invalid/api/v1/execution/result");
    expect(options.headers).toMatchObject({ Authorization: "Bearer example-shared", "X-TYAI-Agent": "example-agent" });
    expect(JSON.parse(options.body)).toEqual({ id: "findings-id", data: { request } });
    process.env.QA_FINDINGS_JUNO_TOKEN = "example-findings";
    const detail = { op: "detail", mrKey: "42!1" };
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({
      status: "completed", output: { response: { ...response, op: "detail" } },
    }) });
    await execute(detail);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ id: "findings-id", data: { request: detail } });
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer example-findings");
    expect(getBotInsightsJunoConnection().headers.Authorization).toBe("Bearer example-shared");
  } finally { jest.restoreAllMocks(); }
});

test.each([
  [true, 54, true], [true, 0, true], [false, 1, true], [false, 0, false],
])("retains verified findings when the source is stale=%s with %i pending MRs", async (stale, pendingMrs, expected) => {
  const source = { pendingMrs, stale, skippedMrs: 0, publishedAt: "2026-12-10T00:00:00Z",
    coveredThrough: "2026-12-09T23:59:59Z", backlog: { private: true } };
  const index = await createSnapshotCache(async () => ({ ...data, source }))();
  expect(index.stale).toBe(expected);
  expect(index.source).toEqual({ pendingMrs, skippedMrs: 0, publishedAt: "2026-12-10T00:00:00.000Z",
    coveredThrough: "2026-12-09T23:59:59.000Z" });
  expect(listFindings(index, readQuery({})).summary.findingCount).toBe(3);
});

test("does not treat missing source metadata as a fresh sync", async () => {
  expect((await createSnapshotCache(async () => data)()).stale).toBe(true);
});

test("coalesces cold reads and keeps the last complete index on refresh failure", async () => {
  jest.useFakeTimers();
  try {
    const load = jest.fn().mockResolvedValueOnce(data).mockResolvedValueOnce({ mrs: [] }).mockResolvedValue(data);
    const snapshot = createSnapshotCache(load);
    const [first, other] = await Promise.all([snapshot(), snapshot()]);
    expect(first).toBe(other);
    expect(load).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(freshness);
    expect(await snapshot()).toBe(first);
    await jest.advanceTimersByTimeAsync(1);
    expect(await snapshot()).toBe(first);
    expect(load).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(30_000);
    await snapshot();
    await jest.advanceTimersByTimeAsync(1);
    expect((await snapshot()).fetchedAt).toBeGreaterThan(first.fetchedAt);
    expect(load).toHaveBeenCalledTimes(3);
  } finally { jest.useRealTimers(); }
});

test("filters the same finding, keeps zero-finding MRs and totals all pages before sorting and slicing", async () => {
  const index = await createSnapshotCache(async () => data)();
  const list = (params) => listFindings(index, readQuery(params));
  expect(list({}).summary).toMatchObject({ mrCount: 3, mrsWithFindings: 2, qaReportMrCount: 2 });
  expect(list({ status: "FAILED", category: "Fixture" }).items).toHaveLength(0);
  const page = list({ status: "FAILED", pageSize: "1", page: "2", sort: "findingCount" });
  expect(page.items.map((mr) => mr.iid)).toEqual([2]);
  expect(page.summary.topCategories).toEqual([{ category: "Layout", mrCount: 2, findingCount: 2 }]);
  expect(list({ q: "small screen" }).summary.findingCount).toBe(1);
  expect(list({ q: "web-1" }).summary.findingCount).toBe(2);
  expect(list({ from: "2026-12-01", to: "2026-12-01", sort: "iid", direction: "desc" }).items[0].iid).toBe(3);
  expect(list({ page: "500" })).toMatchObject({ items: [], totalPages: 1 });
});

test("ranks teams on the full match, groups repeated findings by MR and preserves tied categories and zero findings", async () => {
  const index = await createSnapshotCache(async () => ({ ...data,
    mrs: [mrs[0], mrs[1], { ...mrs[2], team: "Platform", jiraKey: null }],
    findings: [...findings, { ...findings[1], scope: "case" }],
  }))();
  const list = params => listFindings(index, readQuery(params)).summary;
  expect(list({ pageSize: "1", page: "2" }).categories).toEqual([
    { category: "Layout", findingCount: 2, mrCount: 2, statusCounts: { FAILED: 2, BLOCKED: 0, MOCKED: 0 } },
    { category: "Fixture", findingCount: 2, mrCount: 1, statusCounts: { FAILED: 0, BLOCKED: 2, MOCKED: 0 } },
  ]);
  expect(listFindings(index, readQuery({ sort: "findingCount" })).items[0].categoryCounts).toEqual([
    { category: "Fixture", findingCount: 2 }, { category: "Layout", findingCount: 1 },
  ]);
  expect(list({ pageSize: "1", page: "2" }).teams).toEqual([
    { team: "Web", mrCount: 2, mrsWithFindings: 2, findingCount: 4, leadingCategories: [
      { category: "Layout", findingCount: 2, mrCount: 2 }, { category: "Fixture", findingCount: 2, mrCount: 1 },
    ] },
    { team: "Platform", mrCount: 1, mrsWithFindings: 0, findingCount: 0, leadingCategories: [] },
  ]);
  expect(list({ status: "BLOCKED", team: "Web" }).teams).toEqual([
    { team: "Web", mrCount: 1, mrsWithFindings: 1, findingCount: 2, leadingCategories: [
      { category: "Fixture", findingCount: 2, mrCount: 1 },
    ] },
  ]);
  expect(list({ project: "WEB", status: "BLOCKED", from: "2026-12-01" }).findingCount).toBe(2);
  expect(list({ project: "unknown" }).mrCount).toBe(0);
  expect(listFindings(index, readQuery({ project: "unmapped" }))).toMatchObject({
    summary: { mrCount: 1, findingCount: 0 }, options: { projects: ["WEB"] },
  });
});

test("counts filtered findings across pages by UTC merge week and retains covered zeroes and gaps", async () => {
  const index = await createSnapshotCache(async () => ({ ...data,
    mrs: [
      { ...mrs[0], mergedAt: "2026-11-24T12:00:00Z" },
      { ...mrs[1], mergedAt: "2026-11-30T01:00:00+02:00" }, // Still Sunday in UTC.
      { ...mrs[2], mergedAt: "2026-12-07T12:00:00Z" },
      { ...mrs[0], mrKey: "42!4", mergedAt: "2026-12-15T12:00:00Z" },
      { ...mrs[0], mrKey: "42!5", mergedAt: "2026-12-15T12:00:00Z", jiraKey: "OTHER-5" },
    ],
    findings: [...findings, { ...findings[0], mrKey: "42!5" }],
  }))();
  const filters = { status: "FAILED", category: "Layout", project: "WEB", from: "2026-11-25", to: "2026-12-21", pageSize: "1" };
  const list = (query) => listFindings(index, readQuery(query));
  expect(list(filters).trend).toBeUndefined();
  const result = list({ ...filters, weekly: "true" });
  expect(result.summary.findingCount).toBe(1);
  expect(list({ weekly: "true", pageSize: "1" }).trend.weeks[0].findingCount).toBe(3);
  expect(result.trend).toMatchObject({ from: "2026-11-25", to: "2026-12-15", weeks: [
    { week: Date.parse("2026-11-23"), mrCount: 1, qaReportMrCount: 1, affectedMrCount: 1, findingCount: 1 },
    { week: Date.parse("2026-11-30"), mrCount: 0, qaReportMrCount: 0, affectedMrCount: 0, findingCount: 0 },
    { week: Date.parse("2026-12-07"), mrCount: 1, qaReportMrCount: 0, affectedMrCount: 0, findingCount: 0 },
    { week: Date.parse("2026-12-14"), mrCount: 1, qaReportMrCount: 1, affectedMrCount: 0, findingCount: 0 },
  ] });
  const partial = list({ weekly: "true", to: "2026-12-01" }).trend.matchingWeekdays;
  expect(partial).toMatchObject({
    from: Date.parse("2026-12-01"), to: Date.parse("2026-12-01"),
    previous: { findingCount: 2, mrCount: 1 }, latest: { findingCount: 0, mrCount: 0 },
  });
});

test.each([{ page: "0" }, { from: "2026-02-31" }, { from: "2026-12-31", to: "2026-01-01" },
  { sort: ["title"] }, { status: "PASSED" }, { weekly: "yes" }])("rejects invalid filters %j", (query) => {
  expect(() => readQuery(query)).toThrow("Invalid QA findings parameter");
});
