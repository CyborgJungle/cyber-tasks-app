import type { CellValue } from "@/db/schema";
import { UUID_RE } from "./constants";

export function clean(v: unknown, max = 200): string {
  return String(v ?? "").trim().slice(0, max);
}

/** Validate a map of column id → value before it is written to the jsonb `values` column. */
export function sanitizeValues(v: Record<string, unknown>) {
  const out: Record<string, CellValue> = {};
  for (const [k, val] of Object.entries(v)) {
    if (!UUID_RE.test(k)) continue;
    out[k] = sanitizeValue(val);
  }
  return out;
}

export function sanitizeValue(val: unknown): CellValue {
  if (Array.isArray(val)) {
    const list = [...new Set(val.map((x) => String(x).slice(0, 40)).filter(Boolean))].slice(0, 30);
    return list.length ? list : null;
  }
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  return String(val).slice(0, 1000);
}
