"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Check, CircleCheckBig, CornerDownRight, Eye, EyeOff, ListTree, Search, UserRound } from "lucide-react";
import * as A from "@/app/actions";
import { doneKeyOf, findLabel, labelsOf } from "@/lib/constants";
import { daysBetween, fromISO, toISO } from "@/lib/dates";
import type { OpenTask } from "@/lib/types";
import { Avatar } from "./Avatar";
import { BoardIcon } from "./BoardIcon";
import { LabelIcon } from "./board/icons";
import { Select } from "./board/ui";

type SortKey = "due" | "board" | "status" | "priority" | "owner" | "name" | "created";
type GroupKey = "none" | "board" | "due" | "status";
type Prefs = { sort: SortKey; dir: "asc" | "desc"; group: GroupKey; mine: boolean; showDone: boolean; subtasks: boolean };

const SORTS: { key: SortKey; label: string }[] = [
  { key: "due", label: "Due date" },
  { key: "board", label: "Board" },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority" },
  { key: "owner", label: "Owner" },
  { key: "name", label: "Name" },
  { key: "created", label: "Date created" },
];
const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "none", label: "No grouping" },
  { key: "board", label: "Group by board" },
  { key: "due", label: "Group by due date" },
  { key: "status", label: "Group by status" },
];
const DEFAULTS: Prefs = { sort: "due", dir: "asc", group: "none", mine: false, showDone: false, subtasks: true };
const PREFS = "ct:open-tasks";

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => fromISO(iso).toLocaleDateString(undefined, o);
const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** Place of a label in its column's list (status/priority order); unknown values go last. */
function rank(col: OpenTask["statusColumn"], key: string | null) {
  if (!col || !key) return Infinity;
  const i = labelsOf(col).findIndex((l) => l.key === key);
  return i < 0 ? Infinity : i;
}

function compare(a: OpenTask, b: OpenTask, key: SortKey): number {
  // Empty values always sink to the bottom, whatever the direction (handled by the caller).
  switch (key) {
    case "due":
      return (a.due ?? "").localeCompare(b.due ?? "");
    case "board":
      return collator.compare(a.boardName, b.boardName);
    case "status":
      return rank(a.statusColumn, a.status) - rank(b.statusColumn, b.status);
    case "priority":
      return rank(a.priorityColumn, a.priority) - rank(b.priorityColumn, b.priority);
    case "owner":
      return collator.compare(a.owner?.name ?? a.owner?.email ?? "", b.owner?.name ?? b.owner?.email ?? "");
    case "name":
      return collator.compare(a.name, b.name);
    case "created":
      return a.createdAt.localeCompare(b.createdAt);
  }
}

function isEmpty(t: OpenTask, key: SortKey) {
  if (key === "due") return !t.due;
  if (key === "status") return rank(t.statusColumn, t.status) === Infinity;
  if (key === "priority") return rank(t.priorityColumn, t.priority) === Infinity;
  if (key === "owner") return !t.owner;
  return false;
}

function dueBucket(t: OpenTask, today: string) {
  if (!t.due) return { key: "5", label: "No due date" };
  const d = daysBetween(today, t.due);
  if (d < 0) return { key: "0", label: "Overdue" };
  if (d === 0) return { key: "1", label: "Today" };
  if (d <= 7) return { key: "2", label: "Next 7 days" };
  if (d <= 31) return { key: "3", label: "Later this month" };
  return { key: "4", label: "Later" };
}

export function OpenTasksView({ initial, me }: { initial: OpenTask[]; me: string }) {
  const [tasks, setTasks] = useState(initial);
  const [today, setToday] = useState<string | null>(null);
  const [p, setP] = useState<Prefs>(DEFAULTS);
  const [query, setQuery] = useState("");

  // "today" depends on the viewer's clock, so it is set after mount (avoids a server/client mismatch).
  useEffect(() => {
    setToday(toISO(new Date()));
    try {
      setP({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") });
    } catch {}
  }, []);
  useEffect(() => setTasks(initial), [initial]);
  const set = (patch: Partial<Prefs>) =>
    setP((cur) => {
      const next = { ...cur, ...patch };
      try {
        localStorage.setItem(PREFS, JSON.stringify(next));
      } catch {}
      return next;
    });

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tasks.filter(
      (t) =>
        (p.showDone || !t.done) &&
        (!p.mine || t.owner?.id === me) &&
        (p.subtasks || !t.parentName) &&
        (!q || t.name.toLowerCase().includes(q) || t.boardName.toLowerCase().includes(q) || (t.parentName ?? "").toLowerCase().includes(q)),
    );
    const sign = p.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const ea = isEmpty(a, p.sort);
      const eb = isEmpty(b, p.sort);
      if (ea !== eb) return ea ? 1 : -1;
      return sign * compare(a, b, p.sort) || (a.due ?? "~").localeCompare(b.due ?? "~") || collator.compare(a.name, b.name);
    });
  }, [tasks, p, query, me]);

  const sections = useMemo(() => {
    if (p.group === "none" || !today) return [{ key: "all", label: "", items: visible }];
    const map = new Map<string, { key: string; label: string; icon?: string; items: OpenTask[] }>();
    for (const t of visible) {
      let k: { key: string; label: string; icon?: string };
      if (p.group === "board") k = { key: t.boardName + t.boardId, label: t.boardName, icon: t.boardIcon };
      else if (p.group === "due") k = dueBucket(t, today);
      else {
        const l = t.statusColumn ? findLabel(t.statusColumn, t.status) : undefined;
        k = { key: l?.label ?? "~", label: l?.label ?? "No status" };
      }
      if (!map.has(k.key)) map.set(k.key, { ...k, items: [] });
      map.get(k.key)!.items.push(t);
    }
    return [...map.values()].sort((a, b) => collator.compare(a.key, b.key));
  }, [visible, p.group, today]);

  const toggleDone = async (t: OpenTask) => {
    if (!t.statusColumn) return;
    const doneKey = doneKeyOf(t.statusColumn);
    if (!doneKey) return;
    const next = t.done ? null : doneKey;
    const prev = tasks;
    setTasks((list) => list.map((x) => (x.id === t.id ? { ...x, done: !t.done, status: next } : x)));
    try {
      await A.setItemValue(t.id, t.statusColumn.id, next);
    } catch {
      setTasks(prev);
    }
  };

  if (!today) return <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6"><div className="h-10 w-72 animate-pulse rounded-xl bg-surface-2" /></div>;

  const openCount = tasks.filter((t) => !t.done && (p.subtasks || !t.parentName)).length;
  const overdue = visible.filter((t) => !t.done && t.due && t.due < today).length;

  return (
    <div className="mx-auto max-w-4xl px-4 pb-24 pt-5 sm:px-6 lg:pt-7">
      <p className="text-[13.5px] text-ink-3">
        {openCount} open {openCount === 1 ? "task" : "tasks"} across your boards
        {overdue > 0 && <span className="text-danger"> · {overdue} overdue</span>}
      </p>

      {/* Controls */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 basis-56 items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-accent">
          <Search size={15} className="shrink-0 text-ink-3" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks or boards" aria-label="Search tasks" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
        </label>
        <div className="flex items-center gap-1">
          <Select aria-label="Sort by" value={p.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} className="h-10 rounded-xl border border-line bg-surface px-3 text-[13.5px] font-medium">
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                Sort: {s.label}
              </option>
            ))}
          </Select>
          <button
            aria-label={p.dir === "asc" ? "Ascending, switch to descending" : "Descending, switch to ascending"}
            title={p.dir === "asc" ? "Ascending" : "Descending"}
            onClick={() => set({ dir: p.dir === "asc" ? "desc" : "asc" })}
            className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-ink-2 hover:text-ink"
          >
            {p.dir === "asc" ? <ArrowUpNarrowWide size={16} /> : <ArrowDownWideNarrow size={16} />}
          </button>
        </div>
        <Select aria-label="Group" value={p.group} onChange={(e) => set({ group: e.target.value as GroupKey })} className="h-10 rounded-xl border border-line bg-surface px-3 text-[13.5px] font-medium">
          {GROUPS.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </Select>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Chip on={p.mine} onClick={() => set({ mine: !p.mine })} icon={<UserRound size={14} />} label="Only mine" />
        <Chip on={p.subtasks} onClick={() => set({ subtasks: !p.subtasks })} icon={<ListTree size={14} />} label="Subtasks" />
        <Chip on={p.showDone} onClick={() => set({ showDone: !p.showDone })} icon={p.showDone ? <Eye size={14} /> : <EyeOff size={14} />} label="Completed" />
      </div>

      {visible.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-line-2 p-10 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-accent/10 text-accent">
            <CircleCheckBig size={22} />
          </span>
          <p className="mt-3 font-semibold">{tasks.length === 0 ? "No tasks yet" : "Nothing open here"}</p>
          <p className="mt-1 text-sm text-ink-3">{query ? "Try another search." : p.mine ? "Try turning off “Only mine”." : "Enjoy the breathing room."}</p>
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {sections.map((s) => (
            <section key={s.key}>
              {s.label && (
                <h3 className={`mb-1.5 flex items-center gap-2 px-1 text-[14px] font-semibold ${s.label === "Overdue" ? "text-danger" : ""}`}>
                  {s.icon && <BoardIcon icon={s.icon} size={15} className="text-ink-3" />}
                  {s.label}
                  <span className="ml-auto text-[12px] font-normal tabular-nums text-ink-3">{s.items.length}</span>
                </h3>
              )}
              <ul className="space-y-0.5 rounded-2xl border border-line bg-surface p-1.5 shadow-card">
                {s.items.map((t) => (
                  <Row key={t.id} t={t} today={today} onToggle={toggleDone} hideBoard={p.group === "board"} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[13px] font-medium transition ${
        on ? "border-accent/50 bg-accent/10 text-accent" : "border-line bg-surface text-ink-2 hover:text-ink"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function Pill({ col, value, type }: { col: OpenTask["statusColumn"]; value: string | null; type: "status" | "priority" }) {
  const l = col ? findLabel(col, value) : null;
  if (!l) return null;
  return (
    <span style={{ ["--c" as string]: l.color }} className="tint inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11.5px] font-medium">
      <LabelIcon type={type} labelKey={l.key} done={l.done} size={12} />
      {l.label}
    </span>
  );
}

function Row({ t, today, onToggle, hideBoard }: { t: OpenTask; today: string; onToggle: (t: OpenTask) => void; hideBoard: boolean }) {
  const canCheck = Boolean(t.statusColumn && doneKeyOf(t.statusColumn));
  const diff = t.due ? daysBetween(today, t.due) : null;
  const late = !t.done && diff !== null && diff < 0;
  const dueText = diff === null ? null : diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : late ? `${-diff}d late` : fmt(t.due!, { day: "numeric", month: "short" });

  return (
    <li className="group flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-surface-2/70">
      <button
        disabled={!canCheck}
        onClick={() => onToggle(t)}
        aria-label={t.done ? `Mark ${t.name} as not done` : `Mark ${t.name} as done`}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-[1.5px] transition disabled:opacity-40 ${
          t.done ? "border-success bg-success text-white" : "border-line-2 hover:border-success"
        }`}
      >
        {t.done && <Check size={12} strokeWidth={3} />}
      </button>
      <Link href={`/b/${t.boardId}?item=${t.id}`} className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
        <span className="min-w-0 flex-1">
          {t.parentName && (
            <span className="flex items-center gap-1 truncate text-[11.5px] text-ink-3">
              <CornerDownRight size={11} /> {t.parentName}
            </span>
          )}
          <span className={`block truncate text-[14.5px] font-medium ${t.done ? "text-ink-3 line-through" : ""}`}>{t.name}</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-ink-3">
            {!hideBoard && (
              <>
                <BoardIcon icon={t.boardIcon} size={12} className="shrink-0" />
                <span className="truncate font-medium text-ink-2">{t.boardName}</span>
                <span aria-hidden>·</span>
              </>
            )}
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.groupColor }} />
            <span className="truncate">{t.groupTitle}</span>
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Pill col={t.statusColumn} value={t.status} type="status" />
          <Pill col={t.priorityColumn} value={t.priority} type="priority" />
        </span>
      </Link>
      {dueText ? (
        <span className={`w-[68px] shrink-0 rounded-md px-1.5 py-0.5 text-right text-[12px] font-medium tabular-nums ${late ? "bg-danger/10 text-danger" : diff === 0 ? "bg-accent/10 text-accent" : "text-ink-3"}`}>{dueText}</span>
      ) : (
        <span className="hidden w-[68px] shrink-0 sm:block" />
      )}
      {t.owner ? <Avatar name={t.owner.name} email={t.owner.email} image={t.owner.image} size={24} /> : <span className="hidden w-6 sm:block" />}
    </li>
  );
}
