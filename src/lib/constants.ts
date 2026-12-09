import type { ColumnSettings, ColumnType, SelectOption } from "@/db/schema";

export type Label = { key: string; label: string; color: string; done?: boolean };

export const STATUS_LABELS: Label[] = [
  { key: "working", label: "In progress", color: "#f59e0b" },
  { key: "stuck", label: "Stuck", color: "#ef4444" },
  { key: "review", label: "On review", color: "#ec4899" },
  { key: "done", label: "Completed", color: "#22a06b", done: true },
];

export const PRIORITY_LABELS: Label[] = [
  { key: "critical", label: "Urgent", color: "#e5484d" },
  { key: "high", label: "High", color: "#f97316" },
  { key: "medium", label: "Medium", color: "#f5a524" },
  { key: "low", label: "Low", color: "#3b82f6" },
];

export const EMPTY_LABEL_COLOR = "#9898a2";

export const GROUP_COLORS = [
  "#9b82f7",
  "#ec4899",
  "#3b82f6",
  "#10b981",
  "#e0b23c",
  "#ef4444",
  "#06b6d4",
  "#f97316",
];

export const COLUMN_TYPES: { type: ColumnType; label: string; defaultTitle: string }[] = [
  { type: "status", label: "Status", defaultTitle: "Status" },
  { type: "person", label: "Person", defaultTitle: "Owner" },
  { type: "date", label: "Date", defaultTitle: "Due date" },
  { type: "timeline", label: "Timeline", defaultTitle: "Timeline" },
  { type: "priority", label: "Priority", defaultTitle: "Priority" },
  { type: "text", label: "Text", defaultTitle: "Notes" },
  { type: "number", label: "Number", defaultTitle: "Estimate" },
  { type: "multiselect", label: "Multi-select", defaultTitle: "Tags" },
  { type: "rating", label: "Rating", defaultTitle: "Rating" },
];

/** Colours offered to new multi-select options, in order. */
export const OPTION_COLORS = ["#9b82f7", "#3b82f6", "#10b981", "#e0b23c", "#ec4899", "#f97316", "#06b6d4", "#ef4444"];

/** Full palette for editing label colours. */
export const LABEL_COLORS = [
  "#e5484d", "#f97316", "#f59e0b", "#e0b23c",
  "#84cc16", "#22a06b", "#10b981", "#06b6d4",
  "#3b82f6", "#6366f1", "#9b82f7", "#c026d3",
  "#ec4899", "#a16207", "#64748b", "#9898a2",
];

export const MAX_RATING = 5;

export const LABEL_TYPES: ColumnType[] = ["status", "priority", "multiselect"];
export const hasLabels = (type: ColumnType) => LABEL_TYPES.includes(type);

type ColumnLike = { type: ColumnType; settings?: ColumnSettings | null };

/** The labels a status / priority / multi-select column offers (custom ones, or the defaults). */
export function labelsOf(column: ColumnLike): Label[] {
  const opts = column.settings?.options;
  if (column.type === "multiselect") return (opts ?? []).map(toLabel);
  if (column.type === "status") return opts ? opts.map(toLabel) : STATUS_LABELS;
  if (column.type === "priority") return opts ? opts.map(toLabel) : PRIORITY_LABELS;
  return [];
}

const toLabel = (o: SelectOption): Label => ({ key: o.id, label: o.label, color: o.color, done: o.done });
export const toOption = (l: Label): SelectOption => ({ id: l.key, label: l.label, color: l.color, ...(l.done ? { done: true } : {}) });

export function findLabel(column: ColumnLike, key: unknown): Label | undefined {
  return labelsOf(column).find((l) => l.key === key);
}

/** The status label that means "completed" (falls back to the built-in key). */
export function doneKeyOf(column: ColumnLike): string | null {
  const labels = labelsOf(column);
  return labels.find((l) => l.done)?.key ?? (labels.some((l) => l.key === "done") ? "done" : null);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
