export const currentThreshold = 40;
export const firstApprovalTargetMinutes = 30;
const firstApprovalTargetHours = firstApprovalTargetMinutes / 60;

export const storyPointBands = [
  { key: "0-5", label: "0.5" },
  { key: "1", label: "1" },
  { key: "2", label: "2" },
  { key: "3", label: "3" },
  { key: "5", label: "5" },
  { key: "8", label: "8" },
  { key: "13-plus", label: "13+" },
  { key: "other", label: "Other" },
  { key: "unknown", label: "Unknown story point" },
] as const;

export type StoryPointBandKey = typeof storyPointBands[number]["key"];

export const riskBands = [
  { key: "0-20", label: "0–20", max: 20 },
  { key: "21-39", label: "Over 20 to below 40", max: 40 },
  { key: "40-49", label: "40 to below 50", max: 50 },
  { key: "50-59", label: "50 to below 60", max: 60 },
  { key: "60-plus", label: "60+", max: Infinity },
  { key: "unknown", label: "Unknown score", max: null },
] as const;

export const reviewShortcuts = [
  { key: "below-false", title: "Below threshold, not approved", detail: "Score below 40 · Bot did not approve" },
  { key: "above-approved", title: "At or above threshold, bot approved", detail: "Score 40 or higher · Bot approved" },
  { key: "above-no-comments", title: "At or above threshold, no human comments", detail: "Score 40 or higher · Zero human comments" },
] as const;

export const approvalStages = [
  { key: "firstApproval", label: "Before first bot approval" },
  { key: "betweenApprovals", label: "Between bot approvals" },
  { key: "afterLastApproval", label: "After last bot approval" },
] as const;
export type ApprovalStage = typeof approvalStages[number]["key"];
export type ApprovalTiming = Record<ApprovalStage, number>;

export type QaRecord = {
  approved: boolean | null;
  firstReport: number | null;
  lastReport: number | null;
  firstApproval: number | null;
  lastApproval: number | null;
  passed: number | null;
  failed: number | null;
  mocked: number | null;
  blocked: number | null;
  reason: string | null;
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  turns: number | null;
};

export type Review = {
  link: string;
  title: string;
  collectedAt: number;
  date: string;
  project: string | null;
  score: number | null;
  storyPoint: number | null;
  comments: number | null;
  approved: boolean | null;
  mergeHours: number | null;
  firstApprovalHours: number | null;
  approvalTiming: ApprovalTiming | null;
  qa: QaRecord | null;
};

export type ReviewFilters = { from: string; to: string; project: string };
export type ReviewImport = { rows: Review[]; rejected: number; duplicates: number; from: string; to: string; projects: string[]; hasFirstApprovalColumn: boolean };

const firstApprovalColumn = "code_review_bot_first_approve_time_hours";
const lastApprovalColumn = "code_review_bot_last_approve_time_hours";
const requiredHeaders = ["mr_link", "collected_at", "risk_score", "human_comment_count", "code_review_bot_approved_text"];

function readCsv(source: string) {
  const records: string[][] = [];
  let row: string[] = [];
  let value = "";
  let mode: "field" | "quoted" | "closed" = "field";

  function finishValue() {
    row.push(value.trim());
    value = "";
    mode = "field";
  }

  function finishRow() {
    finishValue();
    if (row.some(Boolean)) records.push(row);
    row = [];
  }

  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (mode === "quoted") {
      if (char !== '"') value += char;
      else if (source[index + 1] === '"') {
        value += '"';
        index++;
      } else mode = "closed";
      continue;
    }
    if (char === ",") finishValue();
    else if (char === "\n" || char === "\r") {
      finishRow();
      if (char === "\r" && source[index + 1] === "\n") index++;
    } else if (char === '"' && mode === "field" && !value.trim()) {
      mode = "quoted";
      value = "";
    } else if (mode === "field" && char !== '"') value += char;
    else if (mode !== "closed" || char.trim()) throw new Error("A CSV field has invalid quotation marks.");
  }
  if (mode === "quoted") throw new Error("A quoted CSV field is missing its closing quote.");
  finishRow();
  return records;
}

function measure(value: string) {
  const number = Number(value);
  return value && Number.isFinite(number) && number >= 0 ? number : null;
}

function countCell(value: string) {
  const count = measure(value);
  return count !== null && Number.isInteger(count) ? count : null;
}

function approvalCell(value: string) {
  const normalized = value.toLowerCase();
  return normalized === "true" ? true : normalized === "false" ? false : null;
}

function qaRecord(get: (key: string) => string): QaRecord | null {
  const data: QaRecord = {
    approved: approvalCell(get("storefront_monorepo_qa_bot_approved_text")),
    firstReport: measure(get("qa_bot_first_report_time_hours")),
    lastReport: measure(get("qa_bot_last_report_time_hours")),
    firstApproval: measure(get("qa_bot_first_approve_time_hours")),
    lastApproval: measure(get("qa_bot_last_approve_time_hours")),
    passed: countCell(get("qa_bot_pass_count")),
    failed: countCell(get("qa_bot_fail_count")),
    mocked: countCell(get("qa_bot_mock_count")),
    blocked: countCell(get("qa_bot_block_count")),
    reason: get("qa_bot_non_pass_reason") || null,
    costUsd: measure(get("qa_executor_cost_usd")),
    inputTokens: countCell(get("qa_executor_input_tokens")),
    outputTokens: countCell(get("qa_executor_output_tokens")),
    turns: countCell(get("qa_executor_turns")),
  };
  return Object.values(data).some((value) => value !== null) ? data : null;
}

function mrLink(value: string) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    url.search = "";
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.href;
  } catch {
    return null;
  }
}

export function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

type RawReviewRow = Record<string, unknown>;

function checkFields(fields: Set<string>, source: string) {
  const missing = requiredHeaders.filter((name) => !fields.has(name));
  if (missing.length) throw new Error("Missing " + source + " fields: " + missing.join(", ") + ".");
}

export function parseReviewCsv(source: string): ReviewImport {
  const [headers = [], ...records] = readCsv(source.replace(/^\uFEFF/, ""));
  const names = headers.map((header) => header.toLowerCase());
  const fields = new Set(names);
  checkFields(fields, "CSV");
  if (fields.size !== headers.length) throw new Error("The CSV contains duplicate column names.");
  return normalizeReviewRows(records.map((row) => row.length === names.length
    ? Object.fromEntries(names.map((name, index) => [name, row[index]]))
    : null), fields);
}

function objectRecord(value: unknown): RawReviewRow | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RawReviewRow : null;
}

export function parseBotInsightsRows(payload: unknown): ReviewImport {
  const response = objectRecord(payload);
  if (!Array.isArray(response?.rows)) throw new Error("The server did not return a valid report.");
  if (response.rows.length === 0) {
    return { rows: [], rejected: 0, duplicates: 0, from: "", to: "", projects: [], hasFirstApprovalColumn: false };
  }
  const records = response.rows.map(objectRecord);
  const fields = new Set(records.flatMap((row) => row ? Object.keys(row) : []));
  checkFields(fields, "report");
  return normalizeReviewRows(records, fields);
}

function normalizeReviewRows(records: (RawReviewRow | null)[], fields: Set<string>): ReviewImport {
  const byLink = new Map<string, Review>();
  let rejected = 0;
  let duplicates = 0;
  for (const record of records) {
    const get = (key: string) => {
      const value = record?.[key];
      if (typeof value === "string") return value.trim();
      return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
    };
    const link = mrLink(get("mr_link"));
    const timestamp = get("collected_at");
    const normalized = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(timestamp)
      ? timestamp.replace(" ", "T") + "Z" : timestamp;
    const collectedAt = Date.parse(normalized);
    if (!link || !validDay(timestamp.slice(0, 10)) || !Number.isFinite(collectedAt)) {
      rejected++;
      continue;
    }
    const previous = byLink.get(link);
    if (previous) {
      duplicates++;
      if (previous.collectedAt > collectedAt) continue;
    }
    const approval = approvalCell(get("code_review_bot_approved_text"));
    const mergeHours = measure(get("merge_duration_hours"));
    const first = measure(get(firstApprovalColumn));
    const last = measure(get(lastApprovalColumn));
    const approvalTiming = approval === true && first !== null && last !== null && mergeHours !== null
      && first <= last && last <= mergeHours
      ? { firstApproval: first, betweenApprovals: last - first, afterLastApproval: mergeHours - last }
      : null;
    byLink.set(link, {
      link, title: get("mr_title") || "Untitled merge request", collectedAt,
      date: new Date(collectedAt).toISOString().slice(0, 10),
      project: get("jira_issue_key").toUpperCase().match(/\b([A-Z][A-Z0-9_]*)-\d+\b/)?.[1] ?? null,
      score: measure(get("risk_score")),
      storyPoint: measure(get("story_point")),
      comments: countCell(get("human_comment_count")),
      approved: approval,
      qa: qaRecord(get),
      mergeHours, approvalTiming, firstApprovalHours: first,
    });
  }
  const rows = [...byLink.values()];
  if (!rows.length) throw new Error("The report contains no merge requests with a valid link and collection date.");
  const dates = rows.map(({ date }) => date).sort();
  const projects = [...new Set(rows.flatMap(({ project }) => project ? [project] : []))].sort();
  return {
    rows, rejected, duplicates, from: dates[0], to: dates[dates.length - 1], projects,
    hasFirstApprovalColumn: fields.has(firstApprovalColumn),
  };
}

export function filterReviews(rows: Review[], { from, to, project }: ReviewFilters) {
  return rows.filter((row) => (!from || row.date >= from) && (!to || row.date <= to) &&
    (!project || (project === "unmapped" ? row.project === null : row.project === project)));
}

function bandFor(score: number | null) {
  if (score === null) return "unknown";
  if (score <= 20) return "0-20";
  return riskBands.find(({ max }) => max !== null && score < max)?.key ?? "unknown";
}

const fibonacciStoryPoints = [0.5, 1, 2, 3, 5, 8] as const;

export function storyPointBandFor(value: number | null): StoryPointBandKey {
  if (value === null) return "unknown";
  if (value >= 13) return "13-plus";
  const match = fibonacciStoryPoints.find((point) => Math.abs(value - point) < 1e-9);
  if (match === 0.5) return "0-5";
  if (match !== undefined) return String(match) as StoryPointBandKey;
  return "other";
}

export function storyPointBandForCohort(cohort: string) {
  return storyPointBands.find(({ key }) => cohort === "story-" + key);
}

export function mergeMonthForCohort(cohort: string) {
  return /^merge-([0-9]{4}-(?:0[1-9]|1[0-2]))$/.exec(cohort)?.[1] ?? null;
}

export function approvalStageForCohort(cohort: string) {
  return approvalStages.find(({ key }) => cohort === "approval-timing-" + key)?.key ?? null;
}

export function reviewsForCohort(rows: Review[], cohort: string) {
  const approvalStage = approvalStageForCohort(cohort);
  if (approvalStage) return rows.filter(({ approvalTiming }) =>
    approvalTiming !== null && (approvalStage !== "betweenApprovals" || approvalTiming.betweenApprovals > 0));
  const month = mergeMonthForCohort(cohort);
  if (month) return rows.filter((row) => row.date.slice(0, 7) === month && row.approved === true && row.mergeHours !== null);
  switch (cohort) {
    case "all-mrs": return rows;
    case "below-false": return rows.filter(({ score, approved }) => score !== null && score < currentThreshold && approved === false);
    case "above-approved": return rows.filter(({ score, approved }) => score !== null && score >= currentThreshold && approved === true);
    case "above-no-comments": return rows.filter(({ score, comments }) => score !== null && score >= currentThreshold && comments === 0);
    case "slow-first-approval": return rows.filter(({ approved, firstApprovalHours }) =>
      approved === true && firstApprovalHours !== null && firstApprovalHours > firstApprovalTargetHours);
    case "longest-merge": return rows.filter(({ approved, mergeHours }) => approved === true && mergeHours !== null);
    default: {
      const storyBand = storyPointBandForCohort(cohort);
      if (storyBand) return rows.filter(({ storyPoint }) => storyPointBandFor(storyPoint) === storyBand.key);
      return rows.filter(({ score }) => cohort === "risk-" + bandFor(score));
    }
  }
}

function stats(values: (number | null)[]) {
  const sorted = values.filter((value): value is number => value !== null).sort((a, b) => a - b);
  const count = sorted.length;
  const middle = Math.floor(count / 2);
  const median = !count ? null : count % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { count, median };
}

export function countComments(rows: Review[]) {
  let zero = 0;
  let unknown = 0;
  for (const { comments } of rows) {
    if (comments === 0) zero++;
    else if (comments === null) unknown++;
  }
  return { zero, unknown, known: rows.length - unknown, positive: rows.length - unknown - zero };
}

function average(values: (number | null)[]) {
  const recorded = values.filter((value): value is number => value !== null);
  return recorded.length ? recorded.reduce((sum, value) => sum + value, 0) / recorded.length : null;
}

export function durationStats(values: (number | null)[]) {
  return { ...stats(values), average: average(values) };
}

const utcDay = 86_400_000;

export function collectionWeek(date: string) {
  const start = new Date(date);
  return start.getTime() - ((start.getUTCDay() + 6) % 7) * utcDay;
}

export type ReviewWeekStats = {
  total: number;
  approved: number;
  notApproved: number;
  decisions: number;
  first: number;
  within30: number;
  merge: ReturnType<typeof durationStats>;
  mergeNotApproved: ReturnType<typeof durationStats>;
  /** Merge time for any MR with `merge_duration_hours`, regardless of bot approval. */
  mergeTimed: ReturnType<typeof durationStats>;
};

/** MR count divided by median merge duration (MRs per median merge hour). */
export function mrsPerMedianMergeHour(stats: Pick<ReviewWeekStats, "total" | "mergeTimed">) {
  if (stats.total <= 0) return null;
  const median = stats.mergeTimed.median;
  if (median === null || median <= 0) return null;
  return stats.total / median;
}

/** MR count divided by average merge duration (MRs per average merge hour). */
export function mrsPerAverageMergeHour(stats: Pick<ReviewWeekStats, "total" | "mergeTimed">) {
  if (stats.total <= 0) return null;
  const average = stats.mergeTimed.average;
  if (average === null || average <= 0) return null;
  return stats.total / average;
}

function mergeDurationStats(bucket: Review[], approved: boolean) {
  return durationStats(
    bucket.filter((row) => row.approved === approved).map(({ mergeHours }) => mergeHours),
  );
}

function reviewWeekStats(bucket: Review[]): ReviewWeekStats {
  const approved = bucket.filter(({ approved }) => approved === true);
  const notApproved = bucket.filter(({ approved }) => approved === false);
  const first = approved.flatMap(({ firstApprovalHours }) => firstApprovalHours === null ? [] : [firstApprovalHours]);
  return {
    total: bucket.length,
    approved: approved.length,
    notApproved: notApproved.length,
    decisions: bucket.filter(({ approved }) => approved !== null).length,
    first: first.length,
    within30: first.filter((hours) => hours <= firstApprovalTargetHours).length,
    merge: mergeDurationStats(bucket, true),
    mergeNotApproved: mergeDurationStats(bucket, false),
    mergeTimed: durationStats(bucket.map(({ mergeHours }) => mergeHours)),
  };
}

export function weeklyReviewPerformance(rows: Review[]) {
  const weeks = new Map<number, Review[]>();
  for (const row of rows) {
    const week = collectionWeek(row.date);
    const bucket = weeks.get(week) ?? [];
    bucket.push(row);
    weeks.set(week, bucket);
  }
  return [...weeks.entries()].sort(([a], [b]) => a - b).map(([week, bucket]) => ({
    week,
    ...reviewWeekStats(bucket),
  }));
}

export type StoryPointWeekTrend = {
  week: number;
  bands: Record<StoryPointBandKey, ReviewWeekStats>;
};

/** Story-point weekly merge stats for MRs with QA data in the export. */
export function weeklyQaPerformanceByStoryPoint(rows: Review[]) {
  return weeklyReviewPerformanceByStoryPoint(rows.filter((row) => row.qa !== null));
}

export function weeklyReviewPerformanceByStoryPoint(rows: Review[]): StoryPointWeekTrend[] {
  const weeks = new Map<number, Review[]>();
  for (const row of rows) {
    const week = collectionWeek(row.date);
    const bucket = weeks.get(week) ?? [];
    bucket.push(row);
    weeks.set(week, bucket);
  }
  return [...weeks.entries()].sort(([a], [b]) => a - b).map(([week, bucket]) => ({
    week,
    bands: Object.fromEntries(storyPointBands.map(({ key }) => [
      key,
      reviewWeekStats(bucket.filter((row) => storyPointBandFor(row.storyPoint) === key)),
    ])) as Record<StoryPointBandKey, ReviewWeekStats>,
  }));
}

export function bothApprovedRiskBandForCohort(cohort: string) {
  return riskBands.find(({ key }) => cohort === "both-risk-" + key);
}

export function bothApprovedRowsForCohort(rows: Review[], cohort: string) {
  const band = bothApprovedRiskBandForCohort(cohort);
  return band ? rows.filter((row) =>
    row.approved === true && row.qa?.approved === true && bandFor(row.score) === band.key) : [];
}

export function bothApprovedMergeByRisk(rows: Review[]) {
  return riskBands.map(({ key, label }) => {
    const cohort = "both-risk-" + key;
    const matches = bothApprovedRowsForCohort(rows, cohort);
    return {
      cohort, label, total: matches.length,
      duration: durationStats(matches.map(({ mergeHours }) => mergeHours)),
    };
  });
}

export function summarizeBotOverlap(rows: Review[]) {
  const result = {
    paired: 0, bothApproved: 0, reviewApproved: 0, qaApproved: 0, neitherApproved: 0,
    reviewDecisionOnly: 0, qaDecisionOnly: 0, noDecision: 0,
  };
  for (const row of rows) {
    const review = row.approved;
    const qa = row.qa?.approved ?? null;
    if (review === null && qa === null) result.noDecision++;
    else if (review === null) result.qaDecisionOnly++;
    else if (qa === null) result.reviewDecisionOnly++;
    else {
      result.paired++;
      if (review && qa) result.bothApproved++;
      else if (review) result.reviewApproved++;
      else if (qa) result.qaApproved++;
      else result.neitherApproved++;
    }
  }
  return result;
}

const overlapCohortTitles: Record<string, string> = {
  "overlap-all": "All merge requests",
  "overlap-both-approved": "Approved by both bots",
  "overlap-paired": "Both decisions recorded",
  "overlap-review-approved": "Code Review Bot approved only",
  "overlap-qa-approved": "QA Bot approved only",
  "overlap-neither": "Neither bot approved",
  "overlap-one-decision": "One decision recorded",
  "overlap-no-decision": "No decision recorded",
};

export function overlapCohortTitle(cohort: string) {
  return overlapCohortTitles[cohort] ?? null;
}

export function isOverlapCohort(cohort: string) {
  return cohort in overlapCohortTitles;
}

export function isOverviewCohort(cohort: string) {
  return !!bothApprovedRiskBandForCohort(cohort) || isOverlapCohort(cohort);
}

export function overlapRowsForCohort(rows: Review[], cohort: string) {
  switch (cohort) {
    case "overlap-all": return rows;
    case "overlap-paired":
      return rows.filter((row) => row.approved !== null && (row.qa?.approved ?? null) !== null);
    case "overlap-both-approved":
      return rows.filter((row) => row.approved === true && row.qa?.approved === true);
    case "overlap-review-approved":
      return rows.filter((row) => row.approved === true && row.qa?.approved === false);
    case "overlap-qa-approved":
      return rows.filter((row) => row.approved === false && row.qa?.approved === true);
    case "overlap-neither":
      return rows.filter((row) => row.approved === false && row.qa?.approved === false);
    case "overlap-one-decision":
      return rows.filter((row) => {
        const review = row.approved;
        const qa = row.qa?.approved ?? null;
        return review !== null && qa === null || review === null && qa !== null;
      });
    case "overlap-no-decision":
      return rows.filter((row) => row.approved === null && (row.qa?.approved ?? null) === null);
    default: return [];
  }
}

export function summarizeReviews(rows: Review[]) {
  const approved = rows.filter((row) => row.approved === true);
  const comments = countComments(approved);
  const mergeDurations = approved.map(({ mergeHours }) => mergeHours);
  const firstApprovalDurations = approved.flatMap(({ firstApprovalHours }) =>
    firstApprovalHours === null ? [] : [firstApprovalHours]);
  return {
    approved: approved.length,
    unknown: rows.filter((row) => row.approved === null).length,
    approvedNoComments: comments.zero,
    approvedKnownComments: comments.known,
    approvedUnknownComments: comments.unknown,
    approvedRisk: stats(approved.map(({ score }) => score)),
    approvedMerge: durationStats(mergeDurations),
    firstApproval: {
      ...durationStats(firstApprovalDurations),
      within30Minutes: firstApprovalDurations.filter((hours) => hours <= firstApprovalTargetHours).length,
    },
  };
}
