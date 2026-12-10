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

test("reuses the Bot Insights connection and supports a token scoped to findings", async () => {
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
    expect(JSON.parse(options.body)).toEqual({ id: "findings-id", version: "v2", data: { request } });
    process.env.QA_FINDINGS_JUNO_TOKEN = "example-findings";
    await execute(request);
    expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer example-findings");
    expect(getBotInsightsJunoConnection().headers.Authorization).toBe("Bearer example-shared");
  } finally { jest.restoreAllMocks(); }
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
    mrs: [mrs[0], mrs[1], { ...mrs[2], team: "Platform" }],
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
});

test.each([{ page: "0" }, { from: "2026-02-31" }, { from: "2026-12-31", to: "2026-01-01" },
  { sort: ["title"] }, { status: "PASSED" }])("rejects invalid filters %j", (query) => {
  expect(() => readQuery(query)).toThrow("Invalid QA findings parameter");
});
