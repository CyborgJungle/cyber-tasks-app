"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleAlert,
  CircleCheck,
  Copy,
  LayoutTemplate,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import * as A from "@/app/actions";
import { GROUP_COLORS, MAX_RATING, labelsOf } from "@/lib/constants";
import type { BoardData, Column } from "@/lib/types";
import {
  ACTOR,
  ITEM_ACTIONS,
  SAME_GROUP,
  TEMPLATE_HINT,
  hasItemContext,
  type ActionTarget,
  type ActionType,
  type Automation,
  type AutomationAction,
  type AutomationConditions,
  type AutomationRunRow,
  type AutomationTrigger,
  type AutomationWithStats,
  type TriggerType,
  type ValueSpec,
} from "@/lib/automation/types";
import { RuleEditor, selectCls } from "../board/FilterSort";
import { defaultRule, fieldsFor } from "../board/query";
import { Select, Sheet } from "../board/ui";
import type { BoardStore } from "../board/useBoard";
import { WEEKDAYS, describe, suggestName } from "./describe";
import { RECIPES, blankAutomation } from "./recipes";

const uid = () => crypto.randomUUID();
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const inputCls = `${selectCls} w-full`;

type Mode = { kind: "list" } | { kind: "recipes" } | { kind: "edit"; draft: Automation };

export function AutomationsPanel({ store, onClose }: { store: BoardStore; onClose: () => void }) {
  const boardId = store.data.board.id;
  const [list, setList] = useState<AutomationWithStats[] | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "list" });

  const load = useCallback(async () => {
    const l = await A.listAutomations(boardId);
    setList(l);
    store.setAutomationCount(l.filter((a) => a.enabled).length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  useEffect(() => {
    load().catch(() => setList([]));
  }, [load]);

  const title = mode.kind === "edit" ? (mode.draft.id ? "Edit automation" : "New automation") : mode.kind === "recipes" ? "Start from a template" : "Automations";

  return (
    <Sheet side onClose={onClose} label="Automations">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3.5 md:px-5">
        {mode.kind !== "list" ? (
          <button aria-label="Back" onClick={() => setMode({ kind: "list" })} className="grid h-9 w-9 place-items-center rounded-full text-ink-2 hover:bg-surface-2">
            <ArrowLeft size={18} />
          </button>
        ) : (
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/12 text-accent">
            <Zap size={18} />
          </span>
        )}
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        <button aria-label="Close" onClick={onClose} className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink">
          <X size={18} />
        </button>
      </div>

      {mode.kind === "list" && (
        <ListView
          store={store}
          list={list}
          reload={load}
          onNew={() => setMode({ kind: "recipes" })}
          onEdit={(a) => setMode({ kind: "edit", draft: structuredClone(a) })}
        />
      )}
      {mode.kind === "recipes" && <RecipeView data={store.data} onPick={(draft) => setMode({ kind: "edit", draft })} />}
      {mode.kind === "edit" && (
        <Editor
          key={mode.draft.id || "new"}
          store={store}
          initial={mode.draft}
          onCancel={() => setMode({ kind: "list" })}
          onSaved={async () => {
            await load();
            setMode({ kind: "list" });
          }}
        />
      )}
    </Sheet>
  );
}

/* =================================================================== List */

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition ${on ? "bg-accent" : "bg-surface-3"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-card transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
    </button>
  );
}

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function Sentence({ data, a }: { data: BoardData; a: Automation }) {
  const d = describe(data, a);
  const kw = "mr-1 inline-flex h-5 items-center rounded px-1.5 text-[10.5px] font-bold uppercase tracking-wide align-[1px]";
  return (
    <p className="text-[13.5px] leading-relaxed text-ink-2">
      <span className={`${kw} bg-accent/12 text-accent`}>When</span>
      {d.when}
      {d.cond && (
        <>
          {" "}
          <span className={`${kw} bg-highlight text-on-highlight`}>If</span>
          {d.cond}
        </>
      )}{" "}
      <span className={`${kw} bg-ink/8 text-ink`}>Then</span>
      {d.then.join(", then ") || "…"}
    </p>
  );
}

function ListView({
  store,
  list,
  reload,
  onNew,
  onEdit,
}: {
  store: BoardStore;
  list: AutomationWithStats[] | null;
  reload: () => Promise<void>;
  onNew: () => void;
  onEdit: (a: Automation) => void;
}) {
  const boardId = store.data.board.id;
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (list === null) return <p className="p-6 text-sm text-ink-3">Loading…</p>;

  if (list.length === 0)
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/12 text-accent">
          <Sparkles size={26} />
        </span>
        <h3 className="mt-4 text-[17px] font-semibold">Let the board do the busywork</h3>
        <p className="mt-1 max-w-sm text-sm text-ink-2">
          Build rules like <em>when Status changes to Done and Priority is Urgent, move the task to Shipped and notify the owner</em>.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button onClick={onNew} className="flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-on-accent shadow-card hover:bg-accent-hover">
            <LayoutTemplate size={16} /> Browse templates
          </button>
          <button
            onClick={() => onEdit(blankAutomation(store.data))}
            className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium shadow-card hover:bg-surface-2"
          >
            <Plus size={16} /> Start from scratch
          </button>
        </div>
      </div>
    );

  const toggle = async (a: AutomationWithStats, on: boolean) => {
    setBusy(a.id);
    await A.setAutomationEnabled(boardId, a.id, on);
    await reload();
    setBusy(null);
  };
  const runNow = async (a: AutomationWithStats) => {
    setBusy(a.id);
    try {
      const res = await A.runAutomationNow(boardId, a.id);
      store.notify(res.count ? `⚡ Ran for ${res.count} task${res.count === 1 ? "" : "s"}` : "Nothing matched the conditions.");
      await store.refresh();
      await reload();
    } finally {
      setBusy(null);
    }
  };
  const duplicate = async (a: AutomationWithStats) => {
    await A.saveAutomation(boardId, { ...a, id: "", name: `${a.name} (copy)`, enabled: false });
    await reload();
  };
  const remove = async (a: AutomationWithStats) => {
    if (confirm !== a.id) return setConfirm(a.id);
    await A.deleteAutomation(boardId, a.id);
    await reload();
  };

  return (
    <div className="thin-scrollbar flex-1 overflow-y-auto p-4 md:p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] text-ink-3">
          {list.filter((a) => a.enabled).length} of {list.length} active
        </p>
        <button onClick={onNew} className="flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-medium text-on-accent shadow-card hover:bg-accent-hover">
          <Plus size={16} /> New automation
        </button>
      </div>
      <ul className="space-y-3">
        {list.map((a) => (
          <li key={a.id} className={`rounded-2xl border border-line bg-surface p-4 shadow-card transition ${a.enabled ? "" : "opacity-65"}`}>
            <div className="flex items-start gap-3">
              <button onClick={() => onEdit(a)} className="min-w-0 flex-1 text-left">
                <p className="truncate text-[15px] font-semibold">{a.name}</p>
              </button>
              <Switch on={a.enabled} onChange={(v) => toggle(a, v)} label={a.enabled ? `Turn off ${a.name}` : `Turn on ${a.name}`} />
            </div>
            <div className="mt-2">
              <Sentence data={store.data} a={a} />
            </div>
            {a.lastError && (
              <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-danger/8 px-2.5 py-1.5 text-[12.5px] text-danger">
                <CircleAlert size={14} className="mt-0.5 shrink-0" /> Last run failed: {a.lastError}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-line pt-3">
              <span className="mr-auto text-xs text-ink-3">
                {a.runs ? `Ran ${a.runs} time${a.runs === 1 ? "" : "s"}` : "Hasn't run yet"}
                {a.lastRunAt ? ` · last ${ago(a.lastRunAt)}` : ""}
              </span>
              {a.trigger.type === "manual" && (
                <button
                  disabled={busy === a.id || !a.enabled}
                  onClick={() => runNow(a)}
                  className="flex h-8 items-center gap-1.5 rounded-lg bg-accent/10 px-2.5 text-[13px] font-medium text-accent hover:bg-accent/15 disabled:opacity-50"
                >
                  <Play size={13} /> Run now
                </button>
              )}
              <IconBtn label="Edit" onClick={() => onEdit(a)}>
                <Pencil size={14} />
              </IconBtn>
              <IconBtn label="Duplicate" onClick={() => duplicate(a)}>
                <Copy size={14} />
              </IconBtn>
              <button
                onClick={() => remove(a)}
                onBlur={() => setConfirm(null)}
                aria-label={confirm === a.id ? "Confirm delete" : `Delete ${a.name}`}
                className={`grid h-8 place-items-center rounded-lg text-[12.5px] font-medium ${confirm === a.id ? "bg-danger/12 px-2.5 text-danger" : "w-8 text-ink-3 hover:bg-surface-2 hover:text-danger"}`}
              >
                {confirm === a.id ? "Delete?" : <Trash2 size={14} />}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink">
      {children}
    </button>
  );
}

/* =================================================================== Recipes */

function RecipeView({ data, onPick }: { data: BoardData; onPick: (a: Automation) => void }) {
  return (
    <div className="thin-scrollbar flex-1 overflow-y-auto p-4 md:p-5">
      <button
        onClick={() => onPick(blankAutomation(data))}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-accent/30 bg-accent/5 p-4 text-left shadow-card transition hover:border-accent/60 hover:bg-accent/10"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent">
          <Plus size={18} />
        </span>
        <span>
          <span className="block text-[15px] font-semibold">Start from scratch</span>
          <span className="block text-[13px] text-ink-3">Pick any trigger, conditions and actions.</span>
        </span>
      </button>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {RECIPES.map((r) => {
          const built = r.build(data);
          const ok = typeof built !== "string";
          return (
            <button
              key={r.id}
              disabled={!ok}
              onClick={() => ok && onPick(built)}
              className="group flex flex-col rounded-2xl border border-line bg-surface p-3.5 text-left shadow-card transition enabled:hover:border-accent/50 enabled:hover:shadow-pop disabled:opacity-55"
            >
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/10 text-accent">
                <r.icon size={17} />
              </span>
              <span className="mt-2.5 text-[14px] font-semibold leading-snug">{r.title}</span>
              <span className="mt-1 text-[12.5px] leading-snug text-ink-3">{ok ? r.blurb : built}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* =================================================================== Editor */

const TRIGGERS: { type: TriggerType; label: string; group: string }[] = [
  { type: "item_created", label: "A task is created", group: "Task events" },
  { type: "column_changed", label: "A column changes", group: "Task events" },
  { type: "item_moved", label: "A task moves to a group", group: "Task events" },
  { type: "name_changed", label: "A task is renamed", group: "Task events" },
  { type: "comment_added", label: "An update is posted", group: "Task events" },
  { type: "subtask_created", label: "A subtask is added", group: "Subtasks" },
  { type: "all_subtasks_done", label: "All subtasks are done", group: "Subtasks" },
  { type: "date_arrives", label: "A date arrives", group: "Time" },
  { type: "recurring", label: "On a schedule", group: "Time" },
  { type: "manual", label: "I click “Run now”", group: "Manual" },
];

const ACTIONS: { type: ActionType; label: string; group: string }[] = [
  { type: "set_value", label: "Set a column value", group: "Change the task" },
  { type: "clear_value", label: "Clear a column", group: "Change the task" },
  { type: "rename_item", label: "Rename the task", group: "Change the task" },
  { type: "move_to_group", label: "Move to group", group: "Organise" },
  { type: "create_group", label: "Create a group", group: "Organise" },
  { type: "archive_item", label: "Archive the task", group: "Organise" },
  { type: "delete_item", label: "Delete the task", group: "Organise" },
  { type: "create_item", label: "Create a task", group: "Create" },
  { type: "create_subtasks", label: "Add subtasks", group: "Create" },
  { type: "duplicate_item", label: "Duplicate the task", group: "Create" },
  { type: "add_update", label: "Post an update", group: "Communicate" },
  { type: "notify", label: "Send a notification", group: "Communicate" },
];

function defaultTrigger(type: TriggerType, d: BoardData): AutomationTrigger {
  const dateCol = d.columns.find((c) => c.type === "date") ?? d.columns.find((c) => c.type === "timeline");
  switch (type) {
    case "column_changed":
      return { type, columnId: (d.columns.find((c) => c.type === "status") ?? d.columns[0])?.id ?? "", to: null };
    case "date_arrives":
      return { type, columnId: dateCol?.id ?? "", offset: 0, tz: tz() };
    case "recurring":
      return { type, every: "week", weekday: 1, forEach: false, tz: tz() };
    case "manual":
      return { type, forEach: true, tz: tz() };
    case "item_created":
    case "item_moved":
      return { type, groupId: null };
    default:
      return { type } as AutomationTrigger;
  }
}

function defaultAction(type: ActionType, d: BoardData): AutomationAction {
  const id = uid();
  const firstCol = d.columns[0]?.id ?? "";
  const person = d.columns.find((c) => c.type === "person");
  switch (type) {
    case "set_value":
      return { id, type, columnId: firstCol, spec: initialSpec(d.columns[0]) };
    case "clear_value":
      return { id, type, columnId: firstCol };
    case "move_to_group":
      return { id, type, groupId: d.groups[0]?.id ?? "" };
    case "create_group":
      return { id, type, title: "New group", position: "bottom", moveItem: true };
    case "create_item":
      return { id, type, groupId: SAME_GROUP, name: "Follow up on {name}", copyValues: false };
    case "create_subtasks":
      return { id, type, names: ["First step", "Second step"] };
    case "duplicate_item":
      return { id, type, groupId: null, withSubtasks: true };
    case "rename_item":
      return { id, type, name: "{name}" };
    case "add_update":
      return { id, type, body: "Automated update for {name}" };
    case "notify":
      return { id, type, to: person ? `col:${person.id}` : ACTOR, body: "“{name}” needs your attention" };
    default:
      return { id, type } as AutomationAction;
  }
}

function initialSpec(c?: Column): ValueSpec {
  if (!c) return { kind: "value", value: null };
  if (c.type === "date" || c.type === "timeline") return { kind: "relative", days: 0, span: 5 };
  if (c.type === "multiselect") return { kind: "add", value: [] };
  if (c.type === "person") return { kind: "value", value: ACTOR };
  if (c.type === "status" || c.type === "priority") return { kind: "value", value: labelsOf(c)[0]?.key ?? null };
  if (c.type === "rating") return { kind: "value", value: 5 };
  return { kind: "value", value: "" };
}

function Section({ tag, tone, title, children }: { tag: string; tone: string; title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="mb-3 flex items-center gap-2">
        <span className={`inline-flex h-6 items-center rounded-md px-2 text-[11px] font-bold uppercase tracking-wider ${tone}`}>{tag}</span>
        {title && <span className="text-[13px] text-ink-3">{title}</span>}
      </div>
      {children}
    </section>
  );
}
const Link = () => <div aria-hidden className="mx-7 h-4 w-px bg-line-2" />;

function Editor({ store, initial, onCancel, onSaved }: { store: BoardStore; initial: Automation; onCancel: () => void; onSaved: () => Promise<void> }) {
  const data = store.data;
  const [a, setA] = useState<Automation>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [runs, setRuns] = useState<AutomationRunRow[] | null>(null);
  const itemCtx = hasItemContext(a.trigger);

  useEffect(() => {
    if (initial.id) A.listAutomationRuns(data.board.id, initial.id).then(setRuns).catch(() => setRuns([]));
  }, [initial.id, data.board.id]);

  const set = (patch: Partial<Automation>) => setA((x) => ({ ...x, ...patch }));
  const setAction = (i: number, next: AutomationAction) => set({ actions: a.actions.map((x, j) => (j === i ? next : x)) });
  const moveAction = (i: number, d: number) => {
    const list = [...a.actions];
    const [x] = list.splice(i, 1);
    list.splice(i + d, 0, x);
    set({ actions: list });
  };

  const save = async () => {
    setError(null);
    if (!a.actions.length) return setError("Add at least one action.");
    if (!itemCtx && a.actions.some((x) => ITEM_ACTIONS.includes(x.type)))
      return setError("Some actions need a task. Turn on “for each matching task” or remove them.");
    setSaving(true);
    try {
      await A.saveAutomation(data.board.id, { ...a, name: a.name.trim() || suggestName(data, a) });
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error: /, "") : "Couldn't save the automation.");
      setSaving(false);
    }
  };

  return (
    <>
      <div className="thin-scrollbar flex-1 overflow-y-auto bg-canvas/60 p-4 md:p-5">
        <input
          value={a.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={suggestName(data, a)}
          aria-label="Automation name"
          className="mb-4 h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-[15px] font-semibold shadow-card outline-none placeholder:font-normal placeholder:text-ink-3 focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
        />

        <Section tag="When" tone="bg-accent text-on-accent" title="this happens">
          <TriggerEditor data={data} trigger={a.trigger} onChange={(trigger) => set({ trigger })} />
        </Section>
        {itemCtx && (
          <>
            <Link />
            <Section tag="If" tone="bg-highlight text-on-highlight" title="these conditions hold (optional)">
              <ConditionsEditor data={data} conditions={a.conditions} onChange={(conditions) => set({ conditions })} />
            </Section>
          </>
        )}
        <Link />
        <Section tag="Then" tone="bg-ink text-surface" title="do this, in order">
          <div className="space-y-2.5">
            {a.actions.map((act, i) => (
              <ActionCard
                key={act.id}
                index={i}
                count={a.actions.length}
                data={data}
                action={act}
                itemCtx={itemCtx}
                onChange={(next) => setAction(i, next)}
                onMove={(d) => moveAction(i, d)}
                onRemove={() => set({ actions: a.actions.filter((_, j) => j !== i) })}
              />
            ))}
            <AddAction itemCtx={itemCtx} onAdd={(type) => set({ actions: [...a.actions, defaultAction(type, data)] })} />
          </div>
        </Section>

        <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">Summary</p>
          <div className="mt-1.5">
            <Sentence data={data} a={a} />
          </div>
          {(a.trigger.type === "date_arrives" || a.trigger.type === "recurring") && (
            <p className="mt-2 text-xs text-ink-3">Time-based rules are checked when the board is opened and once a day, in your time zone ({tz()}).</p>
          )}
        </div>

        {initial.id && (
          <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">Recent activity</p>
            {runs === null ? (
              <p className="mt-2 text-sm text-ink-3">Loading…</p>
            ) : runs.length === 0 ? (
              <p className="mt-2 text-sm text-ink-3">No runs yet.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {runs.map((r) => (
                  <li key={r.id} className="flex items-start gap-2 text-[13px]">
                    {r.status === "error" ? (
                      <CircleAlert size={15} className="mt-0.5 shrink-0 text-danger" />
                    ) : (
                      <CircleCheck size={15} className="mt-0.5 shrink-0 text-success" />
                    )}
                    <span className="min-w-0 flex-1">
                      {r.itemName && <span className="font-medium">{r.itemName}: </span>}
                      <span className={r.status === "error" ? "text-danger" : "text-ink-2"}>{r.message}</span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-3">{ago(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
        {error ? <p className="mr-auto min-w-0 text-[13px] leading-snug text-danger">{error}</p> : <span className="mr-auto" />}
        <button onClick={onCancel} className="h-10 shrink-0 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink-2 shadow-card hover:bg-surface-2 hover:text-ink">
          Cancel
        </button>
        <button
          onClick={save}
          disabled={saving}
          className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-medium text-on-accent shadow-card hover:bg-accent-hover disabled:opacity-60"
        >
          <Zap size={15} /> {saving ? "Saving…" : initial.id ? "Save changes" : "Turn on"}
        </button>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Trigger */

function GroupedSelect<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { type: T; label: string; group: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className={inputCls}>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {options
            .filter((o) => o.group === g)
            .map((o) => (
              <option key={o.type} value={o.type}>
                {o.label}
              </option>
            ))}
        </optgroup>
      ))}
    </Select>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-2.5 grid grid-cols-[88px_1fr] items-center gap-2">
      <span className="text-[13px] text-ink-3">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function GroupSelect({ data, value, onChange, anyLabel, extra }: { data: BoardData; value: string | null | undefined; onChange: (v: string | null) => void; anyLabel?: string; extra?: { value: string; label: string } }) {
  return (
    <Select aria-label="Group" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={inputCls}>
      {anyLabel && <option value="">{anyLabel}</option>}
      {extra && <option value={extra.value}>{extra.label}</option>}
      {data.groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.title}
        </option>
      ))}
    </Select>
  );
}

function ColumnSelect({ columns, value, onChange }: { columns: Column[]; value: string; onChange: (id: string) => void }) {
  return (
    <Select aria-label="Column" value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      {!columns.some((c) => c.id === value) && <option value="">Choose a column…</option>}
      {columns.map((c) => (
        <option key={c.id} value={c.id}>
          {c.title}
        </option>
      ))}
    </Select>
  );
}

type Choice = { key: string; label: string; color: string };

function choicesFor(c: Column | undefined, data: BoardData): Choice[] {
  if (!c) return [];
  if (c.type === "person")
    return [{ key: ACTOR, label: "Person who triggered it", color: "#9b82f7" }, ...data.members.map((m) => ({ key: m.id, label: m.name ?? m.email, color: "#9898a2" }))];
  return labelsOf(c).map((l) => ({ key: l.key, label: l.label, color: l.color }));
}

function Chips({ choices, selected, onToggle }: { choices: Choice[]; selected: string[]; onToggle: (key: string) => void }) {
  if (!choices.length) return <p className="text-[13px] text-ink-3">No options in this column yet.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {choices.map((ch) => {
        const on = selected.includes(ch.key);
        return (
          <button
            key={ch.key}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(ch.key)}
            style={{ ["--c" as string]: ch.color }}
            className={`h-8 rounded-full px-3 text-[13px] font-medium transition ${on ? "tint shadow-[inset_0_0_0_1.5px_var(--c)]" : "border border-line bg-surface text-ink-2 hover:border-line-2 hover:text-ink"}`}
          >
            {ch.label}
          </button>
        );
      })}
    </div>
  );
}

function TriggerEditor({ data, trigger: t, onChange }: { data: BoardData; trigger: AutomationTrigger; onChange: (t: AutomationTrigger) => void }) {
  const dateCols = data.columns.filter((c) => c.type === "date" || c.type === "timeline");

  return (
    <div>
      <GroupedSelect label="Trigger" value={t.type} options={TRIGGERS} onChange={(type) => onChange(defaultTrigger(type, data))} />

      {t.type === "item_created" && (
        <>
          <Row label="In group">
            <GroupSelect data={data} value={t.groupId} onChange={(groupId) => onChange({ ...t, groupId })} anyLabel="Any group" />
          </Row>
          <label className="mt-2.5 flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={Boolean(t.includeSubtasks)} onChange={(e) => onChange({ ...t, includeSubtasks: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
            Also when a subtask is created
          </label>
        </>
      )}

      {t.type === "column_changed" &&
        (() => {
          const c = data.columns.find((x) => x.id === t.columnId);
          const choices = choicesFor(c, data).filter((ch) => ch.key !== ACTOR);
          const listType = c && ["status", "priority", "person", "multiselect"].includes(c.type);
          return (
            <>
              <Row label="Column">
                <ColumnSelect columns={data.columns} value={t.columnId} onChange={(columnId) => onChange({ type: "column_changed", columnId, to: null })} />
              </Row>
              {listType && (
                <Row label={c?.type === "multiselect" ? "Gets option" : "Changes to"}>
                  <div className="space-y-2">
                    <Chips
                      choices={[{ key: "__any", label: c?.type === "multiselect" ? "Any change" : "Any value", color: "#9898a2" }, ...choices]}
                      selected={[t.to === null || t.to === undefined ? "__any" : String(t.to)]}
                      onToggle={(k) => onChange({ ...t, to: k === "__any" ? null : k })}
                    />
                  </div>
                </Row>
              )}
              {c && (c.type === "status" || c.type === "priority") && (
                <Row label="From">
                  <Chips
                    choices={[{ key: "__any", label: "Anything", color: "#9898a2" }, ...choices]}
                    selected={[t.from ? t.from : "__any"]}
                    onToggle={(k) => onChange({ ...t, from: k === "__any" ? null : k })}
                  />
                </Row>
              )}
              {c?.type === "rating" && (
                <Row label="Changes to">
                  <Stars value={typeof t.to === "number" ? t.to : 0} onChange={(n) => onChange({ ...t, to: n || null })} allowAny />
                </Row>
              )}
              {c && !listType && c.type !== "rating" && <p className="mt-2 text-[12.5px] text-ink-3">Runs on any change to this column.</p>}
              <SubtaskToggle on={Boolean(t.includeSubtasks)} onChange={(includeSubtasks) => onChange({ ...t, includeSubtasks })} />
            </>
          );
        })()}

      {t.type === "item_moved" && (
        <Row label="To group">
          <GroupSelect data={data} value={t.groupId} onChange={(groupId) => onChange({ ...t, groupId })} anyLabel="Any group" />
        </Row>
      )}

      {t.type === "date_arrives" && (
        <>
          <Row label="Date">
            {dateCols.length ? (
              <ColumnSelect columns={dateCols} value={t.columnId} onChange={(columnId) => onChange({ ...t, columnId })} />
            ) : (
              <p className="text-[13px] text-danger">Add a Date or Timeline column first.</p>
            )}
          </Row>
          <Row label="When">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={365}
                value={Math.abs(t.offset)}
                aria-label="Days"
                onChange={(e) => {
                  const n = Math.max(0, Math.min(365, Number(e.target.value) || 0));
                  onChange({ ...t, offset: t.offset < 0 ? -n : n });
                }}
                disabled={t.offset === 0 && false}
                className={`${selectCls} w-20 tabular-nums`}
              />
              <Select
                aria-label="Before or after"
                value={t.offset < 0 ? "before" : t.offset > 0 ? "after" : "on"}
                onChange={(e) => {
                  const n = Math.abs(t.offset) || 1;
                  onChange({ ...t, offset: e.target.value === "on" ? 0 : e.target.value === "before" ? -n : n });
                }}
                className={`${selectCls} flex-1`}
              >
                <option value="on">on the day itself</option>
                <option value="before">days before</option>
                <option value="after">days after</option>
              </Select>
            </div>
          </Row>
          {dateCols.find((c) => c.id === t.columnId)?.type === "timeline" && <p className="mt-2 text-[12.5px] text-ink-3">For a timeline, its end date counts.</p>}
        </>
      )}

      {t.type === "recurring" && (
        <>
          <Row label="Repeat">
            <Select
              aria-label="Repeat"
              value={t.every}
              onChange={(e) => onChange({ ...t, every: e.target.value as typeof t.every })}
              className={inputCls}
            >
              <option value="day">Every day</option>
              <option value="weekday">Every weekday (Mon–Fri)</option>
              <option value="week">Every week</option>
              <option value="month">Every month</option>
            </Select>
          </Row>
          {t.every === "week" && (
            <Row label="On">
              <Select aria-label="Weekday" value={t.weekday ?? 1} onChange={(e) => onChange({ ...t, weekday: Number(e.target.value) })} className={inputCls}>
                {WEEKDAYS.map((w, i) => (
                  <option key={w} value={i + 1}>
                    {w}
                  </option>
                ))}
              </Select>
            </Row>
          )}
          {t.every === "month" && (
            <Row label="On day">
              <input
                type="number"
                min={1}
                max={31}
                value={t.monthDay ?? 1}
                aria-label="Day of month"
                onChange={(e) => onChange({ ...t, monthDay: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })}
                className={`${selectCls} w-24 tabular-nums`}
              />
            </Row>
          )}
          <ForEachToggle on={t.forEach} onChange={(forEach) => onChange({ ...t, forEach })} />
        </>
      )}

      {(t.type === "name_changed" || t.type === "comment_added") && (
        <SubtaskToggle on={Boolean(t.includeSubtasks)} onChange={(includeSubtasks) => onChange({ ...t, includeSubtasks })} />
      )}

      {t.type === "manual" && <ForEachToggle on={t.forEach} onChange={(forEach) => onChange({ ...t, forEach })} />}
    </div>
  );
}

function SubtaskToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-surface-2/60 px-3 py-2">
      <span className="text-[13px] text-ink-2">Also run for subtasks</span>
      <Switch on={on} onChange={onChange} label="Also run for subtasks" />
    </div>
  );
}

function ForEachToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
      {[
        { v: false, label: "Run once" },
        { v: true, label: "For each matching task" },
      ].map((o) => (
        <button
          key={String(o.v)}
          type="button"
          aria-pressed={on === o.v}
          onClick={() => onChange(o.v)}
          className={`h-8 rounded-[10px] text-[13px] font-medium ${on === o.v ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Stars({ value, onChange, allowAny = false }: { value: number; onChange: (n: number) => void; allowAny?: boolean }) {
  return (
    <div className="flex items-center gap-0.5">
      {Array.from({ length: MAX_RATING }, (_, i) => i + 1).map((n) => {
        const on = n <= value;
        return (
          <button key={n} type="button" aria-label={`${n} stars`} onClick={() => onChange(allowAny && n === value ? 0 : n)} className="p-1">
            <Star size={20} strokeWidth={1.8} style={on ? { color: "#f5a524", fill: "#f5a524" } : undefined} className={on ? "" : "text-ink-3/45"} />
          </button>
        );
      })}
      {allowAny && !value && <span className="ml-1 text-[12.5px] text-ink-3">any rating</span>}
    </div>
  );
}

/* --------------------------------------------------------------- Conditions */

function ConditionsEditor({ data, conditions: c, onChange }: { data: BoardData; conditions: AutomationConditions; onChange: (c: AutomationConditions) => void }) {
  const fields = fieldsFor(data.columns, true);
  const newRule = () => defaultRule(fields.find((f) => f.column?.type === "status") ?? fields[0]);
  const setGroup = (gid: string, patch: Partial<AutomationConditions["groups"][number]>) =>
    onChange({ ...c, groups: c.groups.map((g) => (g.id === gid ? { ...g, ...patch } : g)) });

  if (!c.groups.length)
    return (
      <button
        onClick={() => onChange({ ...c, groups: [{ id: uid(), match: "all", rules: [newRule()] }] })}
        className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-accent/10"
      >
        <Plus size={16} /> Add condition
      </button>
    );

  return (
    <div className="space-y-2">
      {c.groups.map((g, gi) => (
        <div key={g.id}>
          {gi > 0 && (
            <div className="my-2 flex items-center gap-2">
              <span className="h-px flex-1 bg-line" />
              <MatchToggle value={c.match} onChange={(match) => onChange({ ...c, match })} />
              <span className="h-px flex-1 bg-line" />
            </div>
          )}
          <div className={c.groups.length > 1 ? "rounded-2xl border border-line bg-surface-2/40 p-2.5" : ""}>
            <div className="space-y-2">
              {g.rules.map((r, ri) => (
                <RuleEditor
                  key={r.id}
                  connector={ri === 0 ? (gi === 0 ? "If" : c.match === "any" ? "Or if" : "And if") : g.match === "any" ? "Or" : "And"}
                  rule={r}
                  fields={fields}
                  columns={data.columns}
                  members={data.members}
                  groups={data.groups}
                  meLabel="Person who triggered it"
                  onChange={(patch) => setGroup(g.id, { rules: g.rules.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) })}
                  onRemove={() => {
                    const rules = g.rules.filter((x) => x.id !== r.id);
                    onChange({ ...c, groups: rules.length ? c.groups.map((x) => (x.id === g.id ? { ...x, rules } : x)) : c.groups.filter((x) => x.id !== g.id) });
                  }}
                />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                onClick={() => setGroup(g.id, { rules: [...g.rules, newRule()] })}
                className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-accent hover:bg-accent/10"
              >
                <Plus size={15} /> Condition
              </button>
              {g.rules.length > 1 && (
                <span className="flex items-center gap-1.5 text-[12.5px] text-ink-3">
                  match <MatchToggle value={g.match} onChange={(match) => setGroup(g.id, { match })} />
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
      <button
        onClick={() => onChange({ ...c, groups: [...c.groups, { id: uid(), match: "all", rules: [newRule()] }] })}
        className="flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
      >
        <Plus size={15} /> Condition group <span className="text-ink-3">({c.match === "any" ? "OR" : "AND"})</span>
      </button>
    </div>
  );
}

function MatchToggle({ value, onChange }: { value: "all" | "any"; onChange: (v: "all" | "any") => void }) {
  return (
    <span className="inline-flex rounded-lg bg-surface-2 p-0.5">
      {(["all", "any"] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={value === m}
          onClick={() => onChange(m)}
          className={`h-6 rounded-md px-2 text-[11.5px] font-bold uppercase tracking-wide ${value === m ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink"}`}
        >
          {m === "all" ? "And" : "Or"}
        </button>
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ Actions */

function AddAction({ itemCtx, onAdd }: { itemCtx: boolean; onAdd: (t: ActionType) => void }) {
  const options = ACTIONS.filter((x) => itemCtx || !ITEM_ACTIONS.includes(x.type));
  return (
    <Select
      aria-label="Add action"
      value=""
      placeholder={
        <span className="flex items-center gap-1.5">
          <Plus size={15} /> Add action
        </span>
      }
      onChange={(e) => e.target.value && onAdd(e.target.value as ActionType)}
      className="h-10 w-full rounded-xl border border-accent/25 bg-accent/8 px-3 text-sm font-medium text-accent transition hover:border-accent/50 hover:bg-accent/12"
    >
      {[...new Set(options.map((o) => o.group))].map((g) => (
        <optgroup key={g} label={g}>
          {options
            .filter((o) => o.group === g)
            .map((o) => (
              <option key={o.type} value={o.type}>
                {o.label}
              </option>
            ))}
        </optgroup>
      ))}
    </Select>
  );
}

const TARGETS: { v: ActionTarget; label: string }[] = [
  { v: "item", label: "this task" },
  { v: "parent", label: "its parent task" },
  { v: "subtasks", label: "its subtasks" },
];
const TARGETABLE: ActionType[] = ["set_value", "clear_value", "rename_item", "archive_item", "delete_item", "add_update", "move_to_group"];

function ActionCard({
  index,
  count,
  data,
  action: a,
  itemCtx,
  onChange,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  data: BoardData;
  action: AutomationAction;
  itemCtx: boolean;
  onChange: (a: AutomationAction) => void;
  onMove: (d: number) => void;
  onRemove: () => void;
}) {
  const options = ACTIONS.filter((x) => itemCtx || !ITEM_ACTIONS.includes(x.type) || x.type === a.type);
  const invalid = !itemCtx && ITEM_ACTIONS.includes(a.type);

  return (
    <div className={`rounded-xl border bg-surface-2/40 p-3 ${invalid ? "border-danger/50" : "border-line"}`}>
      <div className="flex items-center gap-1.5">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-ink text-[12px] font-bold text-surface">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <GroupedSelect label="Action" value={a.type} options={options} onChange={(type) => onChange({ ...defaultActionFor(type, data), id: a.id })} />
        </div>
        <button aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)} className="grid h-8 w-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink disabled:opacity-30">
          <ArrowUp size={14} />
        </button>
        <button aria-label="Move down" disabled={index === count - 1} onClick={() => onMove(1)} className="grid h-8 w-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink disabled:opacity-30">
          <ArrowDown size={14} />
        </button>
        <button aria-label="Remove action" onClick={onRemove} className="grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-danger">
          <X size={15} />
        </button>
      </div>
      {invalid && <p className="mt-2 text-[12.5px] text-danger">This action needs a task: choose “for each matching task” above.</p>}
      <div className="pl-7">
        <ActionFields data={data} action={a} onChange={onChange} />
        {itemCtx && TARGETABLE.includes(a.type) && (
          <Row label="Apply to">
            <Select aria-label="Apply to" value={a.target ?? "item"} onChange={(e) => onChange({ ...a, target: e.target.value as ActionTarget })} className={inputCls}>
              {TARGETS.map((t) => (
                <option key={t.v} value={t.v}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Row>
        )}
      </div>
    </div>
  );
}

const defaultActionFor = defaultAction;

function TemplateInput({ value, onChange, label, multiline = false }: { value: string; onChange: (v: string) => void; label: string; multiline?: boolean }) {
  return (
    <div>
      {multiline ? (
        <textarea
          aria-label={label}
          value={value}
          rows={2}
          onChange={(e) => onChange(e.target.value)}
          className="field-sizing-content block min-h-16 w-full resize-none rounded-lg border border-line bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
        />
      ) : (
        <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
      )}
      <p className="mt-1 text-[11.5px] text-ink-3">{TEMPLATE_HINT}</p>
    </div>
  );
}

function ActionFields({ data, action: a, onChange }: { data: BoardData; action: AutomationAction; onChange: (a: AutomationAction) => void }) {
  switch (a.type) {
    case "set_value": {
      const c = data.columns.find((x) => x.id === a.columnId);
      return (
        <>
          <Row label="Column">
            <ColumnSelect columns={data.columns} value={a.columnId} onChange={(columnId) => onChange({ ...a, columnId, spec: initialSpec(data.columns.find((x) => x.id === columnId)) })} />
          </Row>
          {c && <SpecEditor data={data} column={c} spec={a.spec} onChange={(spec) => onChange({ ...a, spec })} />}
        </>
      );
    }
    case "clear_value":
      return (
        <Row label="Column">
          <ColumnSelect columns={data.columns} value={a.columnId} onChange={(columnId) => onChange({ ...a, columnId })} />
        </Row>
      );
    case "move_to_group":
      return (
        <Row label="Group">
          <GroupSelect data={data} value={a.groupId} onChange={(groupId) => onChange({ ...a, groupId: groupId ?? "" })} />
        </Row>
      );
    case "create_group":
      return (
        <>
          <Row label="Name">
            <TemplateInput label="Group name" value={a.title} onChange={(title) => onChange({ ...a, title })} />
          </Row>
          <Row label="Colour">
            <div className="flex flex-wrap gap-1.5">
              {GROUP_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Colour ${col}`}
                  onClick={() => onChange({ ...a, color: col })}
                  style={{ background: col }}
                  className={`h-6 w-6 rounded-md ${a.color === col ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
                />
              ))}
            </div>
          </Row>
          <Row label="Position">
            <Select aria-label="Position" value={a.position ?? "bottom"} onChange={(e) => onChange({ ...a, position: e.target.value as "top" | "bottom" })} className={inputCls}>
              <option value="bottom">At the bottom of the board</option>
              <option value="top">At the top of the board</option>
            </Select>
          </Row>
          <label className="mt-2.5 flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={Boolean(a.moveItem)} onChange={(e) => onChange({ ...a, moveItem: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
            Move the task into it
          </label>
          <p className="mt-1 text-[11.5px] text-ink-3">If a group with this name exists, it&apos;s reused.</p>
        </>
      );
    case "create_item":
      return (
        <>
          <Row label="Name">
            <TemplateInput label="Task name" value={a.name} onChange={(name) => onChange({ ...a, name })} />
          </Row>
          <Row label="Group">
            <GroupSelect data={data} value={a.groupId} onChange={(groupId) => onChange({ ...a, groupId: groupId ?? SAME_GROUP })} extra={{ value: SAME_GROUP, label: "Same group as the task" }} />
          </Row>
          <label className="mt-2.5 flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={Boolean(a.copyValues)} onChange={(e) => onChange({ ...a, copyValues: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
            Copy the task&apos;s column values
          </label>
        </>
      );
    case "create_subtasks":
      return (
        <Row label="Subtasks">
          <textarea
            aria-label="Subtask names, one per line"
            value={a.names.join("\n")}
            onChange={(e) => onChange({ ...a, names: e.target.value.split("\n") })}
            rows={3}
            placeholder="One subtask per line"
            className="field-sizing-content block min-h-20 w-full resize-none rounded-lg border border-line bg-surface px-2.5 py-2 text-sm outline-none focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
          />
        </Row>
      );
    case "duplicate_item":
      return (
        <>
          <Row label="Into">
            <GroupSelect data={data} value={a.groupId} onChange={(groupId) => onChange({ ...a, groupId })} anyLabel="The same group" />
          </Row>
          <label className="mt-2.5 flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={Boolean(a.withSubtasks)} onChange={(e) => onChange({ ...a, withSubtasks: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />
            Include subtasks
          </label>
        </>
      );
    case "rename_item":
      return (
        <Row label="New name">
          <TemplateInput label="New name" value={a.name} onChange={(name) => onChange({ ...a, name })} />
        </Row>
      );
    case "archive_item":
      return <p className="mt-2 text-[12.5px] text-ink-3">The task moves to Archived tasks (board menu) and can be restored.</p>;
    case "delete_item":
      return <p className="mt-2 text-[12.5px] text-danger">The task and its subtasks are deleted permanently.</p>;
    case "add_update":
      return (
        <Row label="Message">
          <TemplateInput label="Update text" value={a.body} onChange={(body) => onChange({ ...a, body })} multiline />
        </Row>
      );
    case "notify": {
      const people = data.columns.filter((c) => c.type === "person");
      return (
        <>
          <Row label="Who">
            <Select aria-label="Who to notify" value={a.to} onChange={(e) => onChange({ ...a, to: e.target.value })} className={inputCls}>
              {people.map((p) => (
                <option key={p.id} value={`col:${p.id}`}>
                  The task&apos;s {p.title}
                </option>
              ))}
              <option value={ACTOR}>The person who triggered it</option>
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name ?? m.email}
                </option>
              ))}
            </Select>
          </Row>
          <Row label="Message">
            <TemplateInput label="Notification text" value={a.body} onChange={(body) => onChange({ ...a, body })} />
          </Row>
        </>
      );
    }
  }
}

function SpecEditor({ data, column: c, spec, onChange }: { data: BoardData; column: Column; spec: ValueSpec; onChange: (s: ValueSpec) => void }) {
  if (c.type === "date" || c.type === "timeline") {
    const days = spec.kind === "relative" ? spec.days : 0;
    const span = spec.kind === "relative" ? (spec.span ?? 5) : 5;
    return (
      <>
        <Row label="Date">
          <div className="flex items-center gap-2 text-[13px] text-ink-2">
            Today +
            <input
              type="number"
              value={days}
              aria-label="Days from today"
              onChange={(e) => onChange({ kind: "relative", days: Number(e.target.value) || 0, span })}
              className={`${selectCls} w-20 tabular-nums`}
            />
            days
          </div>
        </Row>
        {c.type === "timeline" && (
          <Row label="Lasting">
            <div className="flex items-center gap-2 text-[13px] text-ink-2">
              <input
                type="number"
                min={1}
                value={span}
                aria-label="Length in days"
                onChange={(e) => onChange({ kind: "relative", days, span: Math.max(1, Number(e.target.value) || 1) })}
                className={`${selectCls} w-20 tabular-nums`}
              />
              days
            </div>
          </Row>
        )}
      </>
    );
  }
  if (c.type === "multiselect") {
    const kind = spec.kind === "add" || spec.kind === "remove" ? spec.kind : "value";
    const vals = Array.isArray((spec as { value?: unknown }).value) ? ((spec as { value: string[] }).value) : [];
    return (
      <>
        <Row label="Mode">
          <Select
            aria-label="Mode"
            value={kind}
            onChange={(e) => onChange(e.target.value === "value" ? { kind: "value", value: vals } : { kind: e.target.value as "add" | "remove", value: vals })}
            className={inputCls}
          >
            <option value="add">Add options</option>
            <option value="remove">Remove options</option>
            <option value="value">Replace with</option>
          </Select>
        </Row>
        <Row label="Options">
          <Chips
            choices={choicesFor(c, data)}
            selected={vals}
            onToggle={(k) => {
              const next = vals.includes(k) ? vals.filter((x) => x !== k) : [...vals, k];
              onChange(kind === "value" ? { kind: "value", value: next } : { kind, value: next });
            }}
          />
        </Row>
      </>
    );
  }
  if (c.type === "number") {
    const inc = spec.kind === "increment";
    const n = inc ? spec.by : typeof (spec as { value?: unknown }).value === "number" ? (spec as { value: number }).value : 0;
    return (
      <Row label="Value">
        <div className="flex items-center gap-2">
          <Select
            aria-label="Number mode"
            value={inc ? "inc" : "set"}
            onChange={(e) => onChange(e.target.value === "inc" ? { kind: "increment", by: n || 1 } : { kind: "value", value: n })}
            className={`${selectCls} flex-1`}
          >
            <option value="set">Set to</option>
            <option value="inc">Increase by</option>
          </Select>
          <input
            type="number"
            value={n}
            aria-label="Number"
            onChange={(e) => {
              const v = Number(e.target.value) || 0;
              onChange(inc ? { kind: "increment", by: v } : { kind: "value", value: v });
            }}
            className={`${selectCls} w-24 tabular-nums`}
          />
        </div>
      </Row>
    );
  }
  const value = spec.kind === "value" ? spec.value : null;
  if (c.type === "rating")
    return (
      <Row label="Rating">
        <Stars value={typeof value === "number" ? value : 0} onChange={(n) => onChange({ kind: "value", value: n })} />
      </Row>
    );
  if (c.type === "text")
    return (
      <Row label="Text">
        <TemplateInput label="Text" value={typeof value === "string" ? value : ""} onChange={(v) => onChange({ kind: "value", value: v })} />
      </Row>
    );
  // status, priority, person: pick one
  return (
    <Row label="Value">
      <Chips choices={choicesFor(c, data)} selected={value ? [String(value)] : []} onToggle={(k) => onChange({ kind: "value", value: k })} />
    </Row>
  );
}
