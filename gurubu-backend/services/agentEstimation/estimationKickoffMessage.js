function buildEstimationKickoffMessage(projectKey) {
  return String(projectKey || "").trim().toUpperCase();
}

module.exports = {
  buildEstimationKickoffMessage,
};