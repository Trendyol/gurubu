# Code Review Bot dashboard

## Goal and scope

Build a new English-language dashboard in Gurubu for teams deciding where the code review bot should approve merge requests. Give prominence to the MR records behind each metric so a reviewer can act on what they see. Start with CSV import. The navigation includes Overview, QA Bot, and Code Review Bot, with Code Review Bot as the default page. Overview and QA Bot have simple landing states for this release. Build a fresh visual design and use a neutral palette, legible typography, and consistent interaction states.

## Data and filters

Read the CSV in the browser and keep the imported data in the browser. Reuse the same import across the three navigation entries. Validate the required MR link, collection timestamp, risk score, human comment count, and code review bot result headers before applying a new import. Require a valid MR link and collection timestamp per record. Treat blank scores, counts, and bot results as unknown. Report invalid records and duplicates in the import summary, using the most recent valid collection timestamp for each MR link and the last occurrence to break ties. A failed replacement preserves the previous import.

Default the date filter to the earliest and latest collection dates, inclusive, using UTC. Use the Jira issue key to derive the Jira project. Display project filters and an Unmapped group in the CSV release. Use a distinct team mapping when team identifiers are available. Keep date and project filters consistent across metrics, the risk distribution, and MR lists.

## Dashboard metrics

| Label | Definition |
| --- | --- |
| Bot approval rate | MRs with a true bot result divided by all MRs in the current date and project filters. Show the numerator and denominator and report missing bot results. |
| No human comments on approved MRs | Approved MRs with an explicit zero human comment count divided by approved MRs with a known comment count. Show the numerator, denominator, and missing comment count. |
| Median approved risk score | Median score among approved MRs with a known score. Show the number of MRs contributing to the median. |
| Risk score and human comments | For each score band, show MR counts with zero, one or more, and unknown human comments. Label bars in MRs and show the zero-comment count and percentage among known comment counts. Retain an Unknown score row. |
| Approval time | Median and average time to second approval among bot-approved MRs with a valid time. Show the sample size. The export measures elapsed time, so a time-saved estimate requires comparable human approval data. |

Show a clear empty state when a denominator is zero. Show the first and last dates of the active filter and the size of the filtered population alongside the headline metrics.

## Threshold exploration

The common score rule is strictly below 40. With the default candidate value of 45, the added score band starts at 40 and stops before 45. Support moving the candidate in either direction and show the added or removed score band accordingly. Display the cohort size, zero-comment share among MRs with known comment counts, and counts for approved, explicit false, and missing bot results. Describe the cohort as coverage of the score condition. Full historical eligibility requires additional policy data.

Provide three named shortcuts close to the headline metrics.

- **Below threshold, not approved** lists scored MRs below 40 with an explicit false bot result.
- **At or above threshold, bot approved** lists scored MRs at or above 40 with a true bot result.
- **At or above threshold, no human comments** lists scored MRs at or above 40 with an explicit zero human comment count.

Each shortcut displays its count. Candidate-band MRs are available directly from the threshold explorer. For calibration, review a sample of MRs from the candidate band for findings that would have required human intervention. The zero-comment share helps prioritize those samples.

## MR review workflow

One click on a shortcut, candidate-band action, or risk band opens the matching MR list in the current filter context. Start with the highest risk score, breaking ties by latest collection time. Display the title, project, score, human comment count, bot result, and collection date. Use explicit text for missing values. The title or clearly labeled GitLab action opens the MR directly, with a new tab to keep the list available. Provide a count, title search, sortable columns, and a clear way to return to the dashboard with filters intact. Preserve the cohort and active date and project filters in the dashboard URL so the same list can be reopened with the same CSV loaded.

On desktop, place the summary cards and the review shortcuts above the risk distribution, with the threshold explorer adjacent where space allows. On smaller screens, stack the sections, retain the shortcut counts, and prioritize MR title, score, result, and link in the list. Support keyboard access to every cohort and ensure chart states are readable without relying on color.

## Acceptance checks

- Import the supplied CSV and verify 1,747 unique MRs, 387 bot approvals, and 298 approved MRs with zero human comments. Verify the approved median score is 40 across 383 scored approvals.
- Verify the strict 40 cutoff. Expect 39 explicit false results below 40, 192 approvals at or above 40, and 469 MRs at or above 40 with zero human comments.
- With candidate 45, verify the changed band contains 101 MRs, including 39 approvals, 33 explicit false results, and 29 unknown bot results. Check that scores of exactly 40 and 45 fall on the documented sides of each boundary.
- Apply date and project filters and verify each shortcut's count equals its drill-down count. Check direct GitLab links, back navigation, title search, keyboard access, and the small-screen layout.
- Verify that blank results remain distinct from false and that blank comment counts remain distinct from zero. Check malformed CSV, duplicate links, empty filter results, and attempted replacement with an invalid file.
