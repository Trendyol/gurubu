import assert from "node:assert/strict";
import test from "node:test";
import { listRequest, readFindingsQuery, safeSource, writeFindingsQuery } from "../src/app/bot-insights/qa-findings-data.ts";

test("restores findings filters, sort and page independently of dashboard collection dates", () => {
  const dashboard = new URLSearchParams("view=qa&from=2026-10-01&qaFrom=2026-12-01&qaStatus=all&qaSearch=WEB-7&qaSort=iid&qaDirection=asc&qaPage=2");
  const findings = readFindingsQuery(dashboard);
  const request = new URLSearchParams(listRequest(findings));
  assert.equal(request.get("from"), "2026-12-01");
  assert.equal(request.has("status"), false);
  assert.equal(request.get("page"), "2");
  const back = new URLSearchParams("view=qa&from=2026-10-01");
  writeFindingsQuery(back, findings);
  assert.deepEqual(Object.fromEntries(back), Object.fromEntries(dashboard));
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams())).has("status"), false);
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams("panel=mrs"))).get("status"), "FAILED");
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams("panel=mrs"))).get("sort"), "findingCount");
  assert.equal(new URLSearchParams(listRequest(new URLSearchParams("page=2"))).get("status"), "FAILED");
  const teamReport = new URLSearchParams(listRequest(new URLSearchParams("panel=teams&team=Web&page=2&status=BLOCKED&categorySort=mrCount&categoryDirection=asc&expanded=1&teamSort=leading&teamDirection=asc")));
  assert.deepEqual(Object.fromEntries(teamReport), { team: "Web", status: "BLOCKED", pageSize: "1" });
});

test("opens original HTTPS source links without adding credentials", () => {
  const source = "https://git.example/project/uploads/image.png";
  assert.equal(safeSource(source), source);
  assert.equal(safeSource("javascript:alert(1)"), null);
  assert.equal(safeSource("https://user@example.com/image"), null);
  assert.equal(safeSource(null), null);
});
