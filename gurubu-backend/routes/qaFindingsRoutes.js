const express = require("express");
const { execute, snapshot, freshness, FindingsError } = require("../services/qaFindings");
const { listFindings, readQuery } = require("../services/qaFindingsList");
const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    const query = readQuery(req.query);
    const index = await snapshot();
    res.json({ ...listFindings(index, query), fetchedAt: new Date(index.fetchedAt).toISOString(),
      source: index.source, stale: index.stale || Date.now() - index.fetchedAt >= freshness });
  } catch (error) { next(error); }
});

router.get("/:mrKey", async (req, res, next) => {
  try {
    const { mrKey } = req.params;
    if (mrKey.length > 300 || !/^\d+!\d+$/.test(mrKey)) throw new FindingsError(400, "Invalid merge request key.");
    const detail = await execute({ op: "detail", mrKey });
    if (detail.mr?.mrKey !== mrKey || !detail.task || !Array.isArray(detail.findings)) {
      throw new FindingsError(503, "The QA findings detail is incomplete.");
    }
    res.json(detail);
  } catch (error) { next(error); }
});

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof FindingsError) return res.status(error.status).json({ error: error.message });
  res.status(503).json({ error: "The QA findings source is unavailable. Try again." });
});
module.exports = router;
