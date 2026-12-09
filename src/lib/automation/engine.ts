import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { CellValue, ColumnScope } from "@/db/schema";
import { matchConditions } from "@/components/board/query";
import { GROUP_COLORS, doneKeyOf, findLabel, hasLabels, labelsOf } from "@/lib/constants";
import { addDaysISO, deadlineOf, fromISO, todayIn } from "@/lib/dates";
import { clean, sanitizeValue } from "@/lib/sanitize";
import type { Column, Group, Item } from "@/lib/types";
import { ACTOR, SAME_GROUP, renderTemplate, type Automation, type AutomationAction, type AutomationTrigger } from "./types";

const { automations, automationRuns, boards, boardMembers, columns, groups, items, itemUpdates, notifications, users } = schema;

/* ------------------------------------------------------------------ Events */

export type EngineEvent =
  | { type: "item_created"; itemId: string }
  | { type: "column_changed"; itemId: string; columnId: string; from: CellValue; to: CellValue }
  | { type: "item_moved"; itemId: string; toGroup: string }
  | { type: "name_changed"; itemId: string }
  | { type: "comment_added"; itemId: string }
  | { type: "subtask_created"; itemId: string }
  | { type: "all_subtasks_done"; itemId: string };

const MAX_DEPTH = 5;
const MAX_ACTIONS = 80;

type AutomationRow = Automation & { boardId: string; createdBy: string | null; createdAt: Date };

/** State shared by everything that happens because of one user action (or one scheduled tick). */
class Run {
  ran = new Set<string>();
  budget = MAX_ACTIONS;
  gone = new Set<string>();
  private autos?: AutomationRow[];
  private cols?: Column[];
  private grps?: Group[];
  private memberIds?: Set<string>;
  private names = new Map<string, string>();

  constructor(
    readonly db: DB,
    readonly boardId: string,
    readonly actorId: string,
  ) {}

  async automations() {
    if (!this.autos) {
      const rows = await this.db
        .select()
        .from(automations)
        .where(and(eq(automations.boardId, this.boardId), eq(automations.enabled, true)))
        .orderBy(asc(automations.createdAt));
      this.autos = rows.map(toAutomation);
    }
    return this.autos;
  }

  async columns() {
    if (!this.cols) {
      const rows = await this.db.select().from(columns).where(eq(columns.boardId, this.boardId)).orderBy(asc(columns.position));
      this.cols = rows.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        position: c.position,
        settings: c.settings ?? {},
        scope: c.scope === "subtask" ? ("subtask" as const) : ("item" as const),
      }));
    }
    return this.cols;
  }

  async groups(fresh = false) {
    if (!this.grps || fresh) {
      const rows = await this.db.select().from(groups).where(eq(groups.boardId, this.boardId)).orderBy(asc(groups.position));
      this.grps = rows.map((g) => ({ id: g.id, title: g.title, color: g.color, position: g.position }));
    }
    return this.grps;
  }

  async isMember(userId: string) {
    if (!this.memberIds) {
      const rows = await this.db.select({ id: boardMembers.userId }).from(boardMembers).where(eq(boardMembers.boardId, this.boardId));
      this.memberIds = new Set(rows.map((r) => r.id));
    }
    return this.memberIds.has(userId);
  }

  async userName(id: string) {
    if (!this.names.has(id)) {
      const [u] = await this.db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, id));
      this.names.set(id, u?.name ?? u?.email ?? "Someone");
    }
    return this.names.get(id)!;
  }
}

function toAutomation(r: typeof automations.$inferSelect): AutomationRow {
  return {
    id: r.id,
    boardId: r.boardId,
    name: r.name,
    enabled: r.enabled,
    trigger: r.trigger,
    conditions: r.conditions ?? { match: "all", groups: [] },
    actions: Array.isArray(r.actions) ? r.actions : [],
    createdBy: r.createdBy,
    createdAt: r.createdAt,
  };
}

async function loadItem(db: DB, id: string): Promise<Item | null> {
  const [r] = await db.select().from(items).where(and(eq(items.id, id), isNull(items.archivedAt)));
  return r ? toItem(r) : null;
}

const toItem = (r: typeof items.$inferSelect): Item => ({
  id: r.id,
  groupId: r.groupId,
  parentId: r.parentId ?? null,
  name: r.name,
  position: r.position,
  values: r.values ?? {},
  createdAt: new Date(r.createdAt).toISOString(),
  updates: 0,
});

const tzOf = (t: AutomationTrigger) => ("tz" in t && t.tz) || "UTC";

/* ------------------------------------------------------------------ Task ↔ subtask columns */

const scopeOf = (item: Item): ColumnScope => (item.parentId ? "subtask" : "item");

/**
 * Tasks and subtasks have separate column sets. Rules are written against task columns,
 * so map a column to its counterpart in the other set: same type and name, else the first of that type.
 */
export function counterpart(cols: Column[], colId: string, scope: ColumnScope): Column | undefined {
  const c = cols.find((x) => x.id === colId);
  if (!c || c.scope === scope) return c;
  const same = cols.filter((x) => x.scope === scope && x.type === c.type);
  return same.find((x) => x.title.trim().toLowerCase() === c.title.trim().toLowerCase()) ?? same[0];
}

/** A subtask seen through task columns, so conditions written for tasks can read it. */
function asTask(item: Item, cols: Column[]): Item {
  if (!item.parentId) return item;
  const values = { ...item.values };
  for (const c of cols) {
    if (c.scope !== "item") continue;
    const sub = counterpart(cols, c.id, "subtask");
    if (sub) values[c.id] = item.values[sub.id] ?? null;
  }
  return { ...item, values };
}

/** Translate label keys between two label columns by label name (their keys may differ). */
function mapLabels(from: Column, to: Column, v: unknown): unknown {
  if (from.id === to.id || !hasLabels(from.type) || !hasLabels(to.type)) return v;
  const one = (k: unknown) => {
    const name = findLabel(from, k)?.label.toLowerCase();
    return labelsOf(to).find((l) => l.label.toLowerCase() === name)?.key ?? (findLabel(to, k) ? k : null);
  };
  return Array.isArray(v) ? v.map(one).filter(Boolean) : v === null || v === undefined ? v : one(v);
}

/* ------------------------------------------------------------------ Public API */

/**
 * Run the automations a user action triggers. Never throws: a broken automation must not
 * break the edit that caused it. Returns the names of automations that ran.
 */
export async function fire(boardId: string, actorId: string, event: EngineEvent): Promise<string[]> {
  try {
    const db = await getDb();
    const run = new Run(db, boardId, actorId);
    if (!(await run.automations()).length) return [];
    await dispatch(run, event, new Set(), 0);
    return [...run.ran];
  } catch (e) {
    console.error("[automations] dispatch failed", e);
    return [];
  }
}

/** Run a "Run now" automation. Returns how many tasks it ran for. */
export async function runManual(automationId: string, actorId: string) {
  const db = await getDb();
  const [row] = await db.select().from(automations).where(eq(automations.id, automationId));
  if (!row) return { count: 0, ran: [] as string[] };
  const auto = toAutomation(row);
  const run = new Run(db, auto.boardId, actorId);
  let count = 0;
  const forEach = auto.trigger.type === "manual" || auto.trigger.type === "recurring" ? auto.trigger.forEach : true;
  if (forEach) {
    for (const item of await boardItems(run)) {
      if (run.budget <= 0) break;
      if (!matchConditions(item, auto.conditions, await run.columns(), actorId, todayIn(tzOf(auto.trigger)))) continue;
      await execute(run, auto, item, new Set(), 0);
      count++;
    }
  } else {
    await execute(run, auto, null, new Set(), 0);
    count = 1;
  }
  return { count, ran: [...run.ran] };
}

const lastCheck = new Map<string, number>();

/** Check date / schedule automations for a board at most every few minutes (called on board load). */
export async function maybeRunScheduled(boardId: string) {
  const now = Date.now();
  if (now - (lastCheck.get(boardId) ?? 0) < 5 * 60_000) return;
  lastCheck.set(boardId, now);
  try {
    await runScheduled(boardId);
  } catch (e) {
    console.error("[automations] scheduled check failed", e);
  }
}

/** Evaluate date-arrives and recurring automations (one board, or all boards from the daily cron). */
export async function runScheduled(boardId?: string) {
  const db = await getDb();
  const kinds = sql`${automations.trigger}->>'type' in ('date_arrives', 'recurring')`;
  const rows = await db
    .select()
    .from(automations)
    .where(boardId ? and(eq(automations.enabled, true), eq(automations.boardId, boardId), kinds) : and(eq(automations.enabled, true), kinds));
  let fired = 0;

  for (const auto of rows.map(toAutomation)) {
    const actor = auto.createdBy ?? (await ownerOf(db, auto.boardId));
    if (!actor) continue;
    const run = new Run(db, auto.boardId, actor);
    const t = auto.trigger;
    const today = todayIn(tzOf(t));
    try {
      if (t.type === "recurring") {
        if (!isDue(t, today)) continue;
        const period = `${t.every}:${today}`;
        if (t.forEach) {
          const cols = await run.columns();
          for (const item of await boardItems(run)) {
            if (run.budget <= 0) break;
            if (!matchConditions(item, auto.conditions, cols, actor, today)) continue;
            const claim = await claimRun(db, auto.id, item.id, `${period}:${item.id}`);
            if (!claim) continue;
            await execute(run, auto, item, new Set(), 0, claim);
            fired++;
          }
        } else {
          const claim = await claimRun(db, auto.id, null, period);
          if (!claim) continue;
          await execute(run, auto, null, new Set(), 0, claim);
          fired++;
        }
      } else if (t.type === "date_arrives") {
        const cols = await run.columns();
        const col = cols.find((c) => c.id === t.columnId);
        if (!col) continue;
        const created = new Date(auto.createdAt).toISOString().slice(0, 10);
        const earliest = [addDaysISO(today, -7), created].sort()[1];
        for (const item of await boardItems(run)) {
          if (run.budget <= 0) break;
          const due = deadlineOf(col.type, item.values[col.id]);
          if (!due) continue;
          const day = addDaysISO(due, Number(t.offset) || 0);
          if (day > today || day < earliest) continue;
          if (!matchConditions(item, auto.conditions, cols, actor, today)) continue;
          const claim = await claimRun(db, auto.id, item.id, `${item.id}:${due}:${t.offset}`);
          if (!claim) continue;
          await execute(run, auto, item, new Set(), 0, claim);
          fired++;
        }
      }
    } catch (e) {
      console.error("[automations] scheduled automation failed", auto.id, e);
    }
  }
  return fired;
}

/* ------------------------------------------------------------------ Internals */

async function ownerOf(db: DB, boardId: string) {
  const [b] = await db.select({ ownerId: boards.ownerId }).from(boards).where(eq(boards.id, boardId));
  return b?.ownerId ?? null;
}

/** Tasks (not subtasks) for scheduled and "Run now" automations. */
async function boardItems(run: Run) {
  const rows = await run.db
    .select()
    .from(items)
    .where(and(eq(items.boardId, run.boardId), isNull(items.archivedAt), isNull(items.parentId)))
    .orderBy(asc(items.position));
  return rows.map(toItem);
}

function isDue(t: Extract<AutomationTrigger, { type: "recurring" }>, today: string) {
  const d = fromISO(today);
  const dow = d.getDay() || 7; // 1 = Monday … 7 = Sunday
  switch (t.every) {
    case "day":
      return true;
    case "weekday":
      return dow <= 5;
    case "week":
      return dow === (t.weekday || 1);
    case "month": {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      return d.getDate() === Math.min(t.monthDay || 1, last);
    }
  }
}

/** Reserve a scheduled run so it happens once; returns the run id, or null when it already ran. */
async function claimRun(db: DB, automationId: string, itemId: string | null, key: string) {
  const [row] = await db
    .insert(automationRuns)
    .values({ automationId, itemId, status: "skipped", message: "Running…", dedupeKey: key })
    .onConflictDoNothing()
    .returning({ id: automationRuns.id });
  return row?.id ?? null;
}

function triggerMatches(t: AutomationTrigger, e: EngineEvent, item: Item, cols: Column[]) {
  if (t.type !== e.type) return false;
  // Task events ignore subtasks unless the rule opts in ("Also for subtasks").
  if (item.parentId && (t.type === "item_created" || t.type === "column_changed" || t.type === "name_changed" || t.type === "comment_added") && !t.includeSubtasks)
    return false;
  if (item.parentId && t.type === "item_moved") return false;
  switch (t.type) {
    case "item_created":
      return !t.groupId || t.groupId === item.groupId;
    case "column_changed": {
      if (e.type !== "column_changed") return false;
      if (t.columnId !== e.columnId && !(item.parentId && counterpart(cols, e.columnId, "item")?.id === t.columnId)) return false;
      if (t.from !== undefined && t.from !== null && String(e.from ?? "") !== t.from) return false;
      if (t.to === undefined || t.to === null) return true;
      if (t.to === "__empty") return e.to === null || e.to === "" || (Array.isArray(e.to) && !e.to.length);
      const col = cols.find((c) => c.id === t.columnId);
      if (col?.type === "multiselect") {
        const now = Array.isArray(e.to) ? e.to : [];
        const before = Array.isArray(e.from) ? e.from : [];
        return now.includes(String(t.to)) && !before.includes(String(t.to));
      }
      return String(e.to ?? "") === String(t.to);
    }
    case "item_moved":
      return e.type === "item_moved" && (!t.groupId || t.groupId === e.toGroup);
    default:
      return true;
  }
}

async function dispatch(run: Run, event: EngineEvent, chain: Set<string>, depth: number) {
  if (depth > MAX_DEPTH || run.budget <= 0 || run.gone.has(event.itemId)) return;
  const item = await loadItem(run.db, event.itemId);
  if (!item) return;
  const cols = await run.columns();

  for (const auto of await run.automations()) {
    if (chain.has(auto.id) || run.gone.has(item.id)) continue;
    if (!triggerMatches(auto.trigger, event, item, cols)) continue;
    const fresh = (await loadItem(run.db, item.id)) ?? item;
    if (!matchConditions(asTask(fresh, cols), auto.conditions, cols, run.actorId, todayIn(tzOf(auto.trigger)))) continue;
    await execute(run, auto, fresh, chain, depth);
  }

  // A subtask reaching "done" may complete its parent.
  if (event.type === "column_changed" && item.parentId) {
    const status = cols.find((c) => c.type === "status" && c.scope === "subtask");
    if (status && status.id === event.columnId && findLabel(status, event.to)?.done) {
      const siblings = await run.db
        .select({ values: items.values })
        .from(items)
        .where(and(eq(items.parentId, item.parentId), isNull(items.archivedAt)));
      if (siblings.every((s) => findLabel(status, (s.values ?? {})[status.id])?.done))
        await dispatch(run, { type: "all_subtasks_done", itemId: item.parentId }, chain, depth + 1);
    }
  }
}

/** Run one automation's actions in order for one task (or none), and log the outcome. */
async function execute(run: Run, auto: AutomationRow, item: Item | null, chain: Set<string>, depth: number, claimId?: string) {
  const next = new Set(chain).add(auto.id);
  const done: string[] = [];
  let status: "ok" | "error" = "ok";
  let message = "";
  try {
    for (const action of auto.actions) {
      if (run.budget <= 0) throw new Error("Stopped: too many chained actions");
      const targets = await resolveTargets(run, action, item);
      for (const t of targets) {
        if (t && run.gone.has(t.id)) continue;
        run.budget--;
        const note = await apply(run, auto, action, t, next, depth);
        if (note) done.push(note);
      }
    }
    message = done.length ? [...new Set(done)].join(" · ") : "Nothing to change";
    run.ran.add(auto.name);
  } catch (e) {
    status = "error";
    message = e instanceof Error ? e.message.slice(0, 300) : "Failed";
  }
  if (claimId) await run.db.update(automationRuns).set({ status, message }).where(eq(automationRuns.id, claimId));
  else await run.db.insert(automationRuns).values({ automationId: auto.id, itemId: item?.id ?? null, status, message });
}

async function resolveTargets(run: Run, action: AutomationAction, item: Item | null): Promise<(Item | null)[]> {
  if (!item) return [null];
  if (action.target === "parent") {
    const p = item.parentId ? await loadItem(run.db, item.parentId) : null;
    return p ? [p] : [];
  }
  if (action.target === "subtasks") {
    const rows = await run.db
      .select()
      .from(items)
      .where(and(eq(items.parentId, item.id), isNull(items.archivedAt)))
      .orderBy(asc(items.position));
    return rows.map(toItem);
  }
  return [item];
}

async function nextPosition(db: DB, where: ReturnType<typeof eq>) {
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${items.position}), -1)` }).from(items).where(where);
  return Number(max) + 1;
}

async function writeValue(run: Run, item: Item, columnId: string, raw: unknown, chain: Set<string>, depth: number) {
  const value = sanitizeValue(raw);
  const before = item.values[columnId] ?? null;
  if (JSON.stringify(before) === JSON.stringify(value)) return false;
  await run.db
    .update(items)
    .set({ values: sql`${items.values} || ${JSON.stringify({ [columnId]: value })}::jsonb`, updatedAt: new Date() })
    .where(eq(items.id, item.id));
  item.values = { ...item.values, [columnId]: value };
  await dispatch(run, { type: "column_changed", itemId: item.id, columnId, from: before, to: value }, chain, depth + 1);
  return true;
}

async function moveItem(run: Run, item: Item, groupId: string, chain: Set<string>, depth: number) {
  if (item.parentId || item.groupId === groupId) return false;
  const position = await nextPosition(run.db, eq(items.groupId, groupId));
  await run.db.update(items).set({ groupId, position, updatedAt: new Date() }).where(eq(items.id, item.id));
  await run.db.update(items).set({ groupId }).where(eq(items.parentId, item.id));
  item.groupId = groupId;
  await dispatch(run, { type: "item_moved", itemId: item.id, toGroup: groupId }, chain, depth + 1);
  return true;
}

async function insertItem(run: Run, values: { groupId: string; name: string; parentId?: string | null; values?: Item["values"] }) {
  const position = await nextPosition(run.db, values.parentId ? eq(items.parentId, values.parentId) : eq(items.groupId, values.groupId));
  const [row] = await run.db
    .insert(items)
    .values({ boardId: run.boardId, groupId: values.groupId, parentId: values.parentId ?? null, name: clean(values.name, 200) || "New task", position, values: values.values ?? {} })
    .returning({ id: items.id });
  return row.id;
}

/** Apply one action to one task. Returns a short note for the run log. */
async function apply(run: Run, auto: AutomationRow, action: AutomationAction, item: Item | null, chain: Set<string>, depth: number): Promise<string | null> {
  const t = auto.trigger;
  const today = todayIn(tzOf(t));
  const grps = await run.groups();
  const groupTitle = item ? grps.find((g) => g.id === item.groupId)?.title : undefined;
  const tpl = async (s: string) => renderTemplate(s, { name: item?.name, group: groupTitle, actor: await run.userName(run.actorId), today });
  const cols = await run.columns();

  switch (action.type) {
    case "set_value": {
      if (!item) return null;
      const src = cols.find((c) => c.id === action.columnId);
      if (!src) throw new Error("A column used by this automation was deleted");
      const col = counterpart(cols, src.id, scopeOf(item));
      if (!col) return null; // e.g. a subtask without a matching column
      const spec = action.spec;
      let v: unknown = null;
      if (spec.kind === "value") {
        v = spec.value === ACTOR || spec.value === "__me" ? run.actorId : mapLabels(src, col, spec.value);
        if (col.type === "status" && v === "__done") v = doneKeyOf(col);
        if (col.type === "text" && typeof v === "string") v = await tpl(v);
      } else if (spec.kind === "relative") {
        const start = addDaysISO(today, Number(spec.days) || 0);
        v = col.type === "timeline" ? `${start}/${addDaysISO(start, Math.max(1, Number(spec.span) || 1) - 1)}` : start;
      } else if (spec.kind === "add" || spec.kind === "remove") {
        const cur = Array.isArray(item.values[col.id]) ? (item.values[col.id] as string[]) : [];
        const keys = (mapLabels(src, col, spec.value) as string[]) ?? [];
        v = spec.kind === "add" ? [...new Set([...cur, ...keys])] : cur.filter((x) => !keys.includes(x));
      } else if (spec.kind === "increment") {
        const cur = typeof item.values[col.id] === "number" ? (item.values[col.id] as number) : 0;
        v = cur + (Number(spec.by) || 0);
      }
      return (await writeValue(run, item, col.id, v, chain, depth)) ? `Set ${col.title}` : null;
    }
    case "clear_value": {
      if (!item) return null;
      if (!cols.some((c) => c.id === action.columnId)) throw new Error("A column used by this automation was deleted");
      const col = counterpart(cols, action.columnId, scopeOf(item));
      if (!col) return null;
      return (await writeValue(run, item, col.id, null, chain, depth)) ? `Cleared ${col.title}` : null;
    }
    case "move_to_group": {
      if (!item) return null;
      const g = grps.find((x) => x.id === action.groupId);
      if (!g) throw new Error("The target group no longer exists");
      return (await moveItem(run, item, g.id, chain, depth)) ? `Moved to ${g.title}` : null;
    }
    case "create_group": {
      const title = clean(await tpl(action.title), 60) || "New group";
      let g = grps.find((x) => x.title.trim().toLowerCase() === title.toLowerCase());
      let note = `Used group ${title}`;
      if (!g) {
        const positions = grps.map((x) => x.position);
        const position = action.position === "top" ? Math.min(0, ...positions) - 1 : Math.max(-1, ...positions) + 1;
        const color = action.color && GROUP_COLORS.includes(action.color) ? action.color : GROUP_COLORS[grps.length % GROUP_COLORS.length];
        const [row] = await run.db.insert(groups).values({ boardId: run.boardId, title, color, position }).returning();
        g = { id: row.id, title: row.title, color: row.color, position: row.position };
        await run.groups(true);
        note = `Created group ${title}`;
      }
      if (action.moveItem && item) await moveItem(run, item, g.id, chain, depth);
      return note;
    }
    case "create_item": {
      const groupId =
        action.groupId === SAME_GROUP ? (item?.groupId ?? grps[0]?.id) : (grps.find((g) => g.id === action.groupId)?.id ?? grps[0]?.id);
      if (!groupId) throw new Error("This board has no groups");
      const id = await insertItem(run, { groupId, name: await tpl(action.name), values: action.copyValues && item ? item.values : {} });
      await dispatch(run, { type: "item_created", itemId: id }, chain, depth + 1);
      return "Created a task";
    }
    case "create_subtasks": {
      if (!item || item.parentId) return null;
      const names = action.names.map((n) => n.trim()).filter(Boolean).slice(0, 25);
      for (const n of names) {
        const id = await insertItem(run, { groupId: item.groupId, parentId: item.id, name: await tpl(n) });
        await dispatch(run, { type: "item_created", itemId: id }, chain, depth + 1);
      }
      if (names.length) await dispatch(run, { type: "subtask_created", itemId: item.id }, chain, depth + 1);
      return names.length ? `Added ${names.length} subtask${names.length > 1 ? "s" : ""}` : null;
    }
    case "duplicate_item": {
      if (!item) return null;
      const groupId = item.parentId ? item.groupId : (grps.find((g) => g.id === action.groupId)?.id ?? item.groupId);
      const id = await insertItem(run, { groupId, name: item.name, parentId: item.parentId, values: item.values });
      if (action.withSubtasks && !item.parentId) {
        const subs = await run.db.select().from(items).where(and(eq(items.parentId, item.id), isNull(items.archivedAt)));
        for (const s of subs) await insertItem(run, { groupId, parentId: id, name: s.name, values: s.values ?? {} });
      }
      await dispatch(run, { type: "item_created", itemId: id }, chain, depth + 1);
      return "Duplicated the task";
    }
    case "rename_item": {
      if (!item) return null;
      const name = clean(await tpl(action.name), 200);
      if (!name || name === item.name) return null;
      await run.db.update(items).set({ name, updatedAt: new Date() }).where(eq(items.id, item.id));
      item.name = name;
      await dispatch(run, { type: "name_changed", itemId: item.id }, chain, depth + 1);
      return "Renamed the task";
    }
    case "archive_item": {
      if (!item) return null;
      await run.db.update(items).set({ archivedAt: new Date() }).where(eq(items.id, item.id));
      run.gone.add(item.id);
      return "Archived the task";
    }
    case "delete_item": {
      if (!item) return null;
      await run.db.delete(items).where(eq(items.id, item.id));
      run.gone.add(item.id);
      return "Deleted the task";
    }
    case "add_update": {
      if (!item) return null;
      const body = clean(await tpl(action.body), 4000);
      if (!body) return null;
      await run.db.insert(itemUpdates).values({ itemId: item.id, userId: run.actorId, body, automationId: auto.id });
      await dispatch(run, { type: "comment_added", itemId: item.id }, chain, depth + 1);
      return "Posted an update";
    }
    case "notify": {
      let to: string[] = [];
      if (action.to === ACTOR) to = [run.actorId];
      else if (action.to.startsWith("col:")) {
        const v = item?.values[action.to.slice(4)];
        to = Array.isArray(v) ? v.map(String) : typeof v === "string" ? [v] : [];
      } else to = [action.to];
      const recipients: string[] = [];
      for (const id of to) if (await run.isMember(id)) recipients.push(id);
      if (!recipients.length) return null;
      const body = clean(await tpl(action.body || `{name}: ${auto.name}`), 500);
      await run.db.insert(notifications).values(recipients.map((userId) => ({ userId, boardId: run.boardId, itemId: item?.id ?? null, body })));
      return `Notified ${recipients.length}`;
    }
  }
}

/** Recent runs for the builder's activity list. */
export async function recentRuns(automationId: string) {
  const db = await getDb();
  const rows = await db
    .select({ id: automationRuns.id, status: automationRuns.status, message: automationRuns.message, itemId: automationRuns.itemId, createdAt: automationRuns.createdAt })
    .from(automationRuns)
    .where(eq(automationRuns.automationId, automationId))
    .orderBy(sql`${automationRuns.createdAt} desc`)
    .limit(20);
  const ids = rows.map((r) => r.itemId).filter((x): x is string => Boolean(x));
  const names = ids.length ? await db.select({ id: items.id, name: items.name }).from(items).where(inArray(items.id, ids)) : [];
  const nameOf = new Map(names.map((n) => [n.id, n.name]));
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    message: r.message,
    itemName: r.itemId ? (nameOf.get(r.itemId) ?? "Deleted task") : null,
    createdAt: new Date(r.createdAt).toISOString(),
  }));
}
