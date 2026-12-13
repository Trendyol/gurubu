"use client";

import { IconArrowLeft, IconArrowUpRight } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { mergedDay, safeSource, type Detail, type Finding } from "../../qa-findings-data";
import { useQaFindings } from "../../use-qa-findings";
import styles from "../../dashboard.module.css";
import qa from "../../qa-findings.module.css";

function Source({ url, children }: { url: string | null; children: ReactNode }) {
  const href = safeSource(url);
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}
    <IconArrowUpRight size={14} aria-label="Opens in a new tab" /></a> : null;
}

function FindingCard({ finding }: { finding: Finding }) {
  const shots = (finding.screenshots || []).filter(safeSource);
  return <article className={styles.panel}>
    <div className={qa.findingHeader}><h3>{finding.scope === "report" ? "Report-level finding" : finding.scope === "case"
      ? [finding.scenarioId && "Case " + finding.scenarioId, finding.scenarioName || "Unnamed scenario"].filter(Boolean).join(" · ")
      : "Finding with unspecified scope"}</h3>
      <span className={qa.status} data-status={finding.status}>{finding.status}</span></div>
    <dl>
      <dt>Category</dt><dd>{finding.category || "Unclassified"}</dd>
      <dt>Confidence</dt><dd>{finding.confidence || "Unrecorded"}</dd>
      <dt>Reason</dt><dd>{finding.reason || "No reason recorded."}</dd>
      <dt>Observation</dt><dd>{finding.actualResult || "No observation recorded."}</dd>
      {finding.reviewNotes && <><dt>Review notes</dt><dd>{finding.reviewNotes}</dd></>}
      {finding.nextAction && <><dt>Next action</dt><dd>{finding.nextAction}</dd></>}
      <dt>Mock used</dt><dd>{finding.mockUsed === true ? "Yes" : finding.mockUsed === false ? "No" : "Unknown"}</dd>
      <dt>Evidence</dt><dd>{shots.length ? <span className={qa.links}>{shots.map((url, i) =>
        <Source key={url + i} url={url}>Screenshot {i + 1}</Source>)}</span> : "No screenshots recorded."}</dd>
    </dl>
    <Source url={finding.reportUrl}>QA bot comment</Source>
  </article>;
}

export default function QaDetail({ mrKey, backHref }: { mrKey: string; backHref: string }) {
  const { data, error, retry } = useQaFindings<Detail>("/" + encodeURIComponent(mrKey));
  return <div className={styles.shell + " " + styles.reviewShell} data-clarity-mask="true">
    <main className={styles.main + " " + qa.detail}>
      <a className={styles.back} href={backHref}><IconArrowLeft size={16} aria-hidden="true" /> Back to QA findings</a>
      <h1>{data?.mr.title || "Merge request findings"}</h1>
      {error ? <div role="alert" className={styles.error}><p>{error}</p><button type="button" className={styles.secondary} onClick={retry}>Retry detail</button></div>
        : !data ? <p role="status">Loading merge request and evidence…</p> : <>
          <p className={qa.meta}>{data.mr.team || "Unassigned"} · Merged {mergedDay(data.mr.mergedAt)} UTC</p>
          <div className={qa.links}><Source url={data.mr.mrUrl}>Merge request !{data.mr.iid}</Source>
            <Source url={data.task.url}>Jira {data.task.key}</Source></div>
          <section className={styles.panel + " " + qa.report} aria-label="Task and QA report">
            <dl>
              <dt>Jira task</dt><dd>{data.task.key || "No linked Jira task"}{data.task.title ? " · " + data.task.title : ""}
                {data.task.titleSource === "mr_title" && " (MR title)"}</dd>
              <dt>QA report</dt><dd>{data.report?.summary || data.report?.status || (data.mr.hasReport ? "Summary unavailable" : "No report recorded")}</dd>
              {data.report?.counts && <><dt>Report totals</dt><dd>{Object.entries(data.report.counts).filter(([, value]) => value != null)
                .map(([label, value]) => value + " " + label).join(" · ") || "No counts recorded."}</dd></>}
              <dt>Source comment</dt><dd>{safeSource(data.report?.url ?? null)
                ? <Source url={data.report!.url}>Open QA bot report</Source> : "No QA bot comment linked."}</dd>
            </dl>
          </section>
          <h2>Current findings ({data.totalCurrentFindings})</h2>
          {data.findings.length ? data.findings.map((finding) => <FindingCard key={finding.findingKey} finding={finding} />)
            : <p>No FAILED, BLOCKED or MOCKED findings recorded for this MR.</p>}
        </>}
    </main>
  </div>;
}
