const { getBotInsightsJunoConnection } = require("./botInsightsJuno");

const freshness = 15 * 60 * 1000;

class FindingsError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function execute(request) {
  const workflowId = process.env.QA_FINDINGS_JUNO_WORKFLOW_ID?.trim();
  if (!workflowId) throw new FindingsError(503, "The QA findings workflow is not configured.");
  const connection = getBotInsightsJunoConnection(process.env.QA_FINDINGS_JUNO_TOKEN);
  if (connection.error) throw new FindingsError(503, connection.error);
  const result = await fetch(connection.url, {
    method: "POST",
    headers: connection.headers,
    // Juno resolves the live version when version is omitted. A literal "latest" is a version name.
    body: JSON.stringify({ id: workflowId, data: { request } }),
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!result.ok) throw new FindingsError(503, "The QA findings source is unavailable.");
  const execution = await result.json();
  const data = execution.output?.response;
  const status = execution.execution_status ?? execution.status;
  if (status === "completed" && data?.ok === false && data.error?.code === "NOT_FOUND") {
    throw new FindingsError(404, "This merge request is no longer in the QA findings index.");
  }
  if (status !== "completed" || data?.ok !== true || data.schemaVersion !== 1 || data.op !== request.op) {
    throw new FindingsError(503, "Juno could not return current QA findings. Try again.");
  }
  return data;
}

function isoDate(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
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
        const { pendingMrs, skippedMrs, coveredThrough, publishedAt, stale } = index.source ?? {};
        const source = {
          pendingMrs: Number.isSafeInteger(pendingMrs) && pendingMrs >= 0 ? pendingMrs : null,
          skippedMrs: Number.isSafeInteger(skippedMrs) && skippedMrs >= 0 ? skippedMrs : null,
          coveredThrough: isoDate(coveredThrough),
          publishedAt: isoDate(publishedAt),
        };
        cached = { mrs: index.mrs, options: index.options, findingsByMr, fetchedAt: Date.now(), source,
          stale: stale !== false || source.pendingMrs !== 0 || source.skippedMrs !== 0 };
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
