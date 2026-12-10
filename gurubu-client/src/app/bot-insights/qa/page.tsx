import type { Metadata } from "next";
import { Suspense } from "react";
import QaFindings, { QaFindingsShell } from "../qa-findings";
import styles from "../dashboard.module.css";

export const metadata: Metadata = { title: "Most frequent QA issues | Bot Insights" };

export default function QaIssuesPage() {
  return <Suspense fallback={<QaFindingsShell>
    <p className={styles.context} role="status">Loading QA issues…</p>
  </QaFindingsShell>}><QaFindings /></Suspense>;
}
