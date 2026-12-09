import { clean } from "@/lib/sanitize";
import type { ActionTarget, Automation, AutomationAction, AutomationConditions, AutomationTrigger, ValueSpec } from "./types";

class InvalidAutomation extends Error {}

const str = (v: unknown, max = 80) => clean(v, max);
const id = (v: unknown) => str(v, 60);
const num = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};
const tz = (v: unknown) => (typeof v === "string" && /^[A-Za-z_+\-/0-9]{1,60}$/.test(v) ? v : undefined);
const scalar = (v: unknown): string | number | null =>
  v === null || v === undefined || v === "" ? null : typeof v === "number" && Number.isFinite(v) ? v : str(v, 60);

function trigger(t: AutomationTrigger): AutomationTrigger {
  switch (t?.type) {
    case "item_created":
      return { type: t.type, groupId: t.groupId ? id(t.groupId) : null, includeSubtasks: Boolean(t.includeSubtasks) };
    case "column_changed":
      if (!t.columnId) throw new InvalidAutomation("Pick the column to watch");
      return { type: t.type, columnId: id(t.columnId), to: scalar(t.to), from: t.from ? str(t.from, 60) : null, includeSubtasks: Boolean(t.includeSubtasks) };
    case "item_moved":
      return { type: t.type, groupId: t.groupId ? id(t.groupId) : null };
    case "name_changed":
    case "comment_added":
      return { type: t.type, includeSubtasks: Boolean(t.includeSubtasks) };
    case "subtask_created":
    case "all_subtasks_done":
      return { type: t.type };
    case "date_arrives":
      if (!t.columnId) throw new InvalidAutomation("Pick the date column");
      return { type: t.type, columnId: id(t.columnId), offset: num(t.offset, -365, 365), tz: tz(t.tz) };
    case "recurring":
      return {
        type: t.type,
        every: ["day", "weekday", "week", "month"].includes(t.every) ? t.every : "week",
        weekday: num(t.weekday, 1, 7, 1),
        monthDay: num(t.monthDay, 1, 31, 1),
        forEach: Boolean(t.forEach),
        tz: tz(t.tz),
      };
    case "manual":
      return { type: t.type, forEach: t.forEach !== false, tz: tz(t.tz) };
    default:
      throw new InvalidAutomation("Choose what starts the automation");
  }
}

function conditions(c: AutomationConditions): AutomationConditions {
  const groups = (Array.isArray(c?.groups) ? c.groups : []).slice(0, 6).map((g) => ({
    id: id(g?.id) || crypto.randomUUID(),
    match: g?.match === "any" ? ("any" as const) : ("all" as const),
    rules: (Array.isArray(g?.rules) ? g.rules : []).slice(0, 12).map((r) => ({
      id: id(r?.id) || crypto.randomUUID(),
      columnId: id(r?.columnId),
      op: str(r?.op, 20),
      value: Array.isArray(r?.value) ? r.value.slice(0, 40).map((x) => str(x, 60)) : scalar(r?.value),
    })),
  }));
  return { match: c?.match === "any" ? "any" : "all", groups };
}

function spec(s: ValueSpec): ValueSpec {
  switch (s?.kind) {
    case "relative":
      return { kind: "relative", days: num(s.days, -3650, 3650), span: num(s.span, 1, 365, 1) };
    case "add":
    case "remove":
      return { kind: s.kind, value: (Array.isArray(s.value) ? s.value : []).slice(0, 30).map((x) => str(x, 40)) };
    case "increment":
      return { kind: "increment", by: Number.isFinite(Number(s.by)) ? Number(s.by) : 1 };
    default: {
      const v = s?.value;
      return { kind: "value", value: Array.isArray(v) ? v.slice(0, 30).map((x) => str(x, 40)) : v === null || v === undefined ? null : typeof v === "number" ? v : str(v, 1000) };
    }
  }
}

function action(a: AutomationAction): AutomationAction {
  const base = { id: id(a?.id) || crypto.randomUUID(), target: (["item", "parent", "subtasks"].includes(a?.target ?? "") ? a.target : "item") as ActionTarget };
  switch (a?.type) {
    case "set_value":
      if (!a.columnId) throw new InvalidAutomation("Pick a column to set");
      return { ...base, type: a.type, columnId: id(a.columnId), spec: spec(a.spec) };
    case "clear_value":
      if (!a.columnId) throw new InvalidAutomation("Pick a column to clear");
      return { ...base, type: a.type, columnId: id(a.columnId) };
    case "move_to_group":
      if (!a.groupId) throw new InvalidAutomation("Pick a group to move to");
      return { ...base, type: a.type, groupId: id(a.groupId) };
    case "create_group":
      return { ...base, type: a.type, title: str(a.title, 60) || "New group", color: a.color ? str(a.color, 9) : undefined, position: a.position === "top" ? "top" : "bottom", moveItem: Boolean(a.moveItem) };
    case "create_item":
      return { ...base, type: a.type, groupId: id(a.groupId), name: str(a.name, 200) || "New task", copyValues: Boolean(a.copyValues) };
    case "create_subtasks": {
      const names = (Array.isArray(a.names) ? a.names : []).map((n) => str(n, 200)).filter(Boolean).slice(0, 25);
      if (!names.length) throw new InvalidAutomation("Add at least one subtask name");
      return { ...base, type: a.type, names };
    }
    case "duplicate_item":
      return { ...base, type: a.type, groupId: a.groupId ? id(a.groupId) : null, withSubtasks: Boolean(a.withSubtasks) };
    case "rename_item":
      return { ...base, type: a.type, name: str(a.name, 200) || "{name}" };
    case "archive_item":
    case "delete_item":
      return { ...base, type: a.type };
    case "add_update":
      if (!str(a.body, 10)) throw new InvalidAutomation("Write the update to post");
      return { ...base, type: a.type, body: str(a.body, 4000) };
    case "notify":
      if (!a.to) throw new InvalidAutomation("Choose who to notify");
      return { ...base, type: a.type, to: id(a.to), body: str(a.body, 500) };
    default:
      throw new InvalidAutomation("Unknown action");
  }
}

/** Validate an automation coming from the client. Throws with a readable message. */
export function sanitizeAutomation(a: Automation): Omit<Automation, "id"> {
  if (JSON.stringify(a ?? {}).length > 40_000) throw new InvalidAutomation("This automation is too large");
  const actions = (Array.isArray(a?.actions) ? a.actions : []).slice(0, 12).map(action);
  if (!actions.length) throw new InvalidAutomation("Add at least one action");
  return {
    name: str(a?.name, 120) || "Untitled automation",
    enabled: a?.enabled !== false,
    trigger: trigger(a?.trigger),
    conditions: conditions(a?.conditions),
    actions,
  };
}
