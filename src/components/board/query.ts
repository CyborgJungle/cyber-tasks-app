/**
 * Filtering, sorting and condition matching. Plain functions: used by the board UI and by the
 * server-side automation engine (so nothing here may import client components).
 */
import type { ColumnType } from "@/db/schema";
import type { AutomationConditions } from "@/lib/automation/types";
import { labelsOf } from "@/lib/constants";
import { parseRange, toISO } from "@/lib/dates";
import type { Column, Group, Item, Member } from "@/lib/types";

/** Pseudo field ids. */
export const NAME_KEY = "__name";
export const GROUP_KEY = "__group";
export const KIND_KEY = "__kind";
export const EMPTY = "__empty";
export const ME = "__me";

export type Rule = { id: string; columnId: string; op: string; value: string[] | string | number | null };
export type Sort = { key: string; dir: "asc" | "desc" } | null;

type FieldType = ColumnType | "name" | "group" | "kind";
export type Field = { id: string; title: string; type: FieldType; column: Column | null };
type Op = { op: string; label: string; needs: "list" | "text" | "number" | "stars" | "none" };

/** Every field a rule can test: task name, (group, task type,) then the board's columns. */
export function fieldsFor(columns: Column[], extra = false, nameTitle = "Task name"): Field[] {
  return [
    { id: NAME_KEY, title: nameTitle, type: "name", column: null },
    ...(extra
      ? [
          { id: GROUP_KEY, title: "Group", type: "group" as const, column: null },
          { id: KIND_KEY, title: "Task type", type: "kind" as const, column: null },
        ]
      : []),
    ...columns.map((c) => ({ id: c.id, title: c.title, type: c.type, column: c })),
  ];
}

export function resolveField(id: string, columns: Column[]): Field | null {
  if (id === NAME_KEY) return { id, title: "Task name", type: "name", column: null };
  if (id === GROUP_KEY) return { id, title: "Group", type: "group", column: null };
  if (id === KIND_KEY) return { id, title: "Task type", type: "kind", column: null };
  const c = columns.find((x) => x.id === id);
  return c ? { id, title: c.title, type: c.type, column: c } : null;
}

const LIST_TYPES: FieldType[] = ["status", "priority", "person", "multiselect", "group", "kind"];

export function opsFor(type: FieldType): Op[] {
  if (type === "kind") return [{ op: "any", label: "is", needs: "list" }];
  if (LIST_TYPES.includes(type))
    return [
      { op: "any", label: "is any of", needs: "list" },
      { op: "none", label: "is none of", needs: "list" },
    ];
  switch (type) {
    case "timeline":
      return [
        { op: "overdue", label: "has ended (overdue)", needs: "none" },
        { op: "today", label: "is active today", needs: "none" },
        { op: "next7", label: "overlaps the next 7 days", needs: "none" },
        { op: "thisMonth", label: "overlaps this month", needs: "none" },
        { op: "empty", label: "is empty", needs: "none" },
        { op: "set", label: "is set", needs: "none" },
      ];
    case "date":
      return [
        { op: "overdue", label: "is overdue", needs: "none" },
        { op: "today", label: "is today", needs: "none" },
        { op: "next7", label: "is in the next 7 days", needs: "none" },
        { op: "thisMonth", label: "is this month", needs: "none" },
        { op: "empty", label: "is empty", needs: "none" },
        { op: "set", label: "is set", needs: "none" },
      ];
    case "number":
      return [
        { op: "gt", label: "is greater than", needs: "number" },
        { op: "lt", label: "is less than", needs: "number" },
        { op: "eq", label: "equals", needs: "number" },
        { op: "empty", label: "is empty", needs: "none" },
      ];
    case "rating":
      return [
        { op: "gte", label: "is at least", needs: "stars" },
        { op: "lte", label: "is at most", needs: "stars" },
        { op: "empty", label: "is not rated", needs: "none" },
      ];
    default:
      return [
        { op: "contains", label: "contains", needs: "text" },
        { op: "notContains", label: "does not contain", needs: "text" },
        { op: "empty", label: "is empty", needs: "none" },
        { op: "set", label: "is not empty", needs: "none" },
      ];
  }
}

export function emptyValueFor(needs: Op["needs"]): Rule["value"] {
  return needs === "list" ? [] : needs === "stars" ? 3 : needs === "number" ? null : "";
}

export function defaultRule(field: Field | Column | null): Rule {
  const id = field ? field.id : NAME_KEY;
  const type: FieldType = field ? field.type : "name";
  const op = opsFor(type)[0];
  return { id: crypto.randomUUID(), columnId: id, op: op.op, value: emptyValueFor(op.needs) };
}

type Choice = { key: string; label: string; color: string };

/** Options a list-type rule can pick from (with "Empty", and "Me" for people). */
export function listChoices(field: Field, members: Member[], groups: Group[] = [], meLabel = "Me"): Choice[] {
  const empty = { key: EMPTY, label: "Empty", color: "#9898a2" };
  if (field.type === "group") return groups.map((g) => ({ key: g.id, label: g.title, color: g.color }));
  if (field.type === "kind")
    return [
      { key: "task", label: "Task", color: "#9b82f7" },
      { key: "subtask", label: "Subtask", color: "#06b6d4" },
    ];
  if (field.type === "person")
    return [{ key: ME, label: meLabel, color: "#9b82f7" }, ...members.map((m) => ({ key: m.id, label: m.name ?? m.email, color: "#9898a2" })), empty];
  return field.column ? [...labelsOf(field.column), empty] : [empty];
}

const isBlank = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** Is a rule complete enough to apply? Half-built rules are ignored. */
export function ruleActive(rule: Rule, field: Field | null) {
  if (!field) return false;
  const op = opsFor(field.type).find((o) => o.op === rule.op);
  if (!op) return false;
  if (op.needs === "list") return Array.isArray(rule.value) && rule.value.length > 0;
  if (op.needs === "text") return typeof rule.value === "string" && rule.value.trim() !== "";
  if (op.needs === "number" || op.needs === "stars") return typeof rule.value === "number";
  return true;
}

/** Does one item satisfy one rule? `today` is YYYY-MM-DD (the server passes its own zone's date). */
export function matchRule(item: Item, rule: Rule, field: Field, me: string, today = toISO(new Date())) {
  const { op, value } = rule;
  const raw =
    field.type === "name"
      ? item.name
      : field.type === "group"
        ? item.groupId
        : field.type === "kind"
          ? item.parentId
            ? "subtask"
            : "task"
          : item.values[field.id];

  if (LIST_TYPES.includes(field.type)) {
    const wanted = (Array.isArray(value) ? value : []).map((v) => (v === ME ? me : v));
    const have = Array.isArray(raw) ? raw : isBlank(raw) ? [] : [String(raw)];
    const hit = wanted.some((w) => (w === EMPTY ? have.length === 0 : have.includes(w)));
    return op === "none" ? !hit : hit;
  }

  const plus = (n: number) => {
    const d = new Date(`${today}T12:00:00`);
    d.setDate(d.getDate() + n);
    return toISO(d);
  };

  if (field.type === "timeline") {
    const r = parseRange(raw);
    const m0 = today.slice(0, 7) + "-01";
    const m1 = today.slice(0, 7) + "-31";
    switch (op) {
      case "overdue":
        return Boolean(r && r.end < today);
      case "today":
        return Boolean(r && r.start <= today && r.end >= today);
      case "next7":
        return Boolean(r && r.start <= plus(7) && r.end >= today);
      case "thisMonth":
        return Boolean(r && r.start <= m1 && r.end >= m0);
      case "empty":
        return !r;
      default:
        return Boolean(r);
    }
  }

  if (field.type === "date") {
    const iso = typeof raw === "string" ? raw : null;
    switch (op) {
      case "overdue":
        return Boolean(iso && iso < today);
      case "today":
        return iso === today;
      case "next7":
        return Boolean(iso && iso >= today && iso <= plus(7));
      case "thisMonth":
        return Boolean(iso && iso.slice(0, 7) === today.slice(0, 7));
      case "empty":
        return !iso;
      default:
        return Boolean(iso);
    }
  }

  if (field.type === "number" || field.type === "rating") {
    const n = typeof raw === "number" ? raw : null;
    const v = value as number;
    switch (op) {
      case "gt":
        return n !== null && n > v;
      case "lt":
        return n !== null && n < v;
      case "eq":
        return n === v;
      case "gte":
        return (n ?? 0) >= v;
      case "lte":
        return (n ?? 0) <= v;
      default:
        return n === null || (field.type === "rating" && n === 0);
    }
  }

  const text = isBlank(raw) ? "" : String(raw).toLowerCase();
  const q = String(value ?? "").trim().toLowerCase();
  switch (op) {
    case "contains":
      return text.includes(q);
    case "notContains":
      return !text.includes(q);
    case "empty":
      return text === "";
    default:
      return text !== "";
  }
}

function liveRules(rules: Rule[], columns: Column[]) {
  return rules
    .map((r) => ({ r, f: resolveField(r.columnId, columns) }))
    .filter((x): x is { r: Rule; f: Field } => x.f !== null && ruleActive(x.r, x.f));
}

export function applyRules(items: Item[], columns: Column[], rules: Rule[], me: string) {
  const live = liveRules(rules, columns);
  if (!live.length) return items;
  return items.filter((i) => live.every(({ r, f }) => matchRule(i, r, f, me)));
}

export function countActive(rules: Rule[], columns: Column[]) {
  return liveRules(rules, columns).length;
}

/** AND / OR condition groups for automations. Empty conditions always match. */
export function matchConditions(item: Item, conds: AutomationConditions | null | undefined, columns: Column[], actor: string, today?: string) {
  const groups = (conds?.groups ?? [])
    .map((g) => ({ match: g.match, rules: liveRules(g.rules, columns) }))
    .filter((g) => g.rules.length > 0);
  if (!groups.length) return true;
  const test = (g: (typeof groups)[number]) =>
    g.match === "any" ? g.rules.some(({ r, f }) => matchRule(item, r, f, actor, today)) : g.rules.every(({ r, f }) => matchRule(item, r, f, actor, today));
  return conds?.match === "any" ? groups.some(test) : groups.every(test);
}

/** Sort key for one item; `null` sorts last in both directions. */
function sortValue(item: Item, column: Column | null, members: Member[]): string | number | null {
  if (!column) return item.name.toLowerCase();
  const raw = item.values[column.id];
  if (isBlank(raw)) return null;
  switch (column.type) {
    case "status":
    case "priority": {
      const idx = labelsOf(column).findIndex((l) => l.key === raw);
      return idx < 0 ? null : idx;
    }
    case "person": {
      const m = members.find((x) => x.id === raw);
      return m ? (m.name ?? m.email).toLowerCase() : null;
    }
    case "multiselect": {
      const opts = column.settings.options ?? [];
      const first = (raw as string[]).map((id) => opts.find((o) => o.id === id)?.label).find(Boolean);
      return first ? first.toLowerCase() : null;
    }
    case "number":
    case "rating":
      return typeof raw === "number" ? raw : null;
    case "timeline":
      return parseRange(raw)?.start ?? null;
    default:
      return String(raw).toLowerCase();
  }
}

export function sortItems(items: Item[], columns: Column[], sort: Sort, members: Member[]) {
  if (!sort) return items;
  const column = sort.key === NAME_KEY ? null : columns.find((c) => c.id === sort.key);
  if (column === undefined) return items;
  const dir = sort.dir === "asc" ? 1 : -1;
  return items
    .map((item, i) => ({ item, i, v: sortValue(item, column, members) }))
    .sort((a, b) => {
      if (a.v === null && b.v === null) return a.i - b.i;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      const cmp = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v));
      return cmp * dir || a.i - b.i;
    })
    .map((x) => x.item);
}

export function sortLabel(column: Column | null) {
  if (!column) return { asc: "A → Z", desc: "Z → A" };
  switch (column.type) {
    case "date":
    case "timeline":
      return { asc: "Earliest first", desc: "Latest first" };
    case "number":
    case "rating":
      return { asc: "Low → high", desc: "High → low" };
    case "priority":
      return { asc: "Most urgent first", desc: "Least urgent first" };
    case "status":
      return { asc: "In list order", desc: "Reverse order" };
    default:
      return { asc: "A → Z", desc: "Z → A" };
  }
}
