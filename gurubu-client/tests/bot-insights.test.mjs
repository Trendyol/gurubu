import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  bothApprovedMergeByRisk, bothApprovedRowsForCohort, filterReviews, overlapRowsForCohort, parseReviewCsv, parseBotInsightsRows,
  mrsPerAverageMergeHour, mrsPerMedianMergeHour, reviewsForCohort, storyPointBandFor, summarizeBotOverlap, summarizeReviews,
  weeklyReviewPerformance,
  weeklyQaPerformanceByStoryPoint, weeklyReviewPerformanceByStoryPoint,
} from "../src/app/bot-insights/review-data.ts";
import {
  hasQaData, hasRecordedQaReport, qaPerformanceByStoryPoint, qaRowsForCohort, qaStoryBandForCohort,
  reviewsWithQaData, reviewsWithRecordedQaReport,
} from "../src/app/bot-insights/qa-performance-data.ts";
const header = "mr_link,mr_title,collected_at,jira_issue_key,story_point,risk_score,human_comment_count,code_review_bot_approved_text,second_approve_time_hours,merge_duration_hours";
const fixture = [
  header,
  'https://git.example/1,"First, ""quoted""",2026-09-10T07:00:00Z,AAA-1,3,39,0,false,,6.5',
  "https://git.example/2,Boundary,2026-09-11T23:59:59Z,AAA-2,2,40,0,true,2,1",
  "https://git.example/3,Candidate,2026-09-11T23:59:59Z,BBB-1,5,44,,false,,",
  "https://git.example/4,Outside,2026-09-12T00:00:00Z,,,45,0,,,",
  "https://git.example/5,Unknown,2026-09-12T00:00:00Z,,,,,,,",
  "https://git.example/1,Old,2026-09-09T07:00:00Z,BBB-2,1,10,5,true,,2",
  "javascript:alert,Invalid,2026-09-10T07:00:00Z,AAA-1,3,39,0,true,,1",
].join("\r\n");

test("parses quoted fields, retains the latest MR, and preserves unknown results", () => {
  const data = parseReviewCsv(fixture);
  assert.equal(data.rows.length, 5);
  assert.equal(data.rejected, 1);
  assert.equal(data.duplicates, 1);
  assert.equal(data.rows[0].title, 'First, "quoted"');
  assert.equal(data.rows[0].approved, false);
  assert.equal(data.rows[3].approved, null);
  assert.equal(data.rows[2].comments, null);
  assert.throws(() => parseReviewCsv("invalid"));
  assert.throws(() => parseReviewCsv(header + '\n"unterminated'));
});

test("uses inclusive UTC dates and the same strict rule for shortcuts and MR lists", () => {
  const { rows } = parseReviewCsv(fixture);
  const filtered = filterReviews(rows, { from: "2026-09-10", to: "2026-09-11", project: "AAA" });
  assert.deepEqual(filtered.map(({ score }) => score), [39, 40]);
  assert.equal(reviewsForCohort(filtered, "below-false").length, 1);
  assert.equal(reviewsForCohort(filtered, "above-approved").length, 1);
  assert.equal(reviewsForCohort(filtered, "above-no-comments").length, 1);
  assert.equal(summarizeReviews(filtered).approvedRisk.median, 40);
  assert.equal(reviewsForCohort(filtered, "below-false")[0].mergeHours, 6.5);
});

test("decomposes merge time only for ordered bot-approved records with complete timings", () => {
  const timingHeaders = "code_review_bot_first_approve_time_hours,code_review_bot_last_approve_time_hours";
  const csv = [
    header + "," + timingHeaders,
    "https://git.example/1,Repeated,2026-10-01T07:00:00Z,AAA-1,,20,0,true,,8,1,3",
    "https://git.example/2,Once,2026-10-02T07:00:00Z,AAA-2,,20,0,true,,4,2,2",
    "https://git.example/3,Reversed,2026-10-03T07:00:00Z,AAA-3,,20,0,true,,8,4,3",
    "https://git.example/4,After merge,2026-10-04T07:00:00Z,AAA-4,,20,0,true,,8,4,9",
    "https://git.example/5,Recorded false,2026-10-05T07:00:00Z,AAA-5,,20,0,false,,8,1,3",
    "https://git.example/6,Missing last,2026-10-06T07:00:00Z,AAA-6,,20,0,true,,8,1,",
  ].join("\n");
  const data = parseReviewCsv(csv);
  assert.equal(data.hasFirstApprovalColumn, true);
  assert.deepEqual(summarizeReviews(data.rows).firstApproval, { count: 5, median: 2, average: 2.4, within30Minutes: 0 });
  assert.deepEqual(data.rows.map(({ approvalTiming }) => approvalTiming), [
    { firstApproval: 1, betweenApprovals: 2, afterLastApproval: 5 },
    { firstApproval: 2, betweenApprovals: 0, afterLastApproval: 2 },
    null, null, null, null,
  ]);
  assert.deepEqual(weeklyReviewPerformance(data.rows), [
    { week: Date.parse("2026-09-28"), total: 4, approved: 4, notApproved: 0, decisions: 4, first: 4, within30: 0,
      merge: { count: 4, median: 8, average: 7 },
      mergeNotApproved: { count: 0, median: null, average: null },
      mergeTimed: { count: 4, median: 8, average: 7 } },
    { week: Date.parse("2026-10-05"), total: 2, approved: 1, notApproved: 1, decisions: 2, first: 1, within30: 0,
      merge: { count: 1, median: 8, average: 8 },
      mergeNotApproved: { count: 1, median: 8, average: 8 },
      mergeTimed: { count: 2, median: 8, average: 8 } },
  ]);
  assert.equal(reviewsForCohort(data.rows, "approval-timing-betweenApprovals").length, 1);
  assert.equal(reviewsForCohort(data.rows, "approval-timing-afterLastApproval").length, 2);
});

test("reconciles the supplied export", { skip: !process.env.BOT_INSIGHTS_ACCEPTANCE_CSV }, () => {
  const { rows } = parseReviewCsv(readFileSync(process.env.BOT_INSIGHTS_ACCEPTANCE_CSV, "utf8"));
  const stats = summarizeReviews(rows);
  assert.equal(rows.length, 1747);
  assert.equal(stats.approved, 387);
  assert.equal(reviewsForCohort(rows, "longest-merge").length, stats.approvedMerge.count);
  assert.equal(reviewsForCohort(rows, "slow-first-approval").length,
    stats.firstApproval.count - stats.firstApproval.within30Minutes);
  assert.equal(stats.approvedMerge.count, 387);
  assert.equal(stats.approvedMerge.median, 5.01);
  assert.equal(Number(stats.approvedMerge.average.toFixed(2)), 15.99);
  const weeks = weeklyReviewPerformance(rows);
  const latest = weeks.at(-1);
  assert.equal(latest.week, Date.parse("2026-11-23"));
  assert.equal(latest.merge.count, 120);
  assert.equal(Number(latest.merge.average.toFixed(2)), 17.86);
  assert.equal(reviewsForCohort(rows, "merge-2026-11").length, 307);
  assert.equal(stats.approvedNoComments, 298);
  assert.equal(stats.approvedRisk.median, 40);
  assert.equal(stats.approvedRisk.count, 383);
  assert.equal(reviewsForCohort(rows, "below-false").length, 39);
  assert.equal(reviewsForCohort(rows, "above-approved").length, 192);
  assert.equal(reviewsForCohort(rows, "above-no-comments").length, 469);
});

test("preserves missing QA fields separately from explicit zero counts", () => {
  assert.ok(parseReviewCsv(fixture).rows.every(({ qa }) => qa === null));
  const qaHeaders = [
    "storefront_monorepo_qa_bot_approved_text", "qa_bot_first_report_time_hours",
    "qa_bot_last_report_time_hours", "qa_bot_pass_count", "qa_bot_mock_count",
    "qa_bot_block_count", "qa_bot_non_pass_reason",
  ];
  const csv = [
    header + "," + qaHeaders.join(","),
    'https://git.example/50,QA,2026-11-30T09:00:00Z,AAA-1,,39,0,false,,6,false,0.4,0.45,0,,2,"Environment, unavailable"',
  ].join("\n");
  assert.deepEqual(parseReviewCsv(csv).rows[0].qa, {
    approved: false, firstReport: 0.4, lastReport: 0.45, firstApproval: null, lastApproval: null,
    passed: 0, failed: null, mocked: null, blocked: 2, reason: "Environment, unavailable",
    costUsd: null, inputTokens: null, outputTokens: null, turns: null,
  });
});

test("maps flattened QA executor metrics onto the QA record", () => {
  const row = {
    mr_link: "https://git.example/77", mr_title: "Cost MR", collected_at: "2026-11-30T09:00:00Z",
    jira_issue_key: "AAA-77", risk_score: 40, human_comment_count: 0, code_review_bot_approved_text: false,
    qa_executor_cost_usd: 1.25, qa_executor_input_tokens: 1000, qa_executor_output_tokens: 200, qa_executor_turns: 12,
  };
  const { rows } = parseBotInsightsRows({ rows: [row] });
  assert.equal(rows[0].qa.costUsd, 1.25);
  assert.equal(rows[0].qa.inputTokens, 1000);
  assert.equal(rows[0].qa.turns, 12);
  assert.equal(rows.filter(({ qa }) => qa?.costUsd !== null).length, 1);
  assert.equal(rows.filter(({ qa }) => (qa?.costUsd ?? 0) > 5).length, 0);
});

test("matches the two bot decisions without treating a missing result as non-approval", () => {
  const results = [[true, true], [true, false], [false, true], [false, false], [true, null], [null, false], [null, null]];
  const rows = results.map(([approved, qa]) => ({ approved, qa: qa === null ? null : { approved: qa } }));
  assert.deepEqual(summarizeBotOverlap(rows), {
    paired: 4, bothApproved: 1, reviewApproved: 1, qaApproved: 1, neitherApproved: 1,
    reviewDecisionOnly: 1, qaDecisionOnly: 1, noDecision: 1,
  });
  assert.equal(overlapRowsForCohort(rows, "overlap-all").length, 7);
  assert.equal(overlapRowsForCohort(rows, "overlap-both-approved").length, 1);
  assert.equal(overlapRowsForCohort(rows, "overlap-review-approved").length, 1);
  assert.equal(overlapRowsForCohort(rows, "overlap-one-decision").length, 2);
  assert.equal(overlapRowsForCohort(rows, "overlap-no-decision").length, 1);
  assert.equal(reviewsForCohort(rows, "all-mrs").length, 7);
});

test("risk durations include only MRs approved by both bots and preserve missing timing", () => {
  const rows = [
    { score: 40, approved: true, qa: { approved: true }, mergeHours: 2 },
    { score: 49, approved: true, qa: { approved: true }, mergeHours: 4 },
    { score: 44, approved: true, qa: { approved: true }, mergeHours: null },
    { score: 45, approved: true, qa: { approved: false }, mergeHours: 90 },
    { score: 50, approved: true, qa: { approved: true }, mergeHours: 8 },
  ];
  const bands = bothApprovedMergeByRisk(rows);
  assert.equal(bothApprovedRowsForCohort(rows, "both-risk-40-49").length, 3);
  assert.deepEqual(bands.find(({ cohort }) => cohort === "both-risk-40-49").duration,
    { count: 2, median: 3, average: 3 });
  assert.equal(bands.find(({ cohort }) => cohort === "both-risk-50-59").total, 1);
});

test("aggregates weekly review metrics by story point band", () => {
  const { rows } = parseReviewCsv(fixture);
  const weeks = weeklyReviewPerformanceByStoryPoint(rows);
  assert.ok(weeks.length > 0);
  const latest = weeks.at(-1);
  assert.equal(latest.bands["3"].total, 1);
  assert.equal(latest.bands["unknown"].total, 2);
  assert.ok("mergeNotApproved" in latest.bands["3"]);
  assert.ok("mergeTimed" in latest.bands["3"]);
});

test("tracks merge duration separately for bot approved and not approved", () => {
  const header = "mr_link,mr_title,collected_at,jira_issue_key,story_point,risk_score,human_comment_count,code_review_bot_approved_text,merge_duration_hours";
  const csv = [
    header,
    "https://git.example/a,Approved,2026-10-01T07:00:00Z,AAA-1,3,20,0,true,2",
    "https://git.example/b,Rejected,2026-10-01T08:00:00Z,AAA-2,3,20,0,false,8",
  ].join("\n");
  const { rows } = parseReviewCsv(csv);
  const [week] = weeklyReviewPerformanceByStoryPoint(rows);
  assert.equal(week.bands["3"].merge.count, 1);
  assert.equal(week.bands["3"].merge.median, 2);
  assert.equal(week.bands["3"].mergeNotApproved.count, 1);
  assert.equal(week.bands["3"].mergeNotApproved.median, 8);
  assert.equal(week.bands["3"].mergeTimed.count, 2);
  assert.equal(week.bands["3"].mergeTimed.median, 5);
});

test("counts merge time for unknown bot approval in weekly story point stats", () => {
  const header = "mr_link,mr_title,collected_at,jira_issue_key,story_point,risk_score,human_comment_count,code_review_bot_approved_text,merge_duration_hours";
  const csv = [
    header,
    "https://git.example/u,Unknown approval,2026-09-09T07:00:00Z,AAA-9,1,20,0,,4",
  ].join("\n");
  const { rows } = parseReviewCsv(csv);
  const [week] = weeklyReviewPerformanceByStoryPoint(rows);
  assert.equal(week.bands["1"].merge.count, 0);
  assert.equal(week.bands["1"].mergeTimed.count, 1);
  assert.equal(week.bands["1"].mergeTimed.median, 4);
});

test("MRs per merge hour is MR count divided by merge duration", () => {
  assert.equal(mrsPerMedianMergeHour({ total: 0, mergeTimed: { count: 0, median: 4, average: 4 } }), null);
  assert.equal(mrsPerMedianMergeHour({ total: 10, mergeTimed: { count: 8, median: null, average: 3 } }), null);
  assert.equal(mrsPerMedianMergeHour({ total: 10, mergeTimed: { count: 8, median: 2.5, average: 3 } }), 4);
  assert.equal(mrsPerAverageMergeHour({ total: 10, mergeTimed: { count: 8, median: 2.5, average: 3 } }), 10 / 3);
});

test("recorded QA report requires first or last report timing", () => {
  const header = "mr_link,mr_title,collected_at,jira_issue_key,story_point,risk_score,human_comment_count,code_review_bot_approved_text,merge_duration_hours,storefront_monorepo_qa_bot_approved_text,qa_bot_first_report_time_hours";
  const csv = [
    header,
    "https://git.example/a,With report,2026-10-01T07:00:00Z,AAA-1,3,20,0,true,4,true,2",
    "https://git.example/b,Approval only,2026-10-01T08:00:00Z,AAA-2,3,20,0,true,4,true,",
  ].join("\n");
  const { rows } = parseReviewCsv(csv);
  assert.equal(reviewsWithRecordedQaReport(rows).length, 1);
  assert.equal(hasRecordedQaReport(rows[0]), true);
});

test("QA data includes any populated export field, not only report timing", () => {
  const header = "mr_link,mr_title,collected_at,jira_issue_key,story_point,risk_score,human_comment_count,code_review_bot_approved_text,merge_duration_hours,storefront_monorepo_qa_bot_approved_text,qa_bot_first_report_time_hours";
  const csv = [
    header,
    "https://git.example/a,With report,2026-10-01T07:00:00Z,AAA-1,3,20,0,true,4,true,2",
    "https://git.example/b,Approval only,2026-10-01T08:00:00Z,AAA-2,3,20,0,true,4,true,",
    "https://git.example/c,No QA,2026-10-01T09:00:00Z,AAA-3,3,20,0,true,4,,",
  ].join("\n");
  const { rows } = parseReviewCsv(csv);
  assert.equal(hasQaData(rows[0]), true);
  assert.equal(hasQaData(rows[1]), true);
  assert.equal(hasQaData(rows[2]), false);
  assert.equal(hasRecordedQaReport(rows[1]), false);
  assert.equal(reviewsWithQaData(rows).length, 2);
});

test("filters QA merge requests by story point cohort", () => {
  const { rows } = parseReviewCsv(fixture);
  assert.equal(qaStoryBandForCohort("qa-story-3")?.label, "3");
  assert.equal(qaRowsForCohort(rows, "qa-story-3").length, 0);
  assert.equal(qaPerformanceByStoryPoint(rows).find(({ cohort }) => cohort === "qa-story-3")?.count, 0);
});

test("weekly QA story point trends only include MRs with QA data", () => {
  const { rows } = parseReviewCsv(fixture);
  const all = weeklyReviewPerformanceByStoryPoint(rows);
  const qaOnly = weeklyQaPerformanceByStoryPoint(rows);
  assert.ok(all.length >= qaOnly.length);
  const withQa = rows.filter((row) => row.qa !== null).length;
  if (withQa === 0) assert.equal(qaOnly.reduce((sum, { bands }) => sum + bands["3"].total, 0), 0);
});

test("groups merge requests into story point bands and cohorts", () => {
  const { rows } = parseReviewCsv(fixture);
  assert.equal(storyPointBandFor(3), "3");
  assert.equal(storyPointBandFor(0.5), "0-5");
  assert.equal(storyPointBandFor(14), "13-plus");
  assert.equal(storyPointBandFor(null), "unknown");
  assert.equal(reviewsForCohort(rows, "story-3").length, 1);
  assert.equal(reviewsForCohort(rows, "story-2").length, 1);
  assert.equal(reviewsForCohort(rows, "story-unknown").length, 2);
});

test("normalizes backend report rows with typed values", () => {
  const row = {
    mr_link: "https://git.example/501", mr_title: "Sample MR", collected_at: "2026-11-30T09:00:00Z",
    jira_issue_key: "AAA-501", story_point: 3, risk_score: 40, human_comment_count: 0, merge_duration_hours: 3,
    code_review_bot_approved_text: true, storefront_monorepo_qa_bot_approved_text: false,
    code_review_bot_first_approve_time_hours: 0.25, qa_bot_first_report_time_hours: 0.4,
    qa_bot_fail_count: 0,
  };
  const payload = { rows: [row] };
  const report = parseBotInsightsRows(payload);
  assert.equal(report.hasFirstApprovalColumn, true);
  assert.equal(report.rows[0].storyPoint, 3);
  assert.equal(report.rows[0].approved, true);
  assert.equal(report.rows[0].comments, 0);
  assert.equal(report.rows[0].qa.approved, false);
  assert.equal(report.rows[0].qa.failed, 0);
  assert.equal(report.rows[0].qa.mocked, null);
  assert.throws(() => parseBotInsightsRows({}));
  assert.throws(() => parseBotInsightsRows({ rows: [{ mr_title: "Invalid schema" }] }));
  assert.equal(parseBotInsightsRows({ rows: [] }).rows.length, 0);
});
