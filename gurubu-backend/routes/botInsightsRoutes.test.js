const express = require("express");
const request = require("supertest");
const botInsightsRoutes = require("./botInsightsRoutes");

const app = express();
app.use("/bot-insights", botInsightsRoutes);

beforeEach(() => {
  jest.replaceProperty(process, "env", {
    ...process.env,
    NODE_ENV: "production",
    CLIENT_URL: "https://gurubu.example.test",
    TYAI_BASE_URL: "https://juno.example.test/api/v1/",
    TYAI_BEARER_TOKEN: "story-point-test-token",
    BOT_INSIGHTS_PRIVATE_INGRESS: "1",
    BOT_INSIGHTS_JUNO_WORKFLOW_ID: "report-test-workflow",
    BOT_INSIGHTS_JUNO_AGENT: "Test Agent",
    BOT_INSIGHTS_JUNO_TOKEN: "bot-insights-test-token",
  });
  jest.spyOn(global, "fetch");
});

afterEach(() => jest.restoreAllMocks());

test("uses the dedicated token and only returns fields consumed by the dashboard", async () => {
  global.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      execution_status: "completed",
      output: { response: { total: 1, rows: [{ data: {
        mr_link: "https://git.example.test/123", human_comment_count: 0,
        qa_bot_fail_count: 1, unrelated_value: "internal metadata",
      } }] } },
    }),
  });
  const result = await request(app).get("/bot-insights").set("Origin", process.env.CLIENT_URL);
  expect(result.status).toBe(200);
  expect(result.headers["cache-control"]).toBe("private, no-store");
  expect(result.body).toEqual({ rows: [{
    mr_link: "https://git.example.test/123", human_comment_count: 0, qa_bot_fail_count: 1,
  }] });
  const [[url, options]] = global.fetch.mock.calls;
  expect(url.href).toBe("https://juno.example.test/api/v1/execution/result");
  expect(options.headers.Authorization).toBe("Bearer bot-insights-test-token");
  expect(options.headers["X-TYAI-Agent"]).toBe("Test Agent");
  expect(JSON.parse(options.body)).toEqual({ id: "report-test-workflow", data: {} });
});

test("fails closed without authenticated ingress and disallows unconfigured browser origins", async () => {
  process.env.BOT_INSIGHTS_PRIVATE_INGRESS = "0";
  await request(app).get("/bot-insights").expect(403);
  process.env.BOT_INSIGHTS_PRIVATE_INGRESS = "1";
  await request(app).get("/bot-insights").set("Origin", "https://other.example.test").expect(403);
  expect(global.fetch).not.toHaveBeenCalled();
});

test("does not fall back to the story point token", async () => {
  delete process.env.BOT_INSIGHTS_JUNO_TOKEN;
  await request(app).get("/bot-insights").expect(503);
  expect(global.fetch).not.toHaveBeenCalled();
});

test("rejects partial workflow results", async () => {
  global.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ execution_status: "completed", output: { response: { rows: [], total: 1 } } }),
  });
  await request(app).get("/bot-insights").expect(502);
});
