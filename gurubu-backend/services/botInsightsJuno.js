function getBotInsightsJunoConnection(tokenOverride) {
  const baseUrl = process.env.TYAI_BASE_URL?.trim();
  const token = tokenOverride?.trim() || process.env.BOT_INSIGHTS_JUNO_TOKEN?.trim();
  const agent = process.env.BOT_INSIGHTS_JUNO_AGENT?.trim();
  if (!baseUrl || !token || !agent || !URL.canParse(baseUrl)) {
    return { error: "The Juno data source is not configured." };
  }
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    return { error: "The Juno base URL must be a valid HTTPS URL." };
  }
  url.pathname = url.pathname.replace(/\/+$/, "") + "/execution/result";
  return { url, headers: {
    "Content-Type": "application/json",
    "X-TYAI-Agent": agent,
    Authorization: "Bearer " + token,
  } };
}

module.exports = { getBotInsightsJunoConnection };
