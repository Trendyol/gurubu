import assert from "node:assert/strict";
import test from "node:test";
import { findingsHref, listRequest, readFindingsQuery, safeSource, snapshotNotice, withReportDates } from "../src/app/bot-insights/qa-findings-data.ts";

test("uses dashboard project and dates and restores findings filters in standalone and detail links", () => {
  const dashboard = new URLSearchParams("view=qa&from=2026-10-01&to=2026-12-09&project=SFWP&qaFrom=2026-12-01&qaStatus=all&qaSearch=WEB-7&qaSort=iid&qaDirection=asc&qaPage=2");
  const findings = readFindingsQuery(dashboard);
  const request = new URLSearchParams(listRequest(findings));
  assert.equal(request.get("from"), "2026-10-01");
  assert.equal(request.get("project"), "SFWP");
  assert.equal(request.has("status"), false);
  assert.equal(request.get("page"), "2");
  assert.equal(request.has("weekly"), false);
  const href = new URL(findingsHref(findings), "https://example.com");
  assert.equal(href.pathname, "/bot-insights/qa");
  assert.equal(href.searchParams.get("to"), "2026-12-09");
  assert.equal(href.searchParams.has("qaFrom"), false);
  assert.equal(href.searchParams.has("view"), false);
  assert.equal(findingsHref(findings, "42!7"), `/bot-insights/qa/42!7${href.search}`);
  assert.equal(readFindingsQuery(new URLSearchParams("qaFrom=2026-12-01")).get("from"), "2026-12-01");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(listRequest(new URLSearchParams("project=SFWP")))), { project: "SFWP", pageSize: "1", weekly: "true" });
  assert.deepEqual(Object.fromEntries(new URLSearchParams(listRequest(new URLSearchParams("project=SFWP"), { weekly: false }))), { project: "SFWP", pageSize: "1" });
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams())).has("status"), false);
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams("panel=mrs"))).get("status"), "FAILED");
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams("panel=mrs"))).get("sort"), "findingCount");
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams("page=2"))).get("status"), "FAILED");
  const oldComparison = readFindingsQuery(new URLSearchParams("qaPanel=comparison&project=SFWP&qaPage=2&qaStatus=BLOCKED&qaCategorySort=mrCount&qaCategoryDirection=asc&qaAllCategories=1&qaTeamSort=leading&qaTeamDirection=asc"));
  assert.equal(oldComparison.get("panel"), "teams");
  assert.equal(oldComparison.has("teamSort"), false);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(listRequest(oldComparison))), { project: "SFWP", status: "BLOCKED", pageSize: "1", weekly: "true" });
});

test("opens original HTTPS source links without adding credentials", () => {
  const source = "https://git.example/project/uploads/image.png";
  assert.equal(safeSource(source), source);
  assert.equal(safeSource("javascript:alert(1)"), null);
  assert.equal(safeSource("https://user@example.com/image"), null);
  assert.equal(safeSource(null), null);
});

test("uses report dates when the global overrides are cleared", () => {
  const reportDates = { from: "2026-09-10", to: "2026-12-09" };
  const afterReset = new URLSearchParams("panel=teams&status=BLOCKED");
  const request = new URLSearchParams(listRequest(withReportDates(afterReset, reportDates)));
  assert.deepEqual(Object.fromEntries(request), { status: "BLOCKED", from: reportDates.from, to: reportDates.to, pageSize: "1", weekly: "true" });
  assert.equal(findingsHref(afterReset), "/bot-insights/qa?qaStatus=BLOCKED&qaPanel=teams");
  const explicit = new URLSearchParams("from=2026-09-03&to=2026-12-10");
  assert.equal(withReportDates(explicit, reportDates).toString(), explicit.toString());
  const beforeReport = withReportDates(new URLSearchParams("to=2026-09-03"), reportDates);
  assert.equal(beforeReport.get("from"), beforeReport.get("to"));
  const afterReport = withReportDates(new URLSearchParams("from=2026-12-10"), reportDates);
  assert.equal(afterReport.get("from"), afterReport.get("to"));
});

test("warns about incomplete QA data without attributing the queue to the selected team", () => {
  assert.equal(snapshotNotice({ stale: false }), "");
  assert.match(snapshotNotice({ stale: true }), /Recent changes may be missing/);
  assert.match(snapshotNotice({ stale: true, source: { pendingMrs: 1 } }), /1 MR is pending/);
  assert.match(snapshotNotice({ stale: true, source: { pendingMrs: 54 } }), /54 MRs are pending across all teams/);
});
