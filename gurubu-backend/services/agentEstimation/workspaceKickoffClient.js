const TtlCache = require("./ttlCache");
const agentGatewayClient = require("./agentGatewayClient");
const { buildEstimationKickoffMessage } = require("./estimationKickoffMessage");

const DEFAULT_TTL_MS = 45 * 60 * 1000;

class WorkspaceKickoffClient {
  constructor() {
    this.started = new TtlCache();
  }

  ttlMs() {
    const parsed = Number(process.env.ESTIMATION_WORKSPACE_KICKOFF_TTL_MS);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TTL_MS;
  }

  async once(projectKey) {
    const key = String(projectKey || "")
      .trim()
      .toUpperCase();

    if (!key) {
      return { started: false, reason: "invalid_project_key" };
    }

    if (this.started.has(key)) {
      return { started: false, reason: "already_started" };
    }

    if (!agentGatewayClient.isConfigured()) {
      return { started: false, reason: "not_configured" };
    }

    this.started.set(key, true, this.ttlMs());
    this.dispatch(key);

    return { started: true, reason: "dispatched" };
  }

  dispatch(projectKey) {
    const message = buildEstimationKickoffMessage(projectKey);
    const sessionId = agentGatewayClient.buildSessionId(projectKey);

    agentGatewayClient
      .chatSync({ message, sessionId })
      .then((result) => {
        console.log(
          "[agent-estimation] workspace kickoff finished",
          projectKey,
          result.sessionId,
          result.taskId || ""
        );
      })
      .catch((error) => {
        this.started.delete(projectKey);
        console.error(
          "[agent-estimation] workspace kickoff failed",
          projectKey,
          error.message
        );
      });
  }
}

module.exports = new WorkspaceKickoffClient();