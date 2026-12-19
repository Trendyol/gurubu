const axios = require("axios");
const { randomUUID } = require("crypto");

const DEFAULT_GATEWAY_BASE_URL = "https://agent-gateway.mars.trendyol.com";
const DEFAULT_CHAT_SYNC_TIMEOUT_MS = 20 * 60 * 1000;

class AgentGatewayClient {
  baseUrl() {
    const raw =
      process.env.ESTIMATION_AGENT_GATEWAY_BASE_URL || DEFAULT_GATEWAY_BASE_URL;
    return String(raw).replace(/\/+$/, "");
  }

  apiKey() {
    return process.env.ESTIMATION_AGENT_GATEWAY_API_KEY || "";
  }

  workspaceId() {
    return String(process.env.ESTIMATION_WORKSPACE_ID || "").trim();
  }

  username() {
    const value = process.env.ESTIMATION_AGENT_GATEWAY_USERNAME;
    return value && String(value).trim() ? String(value).trim() : null;
  }

  chatSyncTimeoutMs() {
    const parsed = Number(process.env.ESTIMATION_AGENT_GATEWAY_TIMEOUT_MS);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_CHAT_SYNC_TIMEOUT_MS;
  }

  isConfigured() {
    return Boolean(
      this.apiKey() && this.workspaceId() && this.username()
    );
  }

  buildSessionId(projectKey) {
    const prefix = String(process.env.ESTIMATION_KICKOFF_SESSION_PREFIX || "gurubu-estimation-guide").trim();
    return `${prefix}-${projectKey}`;
  }

  async chatSync({ message, sessionId }) {
    if (!this.isConfigured()) {
      throw new Error("Estimation agent gateway is not configured");
    }

    const normalizedMessage = String(message || "").trim();
    if (!normalizedMessage) {
      throw new Error("Kickoff message is empty");
    }

    const resolvedSessionId = String(sessionId || "").trim() || randomUUID();
    const workspaceId = this.workspaceId();
    const url = `${this.baseUrl()}/api/chat-sync/${encodeURIComponent(workspaceId)}`;

    const headers = {
      "Content-Type": "application/json",
      "X-AI-Agent-Key": this.apiKey(),
    };

    const username = this.username();
    if (!username) {
      throw new Error("ESTIMATION_AGENT_GATEWAY_USERNAME is required for chat-sync");
    }

    headers.username = username;

    const body = {
      sessionId: resolvedSessionId,
      message: normalizedMessage,
      username,
    };

    const response = await axios.post(url, body, {
      headers,
      timeout: this.chatSyncTimeoutMs(),
      validateStatus: () => true,
    });

    if (response.status < 200 || response.status >= 300) {
      const snippet =
        typeof response.data === "string"
          ? response.data.slice(0, 500)
          : JSON.stringify(response.data || {}).slice(0, 500);
      throw new Error(
        `Agent gateway chat-sync failed (${response.status}): ${snippet}`
      );
    }

    return {
      sessionId: resolvedSessionId,
      taskId: response.data?.taskId,
      success: response.data?.success,
    };
  }
}

module.exports = new AgentGatewayClient();