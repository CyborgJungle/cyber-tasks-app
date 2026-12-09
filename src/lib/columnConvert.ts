import type { CellValue, ColumnType } from "@/db/schema";
import { isISODate, parseRange } from "./dates";

/** Column types an existing column can be changed into, keeping its values. */
const TARGETS: Partial<Record<ColumnType, ColumnType[]>> = {
  date: ["timeline", "text"],
  timeline: ["date", "text"],
  number: ["text"],
  text: ["number"],
};

export const convertibleTo = (type: ColumnType): ColumnType[] => TARGETS[type] ?? [];

/** A cell value carried over to the new type (null when it doesn't fit). */
export function convertValue(from: ColumnType, to: ColumnType, v: CellValue): CellValue {
  if (v === null || v === undefined) return null;
  if (from === "date" && to === "timeline") return isISODate(v) ? `${v}/${v}` : null;
  if (from === "timeline" && to === "date") return parseRange(v)?.end ?? null;
  if (to === "text") {
    if (from === "timeline") {
      const r = parseRange(v);
      return r ? (r.start === r.end ? r.start : `${r.start} – ${r.end}`) : null;
    }
    return String(v);
  }
  if (from === "text" && to === "number") {
    const n = parseFloat(String(v).replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
