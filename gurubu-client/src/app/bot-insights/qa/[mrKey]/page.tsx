import type { Metadata } from "next";
import QaDetail from "./qa-detail";
import { readFindingsQuery, writeFindingsQuery } from "../../qa-findings-data";

export const metadata: Metadata = { title: "Merge request findings | Bot Insights" };

export default async function FindingPage({ params, searchParams }: {
  params: Promise<{ mrKey: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { mrKey } = await params;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") search.set(key, value);
  }
  const back = new URLSearchParams({ view: "qa" });
  for (const key of ["from", "to", "project"]) {
    const value = search.get(key);
    if (value) back.set(key, value);
  }
  const findings = readFindingsQuery(search);
  findings.set("panel", "mrs");
  writeFindingsQuery(back, findings);
  return <QaDetail mrKey={mrKey} backHref={"/bot-insights?" + back + "#qa-findings"} />;
}
