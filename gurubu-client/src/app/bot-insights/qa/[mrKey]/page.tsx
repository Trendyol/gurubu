import type { Metadata } from "next";
import QaDetail from "./qa-detail";
import { findingsHref, readFindingsQuery } from "../../qa-findings-data";

export const metadata: Metadata = { title: "Merge request findings | Bot Insights" };

export default async function FindingPage({ params, searchParams }: {
  params: Promise<{ mrKey: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { mrKey } = await params;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") search.set(key, value);
  }
  const findings = readFindingsQuery(search);
  findings.set("panel", "mrs");
  return <QaDetail mrKey={mrKey} backHref={findingsHref(findings)} />;
}
