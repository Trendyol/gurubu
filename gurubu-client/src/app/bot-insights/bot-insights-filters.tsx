import type { ReviewFilters } from "./review-data";
import styles from "./dashboard.module.css";

export default function BotInsightsFilters({ from, to, project, projects, dirty, resetPending, onChange }: ReviewFilters & {
  projects: string[]; dirty: boolean; resetPending?: boolean; onChange: (patch: Partial<ReviewFilters>) => void;
}) {
  return <div className={styles.filters} role="group" aria-label="Bot Insights filters">
    <label>Jira project<select value={project} onChange={(event) => onChange({ project: event.target.value })}>
      <option value="">All projects</option>
      {project && project !== "unmapped" && !projects.includes(project) && <option value={project}>{project}</option>}
      {projects.map((key) => <option value={key} key={key}>{key}</option>)}
      <option value="unmapped">Unmapped</option>
    </select></label>
    <label>From (UTC)<input type="date" value={from} onChange={(event) => {
      const date = event.target.value;
      onChange(date && to && date > to ? { from: date, to: date } : { from: date });
    }} /></label>
    <label>To (UTC)<input type="date" value={to} onChange={(event) => {
      const date = event.target.value;
      onChange(date && from && date < from ? { from: date, to: date } : { to: date });
    }} /></label>
    <button type="button" className={styles.reset} disabled={!dirty || resetPending}
      onClick={() => onChange({ from: "", to: "", project: "" })}>Reset</button>
  </div>;
}
