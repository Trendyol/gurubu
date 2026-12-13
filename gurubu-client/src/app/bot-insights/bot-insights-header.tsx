import { IconChecklist, IconCode, IconGitMerge, IconLayoutDashboard } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./dashboard.module.css";

export const tabs = [
  { key: "overview", label: "Overview", icon: IconLayoutDashboard },
  { key: "qa", label: "QA Bot", icon: IconChecklist },
  { key: "review", label: "Code Review Bot", icon: IconCode },
] as const;

export type View = typeof tabs[number]["key"];

export default function BotInsightsHeader({ view, hrefFor, onNavigate, children }: {
  view: View; hrefFor: (view: View) => string; onNavigate?: (view: View) => void; children?: ReactNode;
}) {
  function link(key: View) {
    return { href: hrefFor(key), onClick: onNavigate ? (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onNavigate(key);
    } : undefined };
  }

  return <header className={styles.header}><div className={styles.headerInner}>
    <Link className={styles.brand} {...link("review")}><span><IconGitMerge size={21} aria-hidden="true" /></span>Bot Insights</Link>
    <nav aria-label="Bot Insights">{tabs.map(({ key, label, icon: Icon }) =>
      <Link key={key} {...link(key)} aria-current={view === key ? onNavigate ? "page" : "true" : undefined}>
        <Icon size={17} aria-hidden="true" />{label}</Link>)}</nav>
    {children}
  </div></header>;
}
