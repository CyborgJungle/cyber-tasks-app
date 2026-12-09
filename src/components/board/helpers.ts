import type { ColumnType } from "@/db/schema";
import { EMPTY_LABEL_COLOR, doneKeyOf, findLabel, labelsOf } from "@/lib/constants";
import type { BoardData, Column, Item } from "@/lib/types";

/** Subtasks have their own column set; tasks use the board's main columns. */
export const columnsFor = (data: Pick<BoardData, "columns" | "subColumns">, item: Pick<Item, "parentId">) =>
  item.parentId ? data.subColumns : data.columns;

export const firstOf = (columns: Column[], type: ColumnType) => columns.find((c) => c.type === type);

/** A task is done when its first status column holds the label marked "done". */
export function isDone(item: Item, columns: Column[]) {
  const status = firstOf(columns, "status");
  if (!status) return false;
  return Boolean(findLabel(status, item.values[status.id])?.done) || (item.values[status.id] === "done" && doneKeyOf(status) === "done");
}

/** Segments for a "battery" bar: share of items per label in a status/priority column. */
export function battery(items: Item[], column: Column) {
  const labels = labelsOf(column);
  const total = items.length;
  const segs = labels
    .map((l) => ({ key: l.key, label: l.label, color: l.color, count: items.filter((i) => i.values[column.id] === l.key).length }))
    .filter((s) => s.count > 0);
  const empty = total - segs.reduce((a, s) => a + s.count, 0);
  if (empty > 0) segs.push({ key: "", label: "Empty", color: EMPTY_LABEL_COLOR, count: empty });
  return { total, segs };
}

/** Subtasks of a task, in order. */
export const subtasksOf = (items: Item[], parentId: string) =>
  items.filter((i) => i.parentId === parentId).sort((a, b) => a.position - b.position);

/** "2 of 5 done" for a task's subtasks (null when it has none). Pass the subtask columns. */
export function subtaskProgress(items: Item[], parentId: string, columns: Column[]) {
  const subs = items.filter((i) => i.parentId === parentId);
  if (!subs.length) return null;
  return { done: subs.filter((s) => isDone(s, columns)).length, total: subs.length };
}
