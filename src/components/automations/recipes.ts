import {
  AlarmClock,
  Archive,
  BellRing,
  CalendarPlus,
  CheckCheck,
  FolderInput,
  ListChecks,
  ListTree,
  MessageSquare,
  OctagonAlert,
  Repeat,
  UserRoundCheck,
} from "lucide-react";
import { doneKeyOf, labelsOf } from "@/lib/constants";
import type { BoardData, Column } from "@/lib/types";
import { ACTOR, SAME_GROUP, emptyConditions, type Automation, type AutomationAction } from "@/lib/automation/types";

const uid = () => crypto.randomUUID();
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const first = (d: BoardData, type: Column["type"]) => d.columns.find((c) => c.type === type);
const labelKey = (c: Column | undefined, ...keys: string[]) => {
  if (!c) return null;
  const labels = labelsOf(c);
  return labels.find((l) => keys.includes(l.key))?.key ?? labels.find((l) => keys.some((k) => l.label.toLowerCase().includes(k)))?.key ?? null;
};
type NoId<T> = T extends unknown ? Omit<T, "id"> : never;
const act = (a: NoId<AutomationAction>) => ({ id: uid(), target: "item", ...a }) as AutomationAction;
const notDone = (status: Column) => ({
  match: "all" as const,
  groups: [{ id: uid(), match: "all" as const, rules: [{ id: uid(), columnId: status.id, op: "none", value: [doneKeyOf(status) ?? "done"] }] }],
});

export type Recipe = {
  id: string;
  title: string;
  blurb: string;
  icon: typeof Repeat;
  /** Returns null with a reason when the board lacks a needed column. */
  build: (d: BoardData) => Automation | string;
};

const base = (name: string): Pick<Automation, "id" | "name" | "enabled" | "conditions"> => ({ id: "", name, enabled: true, conditions: emptyConditions() });

export const RECIPES: Recipe[] = [
  {
    id: "done-to-group",
    title: "File finished work",
    blurb: "When a task is completed, move it to a “Done” group (created if needed).",
    icon: FolderInput,
    build: (d) => {
      const s = first(d, "status");
      if (!s) return "Needs a Status column";
      return {
        ...base("Move completed tasks to Done"),
        trigger: { type: "column_changed", columnId: s.id, to: doneKeyOf(s) ?? "done" },
        actions: [act({ type: "create_group", title: "Done", position: "bottom", moveItem: true })],
      };
    },
  },
  {
    id: "assign-creator",
    title: "Assign new tasks to their creator",
    blurb: "Whoever creates a task becomes its owner.",
    icon: UserRoundCheck,
    build: (d) => {
      const p = first(d, "person");
      if (!p) return "Needs a Person column";
      return {
        ...base("Assign new tasks to their creator"),
        trigger: { type: "item_created" },
        actions: [act({ type: "set_value", columnId: p.id, spec: { kind: "value", value: ACTOR } })],
      };
    },
  },
  {
    id: "overdue-escalate",
    title: "Escalate tasks that are due",
    blurb: "On the due date, if the task isn't done, make it urgent and notify the owner.",
    icon: AlarmClock,
    build: (d) => {
      const date = first(d, "date") ?? first(d, "timeline");
      const s = first(d, "status");
      const pr = first(d, "priority");
      const p = first(d, "person");
      if (!date) return "Needs a Date column";
      const actions: AutomationAction[] = [];
      if (pr) actions.push(act({ type: "set_value", columnId: pr.id, spec: { kind: "value", value: labelKey(pr, "critical", "urgent") ?? labelsOf(pr)[0]?.key ?? null } }));
      if (p) actions.push(act({ type: "notify", to: `col:${p.id}`, body: "“{name}” is due today" }));
      if (!actions.length) return "Needs a Priority or Person column";
      return {
        ...base("Escalate tasks on their due date"),
        trigger: { type: "date_arrives", columnId: date.id, offset: 0, tz: tz() },
        conditions: s ? notDone(s) : emptyConditions(),
        actions,
      };
    },
  },
  {
    id: "remind-before",
    title: "Remind two days before the deadline",
    blurb: "Notify the owner when a deadline is two days away.",
    icon: BellRing,
    build: (d) => {
      const date = first(d, "date") ?? first(d, "timeline");
      const p = first(d, "person");
      const s = first(d, "status");
      if (!date || !p) return "Needs Date and Person columns";
      return {
        ...base("Deadline reminder"),
        trigger: { type: "date_arrives", columnId: date.id, offset: -2, tz: tz() },
        conditions: s ? notDone(s) : emptyConditions(),
        actions: [act({ type: "notify", to: `col:${p.id}`, body: "Reminder: “{name}” is due in 2 days" })],
      };
    },
  },
  {
    id: "subtasks-complete-parent",
    title: "Complete a task when its subtasks are done",
    blurb: "When every subtask is done, mark the parent task done too.",
    icon: CheckCheck,
    build: (d) => {
      const s = first(d, "status");
      if (!s) return "Needs a Status column";
      return {
        ...base("Finish parent when all subtasks are done"),
        trigger: { type: "all_subtasks_done" },
        actions: [act({ type: "set_value", columnId: s.id, spec: { kind: "value", value: doneKeyOf(s) ?? "done" } })],
      };
    },
  },
  {
    id: "parent-closes-subtasks",
    title: "Close subtasks with their parent",
    blurb: "When a task is completed, mark all of its subtasks done.",
    icon: ListTree,
    build: (d) => {
      const s = first(d, "status");
      if (!s) return "Needs a Status column";
      const done = doneKeyOf(s) ?? "done";
      return {
        ...base("Complete subtasks with their parent"),
        trigger: { type: "column_changed", columnId: s.id, to: done },
        actions: [{ ...act({ type: "set_value", columnId: s.id, spec: { kind: "value", value: done } }), target: "subtasks" }],
      };
    },
  },
  {
    id: "stuck-alert",
    title: "Flag stuck work",
    blurb: "When a task becomes Stuck, raise its priority and notify the owner.",
    icon: OctagonAlert,
    build: (d) => {
      const s = first(d, "status");
      const pr = first(d, "priority");
      const p = first(d, "person");
      const stuck = labelKey(s, "stuck", "blocked");
      if (!s || !stuck) return "Needs a Status column with a Stuck label";
      const actions: AutomationAction[] = [];
      if (pr) actions.push(act({ type: "set_value", columnId: pr.id, spec: { kind: "value", value: labelKey(pr, "high") ?? labelsOf(pr)[0]?.key ?? null } }));
      if (p) actions.push(act({ type: "notify", to: `col:${p.id}`, body: "“{name}” is stuck — can you help unblock it?" }));
      if (!actions.length) return "Needs a Priority or Person column";
      return { ...base("Flag stuck tasks"), trigger: { type: "column_changed", columnId: s.id, to: stuck }, actions };
    },
  },
  {
    id: "start-sets-due",
    title: "Set a due date when work starts",
    blurb: "When a task moves to In progress and has no due date, give it one a week out.",
    icon: CalendarPlus,
    build: (d) => {
      const s = first(d, "status");
      const date = first(d, "date");
      const working = labelKey(s, "working", "progress");
      if (!s || !date || !working) return "Needs Status (with In progress) and Date columns";
      return {
        ...base("Due date when work starts"),
        trigger: { type: "column_changed", columnId: s.id, to: working },
        conditions: { match: "all", groups: [{ id: uid(), match: "all", rules: [{ id: uid(), columnId: date.id, op: "empty", value: "" }] }] },
        actions: [act({ type: "set_value", columnId: date.id, spec: { kind: "relative", days: 7 } })],
      };
    },
  },
  {
    id: "checklist",
    title: "Add a checklist to new tasks",
    blurb: "Every new task in the first group gets standard subtasks.",
    icon: ListChecks,
    build: (d) => {
      const g = d.groups[0];
      if (!g) return "Needs a group";
      return {
        ...base(`Checklist for new tasks in ${g.title}`),
        trigger: { type: "item_created", groupId: g.id },
        actions: [act({ type: "create_subtasks", names: ["Define scope", "Do the work", "Review"] })],
      };
    },
  },
  {
    id: "weekly-task",
    title: "Weekly recurring task",
    blurb: "Every Monday, create a “Weekly planning” task.",
    icon: Repeat,
    build: (d) => {
      const g = d.groups[0];
      if (!g) return "Needs a group";
      return {
        ...base("Weekly planning task"),
        trigger: { type: "recurring", every: "week", weekday: 1, forEach: false, tz: tz() },
        actions: [act({ type: "create_item", groupId: g.id, name: "Weekly planning – week {week}" })],
      };
    },
  },
  {
    id: "weekly-cleanup",
    title: "Weekly clean-up",
    blurb: "Every Friday, archive tasks that are done.",
    icon: Archive,
    build: (d) => {
      const s = first(d, "status");
      if (!s) return "Needs a Status column";
      return {
        ...base("Archive done tasks every Friday"),
        trigger: { type: "recurring", every: "week", weekday: 5, forEach: true, tz: tz() },
        conditions: {
          match: "all",
          groups: [{ id: uid(), match: "all", rules: [{ id: uid(), columnId: s.id, op: "any", value: [doneKeyOf(s) ?? "done"] }] }],
        },
        actions: [act({ type: "archive_item" })],
      };
    },
  },
  {
    id: "update-notify",
    title: "Tell the owner about new updates",
    blurb: "When someone posts an update, notify the task's owner.",
    icon: MessageSquare,
    build: (d) => {
      const p = first(d, "person");
      if (!p) return "Needs a Person column";
      return {
        ...base("Notify owner about updates"),
        trigger: { type: "comment_added" },
        actions: [act({ type: "notify", to: `col:${p.id}`, body: "{actor} posted an update on “{name}”" })],
      };
    },
  },
];

export const blankAutomation = (d: BoardData): Automation => ({
  id: "",
  name: "",
  enabled: true,
  trigger: first(d, "status") ? { type: "column_changed", columnId: first(d, "status")!.id, to: null } : { type: "item_created" },
  conditions: emptyConditions(),
  actions: [],
});

export { SAME_GROUP };
