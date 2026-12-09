/**
 * Automation model: WHEN <trigger> IF <conditions (AND / OR groups)> THEN <actions, in order>.
 * Shared by the builder UI and the server-side engine.
 */

/* ------------------------------------------------------------------ Trigger */

export type AutomationTrigger =
  /** A task is created (optionally only in one group). */
  | { type: "item_created"; groupId?: string | null; includeSubtasks?: boolean }
  /** A column value changes, optionally to / from a specific value (label key, person id, option id…). */
  | { type: "column_changed"; columnId: string; to?: string | number | null; from?: string | null; includeSubtasks?: boolean }
  /** A task is moved to a group (or any group). */
  | { type: "item_moved"; groupId?: string | null }
  /** The task is renamed. */
  | { type: "name_changed"; includeSubtasks?: boolean }
  /** An update (comment) is posted on the task. */
  | { type: "comment_added"; includeSubtasks?: boolean }
  /** A subtask is added to the task. */
  | { type: "subtask_created" }
  /** Every subtask of the task is done. */
  | { type: "all_subtasks_done" }
  /** A date (or a timeline's end) arrives; offset in days: -2 = two days before, 1 = a day after. */
  | { type: "date_arrives"; columnId: string; offset: number; tz?: string }
  /** On a schedule. With forEach, actions run for every task matching the conditions. */
  | { type: "recurring"; every: "day" | "weekday" | "week" | "month"; weekday?: number; monthDay?: number; forEach: boolean; tz?: string }
  /** Run by clicking "Run now". */
  | { type: "manual"; forEach: boolean; tz?: string };

export type TriggerType = AutomationTrigger["type"];

/* --------------------------------------------------------------- Conditions */

/** Same shape as a board filter rule, plus pseudo fields (group, task type). */
export type ConditionRule = { id: string; columnId: string; op: string; value: string[] | string | number | null };
export type ConditionGroup = { id: string; match: "all" | "any"; rules: ConditionRule[] };
/** Groups are combined with `match`; rules inside a group with the group's own `match`. */
export type AutomationConditions = { match: "all" | "any"; groups: ConditionGroup[] };

/* ------------------------------------------------------------------ Actions */

/** What value a "set value" action writes. */
export type ValueSpec =
  | { kind: "value"; value: string | number | string[] | null }
  /** Dates: today + days (timeline: start = today + days, lasting `span` days). */
  | { kind: "relative"; days: number; span?: number }
  /** Multi-select: add / remove options. */
  | { kind: "add" | "remove"; value: string[] }
  /** Numbers: add `by` (can be negative). */
  | { kind: "increment"; by: number };

/** Which task an action applies to. */
export type ActionTarget = "item" | "parent" | "subtasks";

export type AutomationAction = { id: string; target?: ActionTarget } & (
  | { type: "set_value"; columnId: string; spec: ValueSpec }
  | { type: "clear_value"; columnId: string }
  | { type: "move_to_group"; groupId: string }
  /** Create a group (reusing one with the same name) and optionally move the task into it. */
  | { type: "create_group"; title: string; color?: string; position?: "top" | "bottom"; moveItem?: boolean }
  /** Create a new task; "__same" puts it in the triggering task's group. */
  | { type: "create_item"; groupId: string; name: string; copyValues?: boolean }
  | { type: "create_subtasks"; names: string[] }
  | { type: "duplicate_item"; groupId?: string | null; withSubtasks?: boolean }
  | { type: "rename_item"; name: string }
  | { type: "archive_item" }
  | { type: "delete_item" }
  | { type: "add_update"; body: string }
  /** to: "__actor", "col:<personColumnId>" or a member id. */
  | { type: "notify"; to: string; body: string }
);

export type ActionType = AutomationAction["type"];
export type AutomationActions = AutomationAction[];

export type Automation = {
  id: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationConditions;
  actions: AutomationActions;
};

export type AutomationWithStats = Automation & { runs: number; lastRunAt: string | null; lastError: string | null };

export type AutomationRunRow = {
  id: string;
  status: "ok" | "error" | "skipped";
  message: string;
  itemName: string | null;
  createdAt: string;
};

/** Returned by mutations that can fire automations; the client refreshes when something ran. */
export type AutomationResult = { ran: string[] } | void;

/* ----------------------------------------------------------------- Helpers */

export const ACTOR = "__actor";
export const SAME_GROUP = "__same";

/** Triggers that run without a specific task unless forEach is set. */
export const isScheduled = (t: AutomationTrigger) => t.type === "date_arrives" || t.type === "recurring";

/** True when the automation's actions run against a task. */
export const hasItemContext = (t: AutomationTrigger) => !((t.type === "recurring" || t.type === "manual") && !t.forEach);

/** Actions that need a task to act on. */
export const ITEM_ACTIONS: ActionType[] = [
  "set_value",
  "clear_value",
  "move_to_group",
  "create_subtasks",
  "duplicate_item",
  "rename_item",
  "archive_item",
  "delete_item",
  "add_update",
];

export const emptyConditions = (): AutomationConditions => ({ match: "all", groups: [] });

/** Fill in {name}, {group}, {date}, {weekday}, {week}, {month}, {year}, {actor}. */
export function renderTemplate(
  tpl: string,
  ctx: { name?: string; group?: string; actor?: string; today: string },
) {
  const d = new Date(`${ctx.today}T12:00:00Z`);
  const week = isoWeek(d);
  const vars: Record<string, string> = {
    name: ctx.name ?? "",
    group: ctx.group ?? "",
    actor: ctx.actor ?? "",
    date: ctx.today,
    weekday: d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }),
    week: String(week),
    month: d.toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }),
    year: String(d.getUTCFullYear()),
  };
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 864e5 + 1) / 7);
}

export const TEMPLATE_HINT = "Use {name}, {group}, {date}, {weekday}, {week}, {month}, {year} or {actor}";
