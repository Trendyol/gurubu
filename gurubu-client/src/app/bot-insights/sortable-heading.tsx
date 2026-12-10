import { IconArrowDown, IconArrowsSort } from "@tabler/icons-react";

export default function SortableHeading({ label, active, ascending, onSort }: {
  label: string; active: boolean; ascending: boolean; onSort: () => void;
}) {
  return <th scope="col" aria-sort={active ? ascending ? "ascending" : "descending" : "none"}>
    <button type="button" onClick={onSort}>{label}{active ?
      <IconArrowDown size={13} aria-hidden="true" style={ascending ? { transform: "rotate(180deg)" } : undefined} /> : <IconArrowsSort size={12} aria-hidden="true" />}</button>
  </th>;
}
