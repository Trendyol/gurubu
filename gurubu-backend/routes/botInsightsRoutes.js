const express = require("express");

const router = express.Router();
const reportFields = [
  "mr_link", "mr_title", "collected_at", "jira_issue_key", "risk_score",
  "human_comment_count", "code_review_bot_approved_text", "merge_duration_hours",
  "code_review_bot_first_approve_time_hours", "code_review_bot_last_approve_time_hours",
  "storefront_monorepo_qa_bot_approved_text", "qa_bot_first_report_time_hours",
  "qa_bot_last_report_time_hours", "qa_bot_first_approve_time_hours", "qa_bot_last_approve_time_hours",
  "qa_bot_pass_count", "qa_bot_fail_count", "qa_bot_mock_count", "qa_bot_block_count", "qa_bot_non_pass_reason",
  "qa_executor_cost_usd", "qa_executor_input_tokens", "qa_executor_output_tokens", "qa_executor_turns",
];

function executorFields(row) {
  const metrics = row?.qa_agent_executer_metrics;
  if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) return {};
  const flattened = {};
  if (typeof metrics.cost_usd === "number" && Number.isFinite(metrics.cost_usd)) {
    flattened.qa_executor_cost_usd = metrics.cost_usd;
  }
  if (typeof metrics.input_tokens === "number" && Number.isFinite(metrics.input_tokens)) {
    flattened.qa_executor_input_tokens = metrics.input_tokens;
  }
  if (typeof metrics.output_tokens === "number" && Number.isFinite(metrics.output_tokens)) {
    flattened.qa_executor_output_tokens = metrics.output_tokens;
  }
  if (typeof metrics.turns === "number" && Number.isFinite(metrics.turns)) {
    flattened.qa_executor_turns = metrics.turns;
  }
  return flattened;
}

function hasLocalAccess(req) {
  const address = req.socket.remoteAddress;
  return process.env.NODE_ENV === "development"
    && (address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1")
    && (req.hostname === "localhost" || req.hostname === "127.0.0.1" || req.hostname === "[::1]");
}

function selectRow(wrapper) {
  const row = wrapper?.data;
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const selected = Object.fromEntries(reportFields.flatMap((key) => {
    const value = row[key];
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? [[key, value]]
      : [];
  }));
  return { ...selected, ...executorFields(row) };
}

router.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (!hasLocalAccess(req) && process.env.BOT_INSIGHTS_PRIVATE_INGRESS !== "1") {
    return res.status(403).json({ error: "Bot Insights requires authenticated access." });
  }
  const origin = req.get("origin");
  if (origin && origin !== process.env.CLIENT_URL) {
    return res.status(403).json({ error: "Cross-origin access is unavailable." });
  }

  next();
});

router.use("/qa-findings", require("./qaFindingsRoutes"));

router.get("/", async (req, res) => {
  const baseUrl = process.env.TYAI_BASE_URL?.trim();
  const token = process.env.BOT_INSIGHTS_JUNO_TOKEN?.trim();
  const workflowId = process.env.BOT_INSIGHTS_JUNO_WORKFLOW_ID?.trim();
  const agent = process.env.BOT_INSIGHTS_JUNO_AGENT?.trim();
  if (!baseUrl || !token || !workflowId || !agent || !URL.canParse(baseUrl)) {
    return res.status(503).json({ error: "The Juno data source is not configured." });
  }
  const junoUrl = new URL(baseUrl);
  if (junoUrl.protocol !== "https:" || junoUrl.username || junoUrl.password || junoUrl.search || junoUrl.hash) {
    return res.status(503).json({ error: "The Juno base URL must be a valid HTTPS URL." });
  }
  junoUrl.pathname = junoUrl.pathname.replace(/\/+$/, "") + "/execution/result";

  const timeout = AbortSignal.timeout(45_000);
  try {
    const response = await fetch(junoUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-TYAI-Agent": agent,
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({ id: workflowId, data: {} }),
      redirect: "error",
      signal: timeout,
    });
    if (!response.ok) return res.status(502).json({ error: "Juno could not provide the report." });
    const payload = await response.json();
    const report = payload?.output?.response;
    if (payload?.execution_status !== "completed" || !Array.isArray(report?.rows) || report.total !== report.rows.length) {
      return res.status(502).json({ error: "Juno did not return a complete report." });
    }
    return res.json({ rows: report.rows.map(selectRow) });
  } catch {
    return timeout.aborted
      ? res.status(504).json({ error: "Juno took too long to return the report. Try refreshing." })
      : res.status(502).json({ error: "Juno data could not be loaded. Try refreshing." });
  }
});

module.exports = router;
