import { doneKeyOf, findLabel, labelsOf } from "@/lib/constants";
import type { BoardData, Column } from "@/lib/types";
import { listChoices, opsFor, resolveField } from "../board/query";
import {
  ACTOR,
  SAME_GROUP,
  type Automation,
  type AutomationAction,
  type AutomationConditions,
  type AutomationTrigger,
  type ConditionRule,
  type ValueSpec,
} from "@/lib/automation/types";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type Ctx = Pick<BoardData, "columns" | "groups" | "members">;

const col = (ctx: Ctx, id: string) => ctx.columns.find((c) => c.id === id);
const colName = (ctx: Ctx, id: string) => col(ctx, id)?.title ?? "a deleted column";
const groupName = (ctx: Ctx, id?: string | null) =>
  id === SAME_GROUP ? "the same group" : (ctx.groups.find((g) => g.id === id)?.title ?? "a deleted group");
const memberName = (ctx: Ctx, id: string) =>
  id === ACTOR || id === "__me" ? "the person who triggered it" : (ctx.members.find((m) => m.id === id)?.name ?? ctx.members.find((m) => m.id === id)?.email ?? "someone");

export function valueText(ctx: Ctx, c: Column | undefined, v: unknown): string {
  if (v === null || v === undefined || v === "") return "empty";
  if (!c) return String(v);
  switch (c.type) {
    case "status":
    case "priority":
      return v === "__done" ? (findLabel(c, doneKeyOf(c))?.label ?? "done") : (findLabel(c, v)?.label ?? "a deleted label");
    case "multiselect": {
      const ids = Array.isArray(v) ? v : [v];
      return ids.map((i) => findLabel(c, i)?.label ?? "?").join(", ");
    }
    case "person":
      return memberName(ctx, String(v));
    case "rating":
      return `${v} star${v === 1 ? "" : "s"}`;
    default:
      return `“${String(v)}”`;
  }
}

function specText(ctx: Ctx, c: Column | undefined, s: ValueSpec) {
  switch (s.kind) {
    case "relative": {
      const when = s.days === 0 ? "today" : s.days > 0 ? `today + ${s.days} day${s.days === 1 ? "" : "s"}` : `${-s.days} day${s.days === -1 ? "" : "s"} ago`;
      return c?.type === "timeline" ? `${when}, for ${s.span ?? 1} day${(s.span ?? 1) === 1 ? "" : "s"}` : when;
    }
    case "add":
      return `add ${valueText(ctx, c, s.value)}`;
    case "remove":
      return `remove ${valueText(ctx, c, s.value)}`;
    case "increment":
      return s.by >= 0 ? `+${s.by}` : String(s.by);
    default:
      return valueText(ctx, c, s.value);
  }
}

export function triggerText(ctx: Ctx, t: AutomationTrigger): string {
  switch (t.type) {
    case "item_created":
      return `a ${t.includeSubtasks ? "task or subtask" : "task"} is created${t.groupId ? ` in ${groupName(ctx, t.groupId)}` : ""}`;
    case "column_changed": {
      const c = col(ctx, t.columnId);
      let s = `${colName(ctx, t.columnId)} changes`;
      if (t.from) s += ` from ${valueText(ctx, c, t.from)}`;
      if (t.to !== null && t.to !== undefined) s += t.to === "__empty" ? " to empty" : c?.type === "multiselect" ? ` to include ${valueText(ctx, c, t.to)}` : ` to ${valueText(ctx, c, t.to)}`;
      return t.includeSubtasks ? `${s} (tasks or subtasks)` : s;
    }
    case "item_moved":
      return `a task moves to ${t.groupId ? groupName(ctx, t.groupId) : "any group"}`;
    case "name_changed":
      return t.includeSubtasks ? "a task or subtask is renamed" : "a task is renamed";
    case "comment_added":
      return t.includeSubtasks ? "an update is posted on a task or subtask" : "an update is posted";
    case "subtask_created":
      return "a subtask is added";
    case "all_subtasks_done":
      return "all subtasks of a task are done";
    case "date_arrives": {
      const n = Math.abs(t.offset);
      const days = `${n} day${n === 1 ? "" : "s"}`;
      return t.offset === 0 ? `${colName(ctx, t.columnId)} arrives` : t.offset < 0 ? `it's ${days} before ${colName(ctx, t.columnId)}` : `${days} after ${colName(ctx, t.columnId)}`;
    }
    case "recurring": {
      const when =
        t.every === "day" ? "every day" : t.every === "weekday" ? "every weekday" : t.every === "week" ? `every ${WEEKDAYS[(t.weekday || 1) - 1]}` : `on day ${t.monthDay || 1} of every month`;
      return t.forEach ? `${when}, for each matching task` : when;
    }
    case "manual":
      return t.forEach ? "you click Run now (for each matching task)" : "you click Run now";
  }
}

function ruleText(ctx: Ctx, r: ConditionRule) {
  const f = resolveField(r.columnId, ctx.columns);
  if (!f) return "a deleted field";
  const op = opsFor(f.type).find((o) => o.op === r.op);
  if (!op) return f.title;
  let v = "";
  if (op.needs === "list") {
    const choices = listChoices(f, ctx.members, ctx.groups, "the person who triggered it");
    v = (Array.isArray(r.value) ? r.value : []).map((k) => choices.find((c) => c.key === k)?.label ?? "?").join(" or ");
  } else if (op.needs === "stars") v = `${r.value} stars`;
  else if (op.needs !== "none") v = `“${r.value ?? ""}”`;
  return `${f.title} ${op.label}${v ? ` ${v}` : ""}`;
}

export function conditionsText(ctx: Ctx, c: AutomationConditions): string | null {
  const groups = c.groups.filter((g) => g.rules.length);
  if (!groups.length) return null;
  const parts = groups.map((g) => {
    const s = g.rules.map((r) => ruleText(ctx, r)).join(g.match === "any" ? " or " : " and ");
    return groups.length > 1 && g.rules.length > 1 ? `(${s})` : s;
  });
  return parts.join(c.match === "any" ? " or " : " and ");
}

export function actionText(ctx: Ctx, a: AutomationAction): string {
  const on = a.target === "parent" ? " on the parent task" : a.target === "subtasks" ? " on its subtasks" : "";
  switch (a.type) {
    case "set_value":
      return `set ${colName(ctx, a.columnId)} to ${specText(ctx, col(ctx, a.columnId), a.spec)}${on}`;
    case "clear_value":
      return `clear ${colName(ctx, a.columnId)}${on}`;
    case "move_to_group":
      return `move ${a.target === "parent" ? "the parent task" : "the task"} to ${groupName(ctx, a.groupId)}`;
    case "create_group":
      return `create group “${a.title}”${a.moveItem ? " and move the task there" : ""}`;
    case "create_item":
      return `create task “${a.name}” in ${groupName(ctx, a.groupId)}`;
    case "create_subtasks":
      return `add subtask${a.names.length === 1 ? "" : "s"} ${a.names.map((n) => `“${n}”`).join(", ")}`;
    case "duplicate_item":
      return `duplicate the task${a.withSubtasks ? " with its subtasks" : ""}${a.groupId ? ` into ${groupName(ctx, a.groupId)}` : ""}`;
    case "rename_item":
      return `rename to “${a.name}”${on}`;
    case "archive_item":
      return `archive ${a.target === "parent" ? "the parent task" : a.target === "subtasks" ? "its subtasks" : "the task"}`;
    case "delete_item":
      return `delete ${a.target === "parent" ? "the parent task" : a.target === "subtasks" ? "its subtasks" : "the task"}`;
    case "add_update":
      return `post an update${on}`;
    case "notify":
      return `notify ${a.to.startsWith("col:") ? `the ${colName(ctx, a.to.slice(4))}` : memberName(ctx, a.to)}`;
  }
}

export function describe(ctx: Ctx, a: Automation) {
  return {
    when: triggerText(ctx, a.trigger),
    cond: conditionsText(ctx, a.conditions),
    then: a.actions.map((x) => actionText(ctx, x)),
  };
}

/** A readable default name, e.g. "Status → Completed: move to Done". */
export function suggestName(ctx: Ctx, a: Automation) {
  const d = describe(ctx, a);
  const s = `When ${d.when}, ${d.then[0] ?? "do something"}`;
  return s.length > 90 ? `${s.slice(0, 88)}…` : s;
}

export { labelsOf };
