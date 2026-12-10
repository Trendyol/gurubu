const { readFile } = require("node:fs/promises");

const freshness = 15 * 60 * 1000;

class FindingsError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function execute(request) {
  const workflowId = process.env.QA_FINDINGS_JUNO_WORKFLOW_ID?.trim();
  const source = process.env.QA_FINDINGS_JUNO_ENDPOINT?.trim();
  if (!workflowId || !source || !URL.canParse(source)) {
    throw new FindingsError(503, "The QA findings source is not configured.");
  }
  const endpoint = new URL(source);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new FindingsError(503, "The QA findings source requires a valid HTTPS endpoint.");
  }
  let token = process.env.JUNO_API_TOKEN?.trim();
  if (!token && process.env.JUNO_API_TOKEN_FILE) {
    token = (await readFile(process.env.JUNO_API_TOKEN_FILE, "utf8")).trim();
  }
  if (!token) throw new FindingsError(503, "The QA findings source is not configured.");
  const result = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token, Accept: "application/json",
      "Content-Type": "application/json", "X-Voyager-Agent": "gurubu-backend",
    },
    body: JSON.stringify({ id: workflowId, version: "v2", data: { request } }),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!result.ok) throw new FindingsError(503, "The QA findings source is unavailable.");
  const execution = await result.json();
  const data = execution.output?.response;
  if (execution.status === "completed" && data?.ok === false && data.error?.code === "NOT_FOUND") {
    throw new FindingsError(404, "This merge request is no longer in the QA findings index.");
  }
  if (execution.status !== "completed" || data?.ok !== true || data.schemaVersion !== 1 || data.op !== request.op) {
    throw new FindingsError(503, "Juno could not return current QA findings. Try again.");
  }
  return data;
}

function createSnapshotCache(load) {
  let cached;
  let pending;
  let retryAfter = 0;
  function refresh() {
    if (!pending) {
      pending = load().then((index) => {
        if (!Array.isArray(index.mrs) || !Array.isArray(index.findings) ||
          !["teams", "statuses", "categories"].every((key) => Array.isArray(index.options?.[key]))) {
          throw new FindingsError(503, "The QA findings index is incomplete.");
        }
        const findingsByMr = new Map();
        for (const finding of index.findings) {
          if (!findingsByMr.has(finding.mrKey)) findingsByMr.set(finding.mrKey, []);
          findingsByMr.get(finding.mrKey).push(finding);
        }
        cached = { mrs: index.mrs, options: index.options, findingsByMr, fetchedAt: Date.now() };
        return cached;
      }).catch((error) => {
        retryAfter = Date.now() + 30_000;
        throw error;
      }).finally(() => { pending = undefined; });
    }
    return pending;
  }
  return async () => {
    if (!cached) return refresh();
    const stale = Date.now() - cached.fetchedAt >= freshness;
    if (stale && Date.now() >= retryAfter) void refresh().catch(() => {});
    return cached;
  };
}

const snapshot = createSnapshotCache(() => execute({ op: "snapshot" }));
module.exports = { execute, snapshot, createSnapshotCache, freshness, FindingsError };
