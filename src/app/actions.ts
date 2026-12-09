"use server";

import { isBoardIcon } from "@/lib/boardIcons";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import type { CellValue, ColumnScope, ColumnSettings, ColumnType, SelectOption } from "@/db/schema";
import { COLUMN_TYPES, GROUP_COLORS, UUID_RE, hasLabels } from "@/lib/constants";
import { getRole, getSessionUser, loadBoard } from "@/lib/data";
import { clean, sanitizeValues } from "@/lib/sanitize";
import { convertValue, convertibleTo } from "@/lib/columnConvert";
import { fire, maybeRunScheduled, recentRuns, runManual } from "@/lib/automation/engine";
import { sanitizeAutomation } from "@/lib/automation/sanitize";
import type { Automation, AutomationRunRow, AutomationWithStats } from "@/lib/automation/types";
import type { AppNotification, ArchivedItem, ItemUpdate } from "@/lib/types";

const { automations, automationRuns, boards, boardMembers, columns, groups, items, itemUpdates, notifications, users } = schema;

class ActionError extends Error {}

async function me() {
  const user = await getSessionUser();
  if (!user) throw new ActionError("Not signed in");
  return user;
}

function uuid(v: unknown, what = "id"): string {
  if (typeof v !== "string" || !UUID_RE.test(v)) throw new ActionError(`Invalid ${what}`);
  return v;
}



async function access(boardId: string, ownerOnly = false) {
  const user = await me();
  const role = await getRole(uuid(boardId, "board"), user.id);
  if (!role || (ownerOnly && role !== "owner")) throw new ActionError("No access to this board");
  return { user, role, db: await getDb() };
}

async function touch(boardId: string) {
  const db = await getDb();
  await db.update(boards).set({ updatedAt: new Date() }).where(eq(boards.id, boardId));
}

async function boardOfItem(itemId: string) {
  const db = await getDb();
  const [row] = await db.select({ boardId: items.boardId }).from(items).where(eq(items.id, uuid(itemId, "item")));
  if (!row) throw new ActionError("Item not found");
  return row.boardId;
}

/* ---------------- Boards ---------------- */

export async function fetchBoard(boardId: string) {
  const user = await me();
  const id = uuid(boardId, "board");
  if (await getRole(id, user.id)) await maybeRunScheduled(id);
  return loadBoard(id, user.id);
}

export async function createBoard(input: { name: string; withSamples?: boolean }) {
  const user = await me();
  const db = await getDb();
  const name = clean(input.name, 80) || "New board";
  const [board] = await db.insert(boards).values({ name, ownerId: user.id }).returning({ id: boards.id });
  await db.insert(boardMembers).values({ boardId: board.id, userId: user.id, role: "owner" });

  const defaults: ColumnType[] = ["person", "status", "date", "priority", "text"];
  const cols = await db
    .insert(columns)
    .values(
      defaults.map((type, i) => ({
        boardId: board.id,
        type,
        title: COLUMN_TYPES.find((c) => c.type === type)!.defaultTitle,
        position: i,
      })),
    )
    .returning({ id: columns.id, type: columns.type });

  // Subtasks get their own, smaller column set.
  const subDefaults: ColumnType[] = ["person", "status", "date"];
  await db.insert(columns).values(
    subDefaults.map((type, i) => ({
      boardId: board.id,
      type,
      title: COLUMN_TYPES.find((c) => c.type === type)!.defaultTitle,
      position: i,
      scope: "subtask" as const,
    })),
  );

  const grps = await db
    .insert(groups)
    .values([
      { boardId: board.id, title: "This sprint", color: GROUP_COLORS[0], position: 0 },
      { boardId: board.id, title: "Backlog", color: GROUP_COLORS[1], position: 1 },
    ])
    .returning({ id: groups.id });

  if (input.withSamples) {
    const col = (t: ColumnType) => cols.find((c) => c.type === t)!.id;
    const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
    const sample = [
      { g: 0, name: "Design system update", notes: "Review updated components and accessibility.", status: "review", priority: "medium", date: day(4), person: true },
      { g: 0, name: "Payment gateway integration", notes: "Seamless, secure checkout with saved cards.", status: "working", priority: "high", date: day(2), person: true },
      { g: 0, name: "Security compliance audit", notes: "Final verification of security standards.", status: "stuck", priority: "critical", date: day(-1), person: true },
      { g: 0, name: "Authentication module", notes: "Launched secure login and account recovery.", status: "done", priority: "low", date: day(-3), person: true },
      { g: 1, name: "API documentation", notes: "Awaiting technical review and approval.", status: "", priority: "low", date: day(9), person: false },
      { g: 1, name: "Retention rate by 23%", notes: "Campaigns and feature updates to bring users back.", status: "", priority: "medium", date: day(12), person: false },
    ];
    await db.insert(items).values(
      sample.map((s, i) => ({
        boardId: board.id,
        groupId: grps[s.g].id,
        name: s.name,
        position: i,
        values: {
          [col("status")]: s.status || null,
          [col("priority")]: s.priority,
          [col("date")]: s.date,
          [col("person")]: s.person ? user.id : null,
          [col("text")]: s.notes,
        },
      })),
    );
  }
  revalidatePath("/", "layout");
  return board.id;
}

export async function updateBoard(boardId: string, patch: { name?: string; description?: string; icon?: string }) {
  const { db } = await access(boardId);
  const set: Partial<typeof boards.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = clean(patch.name, 80) || "Untitled board";
  if (patch.description !== undefined) set.description = clean(patch.description, 500);
  if (patch.icon !== undefined && isBoardIcon(patch.icon)) set.icon = patch.icon;
  await db.update(boards).set(set).where(eq(boards.id, boardId));
  revalidatePath("/", "layout");
}

export async function deleteBoard(boardId: string) {
  const { db } = await access(boardId, true);
  await db.delete(boards).where(eq(boards.id, boardId));
  revalidatePath("/", "layout");
}

/** The caller's own sidebar order of boards. */
export async function reorderBoards(ids: string[]) {
  const user = await me();
  const db = await getDb();
  if (!Array.isArray(ids) || ids.length > 500) throw new ActionError("Invalid order");
  const list = ids.map((x) => uuid(x, "board"));
  if (!list.length) return;
  const cases = sql.join(list.map((bid, i) => sql`when ${bid}::uuid then ${i}::integer`), sql` `);
  await db
    .update(boardMembers)
    .set({ position: sql`case ${boardMembers.boardId} ${cases} end` })
    .where(and(eq(boardMembers.userId, user.id), inArray(boardMembers.boardId, list)));
  revalidatePath("/", "layout");
}

export async function leaveBoard(boardId: string) {
  const { db, user, role } = await access(boardId);
  if (role === "owner") throw new ActionError("Owners can't leave their own board — delete it instead");
  await db.delete(boardMembers).where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, user.id)));
  revalidatePath("/", "layout");
}

/* ---------------- Columns ---------------- */

export async function addColumn(
  boardId: string,
  input: { id: string; type: ColumnType; title: string; settings?: ColumnSettings; scope?: ColumnScope },
) {
  const { db } = await access(boardId);
  if (!COLUMN_TYPES.some((c) => c.type === input.type)) throw new ActionError("Unknown column type");
  const scope: ColumnScope = input.scope === "subtask" ? "subtask" : "item";
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${columns.position}), -1)` })
    .from(columns)
    .where(and(eq(columns.boardId, boardId), eq(columns.scope, scope)));
  await db.insert(columns).values({
    id: uuid(input.id),
    boardId,
    scope,
    type: input.type,
    title: clean(input.title, 40) || "Column",
    position: Number(max) + 1,
    settings: sanitizeSettings(input.type, input.settings),
  });
  await touch(boardId);
}

function sanitizeSettings(type: ColumnType, raw: unknown): ColumnSettings {
  const out: ColumnSettings = {};
  const r = (raw ?? {}) as ColumnSettings;
  if (typeof r.width === "number" && Number.isFinite(r.width)) out.width = Math.round(Math.min(600, Math.max(80, r.width)));
  if (!hasLabels(type)) return out;
  const list = r.options;
  if (!Array.isArray(list)) {
    if (type === "multiselect") out.options = [];
    return out; // status / priority without custom labels use the defaults
  }
  const seen = new Set<string>();
  let doneSeen = false;
  out.options = list
    .slice(0, 60)
    .map((o) => {
      const opt: SelectOption = {
        id: String(o?.id ?? "").slice(0, 40),
        label: clean(o?.label, 40),
        color: /^#[0-9a-f]{6}$/i.test(String(o?.color)) ? String(o.color) : "#9b82f7",
      };
      if (type === "status" && o?.done && !doneSeen) {
        opt.done = true;
        doneSeen = true;
      }
      return opt;
    })
    .filter((o) => o.id && o.label && !seen.has(o.id) && seen.add(o.id));
  return out;
}

export async function updateColumnSettings(boardId: string, columnId: string, settings: ColumnSettings) {
  const { db } = await access(boardId);
  const id = uuid(columnId);
  const [col] = await db
    .select({ type: columns.type })
    .from(columns)
    .where(and(eq(columns.id, id), eq(columns.boardId, boardId)));
  if (!col) throw new ActionError("Column not found");
  await db.update(columns).set({ settings: sanitizeSettings(col.type, settings) }).where(eq(columns.id, id));
}

export async function renameColumn(boardId: string, columnId: string, title: string) {
  const { db } = await access(boardId);
  await db
    .update(columns)
    .set({ title: clean(title, 40) || "Column" })
    .where(and(eq(columns.id, uuid(columnId)), eq(columns.boardId, boardId)));
}

/** Change a column's type, converting each cell's value where it can (date ⇄ timeline, text ⇄ number). */
export async function changeColumnType(boardId: string, columnId: string, type: ColumnType) {
  const { db } = await access(boardId);
  const id = uuid(columnId);
  const [col] = await db
    .select({ type: columns.type, settings: columns.settings })
    .from(columns)
    .where(and(eq(columns.id, id), eq(columns.boardId, boardId)));
  if (!col) throw new ActionError("Column not found");
  if (!convertibleTo(col.type).includes(type)) throw new ActionError("Can't convert this column to that type");
  const rows = await db
    .select({ id: items.id, values: items.values })
    .from(items)
    .where(and(eq(items.boardId, boardId), sql`${items.values} ? ${id}`));
  await db.update(columns).set({ type, settings: sanitizeSettings(type, { width: col.settings?.width }) }).where(eq(columns.id, id));
  const changes = rows.map((r) => ({ id: r.id, v: convertValue(col.type, type, (r.values ?? {})[id] ?? null) }));
  if (changes.length) {
    // One statement: set (or drop) the converted value per item.
    const cases = sql.join(
      changes.map((c) => (c.v === null ? sql`when ${c.id}::uuid then ${items.values} - ${id}::text` : sql`when ${c.id}::uuid then jsonb_set(${items.values}, ${`{${id}}`}::text[], ${JSON.stringify(c.v)}::jsonb)`)),
      sql` `,
    );
    await db
      .update(items)
      .set({ values: sql`case ${items.id} ${cases} else ${items.values} end` })
      .where(inArray(items.id, changes.map((c) => c.id)));
  }
  await touch(boardId);
}

/** Save a new left-to-right order for one scope's columns. */
export async function reorderColumns(boardId: string, ids: string[]) {
  const { db } = await access(boardId);
  if (!Array.isArray(ids) || ids.length > 100) throw new ActionError("Invalid order");
  const list = ids.map((x) => uuid(x, "column"));
  if (!list.length) return;
  const cases = sql.join(list.map((cid, i) => sql`when ${cid}::uuid then ${i}::integer`), sql` `);
  await db
    .update(columns)
    .set({ position: sql`case ${columns.id} ${cases} else ${columns.position} end` })
    .where(and(eq(columns.boardId, boardId), inArray(columns.id, list)));
}

export async function deleteColumn(boardId: string, columnId: string) {
  const { db } = await access(boardId);
  const id = uuid(columnId);
  await db.delete(columns).where(and(eq(columns.id, id), eq(columns.boardId, boardId)));
  await db
    .update(items)
    .set({ values: sql`${items.values} - ${id}::text` })
    .where(eq(items.boardId, boardId));
}

/* ---------------- Groups ---------------- */

export async function addGroup(boardId: string, input: { id: string; title: string; color: string }) {
  const { db } = await access(boardId);
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${groups.position}), -1)` })
    .from(groups)
    .where(eq(groups.boardId, boardId));
  await db.insert(groups).values({
    id: uuid(input.id),
    boardId,
    title: clean(input.title, 60) || "New group",
    color: GROUP_COLORS.includes(input.color) ? input.color : GROUP_COLORS[0],
    position: Number(max) + 1,
  });
  await touch(boardId);
}

export async function updateGroup(boardId: string, groupId: string, patch: { title?: string; color?: string }) {
  const { db } = await access(boardId);
  const set: Partial<typeof groups.$inferInsert> = {};
  if (patch.title !== undefined) set.title = clean(patch.title, 60) || "Untitled group";
  if (patch.color !== undefined && GROUP_COLORS.includes(patch.color)) set.color = patch.color;
  if (!Object.keys(set).length) return;
  await db.update(groups).set(set).where(and(eq(groups.id, uuid(groupId)), eq(groups.boardId, boardId)));
}

export async function deleteGroup(boardId: string, groupId: string) {
  const { db } = await access(boardId);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(groups)
    .where(eq(groups.boardId, boardId));
  if (Number(count) <= 1) throw new ActionError("A board needs at least one group");
  await db.delete(groups).where(and(eq(groups.id, uuid(groupId)), eq(groups.boardId, boardId)));
  await touch(boardId);
}

/* ---------------- Items ---------------- */

type Ran = { ran: string[] };

export async function addItem(
  boardId: string,
  input: { id: string; groupId: string; name: string; values?: Record<string, CellValue>; parentId?: string | null },
): Promise<Ran> {
  const { db, user } = await access(boardId);
  let groupId = uuid(input.groupId, "group");
  let parentId: string | null = null;
  if (input.parentId) {
    const [parent] = await db
      .select({ id: items.id, groupId: items.groupId, parentId: items.parentId })
      .from(items)
      .where(and(eq(items.id, uuid(input.parentId, "parent")), eq(items.boardId, boardId)));
    if (!parent) throw new ActionError("Parent task not found");
    if (parent.parentId) throw new ActionError("Subtasks can't have subtasks");
    parentId = parent.id;
    groupId = parent.groupId;
  }
  const [grp] = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.id, groupId), eq(groups.boardId, boardId)));
  if (!grp) throw new ActionError("Group not found");
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${items.position}), -1)` })
    .from(items)
    .where(parentId ? eq(items.parentId, parentId) : and(eq(items.groupId, groupId), isNull(items.parentId)));
  const id = uuid(input.id);
  await db.insert(items).values({
    id,
    boardId,
    groupId,
    parentId,
    name: clean(input.name, 200) || "New item",
    position: Number(max) + 1,
    values: sanitizeValues(input.values ?? {}),
  });
  await touch(boardId);
  const ran = await fire(boardId, user.id, { type: "item_created", itemId: id });
  if (parentId) ran.push(...(await fire(boardId, user.id, { type: "subtask_created", itemId: parentId })));
  return { ran };
}

export async function updateItem(itemId: string, patch: { name?: string; groupId?: string }): Promise<Ran> {
  const boardId = await boardOfItem(itemId);
  const { db, user } = await access(boardId);
  const set: Partial<typeof items.$inferInsert> = { updatedAt: new Date() };
  let moved: string | null = null;
  if (patch.name !== undefined) set.name = clean(patch.name, 200) || "Untitled";
  if (patch.groupId !== undefined) {
    const gid = uuid(patch.groupId, "group");
    const [grp] = await db
      .select({ id: groups.id })
      .from(groups)
      .where(and(eq(groups.id, gid), eq(groups.boardId, boardId)));
    if (!grp) throw new ActionError("Group not found");
    const [{ max }] = await db
      .select({ max: sql<number>`coalesce(max(${items.position}), -1)` })
      .from(items)
      .where(eq(items.groupId, gid));
    set.groupId = gid;
    set.position = Number(max) + 1;
    moved = gid;
  }
  await db.update(items).set(set).where(eq(items.id, itemId));
  if (moved) await db.update(items).set({ groupId: moved }).where(eq(items.parentId, itemId));
  const ran: string[] = [];
  if (patch.name !== undefined) ran.push(...(await fire(boardId, user.id, { type: "name_changed", itemId })));
  if (moved) ran.push(...(await fire(boardId, user.id, { type: "item_moved", itemId, toGroup: moved })));
  return { ran };
}

export async function setItemValue(itemId: string, columnId: string, value: CellValue): Promise<Ran> {
  const boardId = await boardOfItem(itemId);
  const { db, user } = await access(boardId);
  const colId = uuid(columnId, "column");
  const patch = sanitizeValues({ [colId]: value });
  const [before] = await db.select({ values: items.values }).from(items).where(eq(items.id, itemId));
  await db
    .update(items)
    .set({ values: sql`${items.values} || ${JSON.stringify(patch)}::jsonb`, updatedAt: new Date() })
    .where(eq(items.id, itemId));
  const from = (before?.values ?? {})[colId] ?? null;
  if (JSON.stringify(from) === JSON.stringify(patch[colId] ?? null)) return { ran: [] };
  return { ran: await fire(boardId, user.id, { type: "column_changed", itemId, columnId: colId, from, to: patch[colId] ?? null }) };
}

export async function deleteItem(itemId: string) {
  const boardId = await boardOfItem(itemId);
  const { db } = await access(boardId);
  await db.delete(items).where(eq(items.id, itemId));
  await touch(boardId);
}

export async function duplicateItem(itemId: string, newId: string): Promise<Ran> {
  const boardId = await boardOfItem(itemId);
  const { db, user } = await access(boardId);
  const [src] = await db.select().from(items).where(eq(items.id, itemId));
  const id = uuid(newId);
  await db.insert(items).values({
    id,
    boardId,
    groupId: src.groupId,
    parentId: src.parentId,
    name: `${src.name} (copy)`.slice(0, 200),
    position: src.position,
    values: src.values,
  });
  if (!src.parentId) {
    const subs = await db.select().from(items).where(and(eq(items.parentId, itemId), isNull(items.archivedAt))).orderBy(asc(items.position));
    if (subs.length)
      await db.insert(items).values(subs.map((s) => ({ boardId, groupId: src.groupId, parentId: id, name: s.name, position: s.position, values: s.values })));
  }
  await touch(boardId);
  return { ran: await fire(boardId, user.id, { type: "item_created", itemId: id }) };
}

/* ---------------- Bulk ---------------- */

const MAX_BULK = 500;

/** Validated ids of live (not archived) items on this board, as rows. */
async function bulkItems(db: Awaited<ReturnType<typeof getDb>>, boardId: string, itemIds: string[]) {
  const ids = [...new Set((Array.isArray(itemIds) ? itemIds : []).slice(0, MAX_BULK))].map((id) => uuid(id, "item"));
  if (!ids.length) return [];
  return db
    .select({ id: items.id, parentId: items.parentId, values: items.values, groupId: items.groupId })
    .from(items)
    .where(and(eq(items.boardId, boardId), inArray(items.id, ids), isNull(items.archivedAt)));
}

/** Set one column on many tasks at once. Task columns apply to tasks, subtask columns to subtasks. */
export async function bulkSetValue(boardId: string, itemIds: string[], columnId: string, value: CellValue): Promise<Ran & { count: number }> {
  const { db, user } = await access(boardId);
  const colId = uuid(columnId, "column");
  const [col] = await db
    .select({ scope: columns.scope })
    .from(columns)
    .where(and(eq(columns.id, colId), eq(columns.boardId, boardId)));
  if (!col) throw new ActionError("Column not found");
  const patch = sanitizeValues({ [colId]: value });
  const rows = (await bulkItems(db, boardId, itemIds)).filter((r) => (col.scope === "subtask") === Boolean(r.parentId));
  if (!rows.length) return { ran: [], count: 0 };
  await db
    .update(items)
    .set({ values: sql`${items.values} || ${JSON.stringify(patch)}::jsonb`, updatedAt: new Date() })
    .where(inArray(items.id, rows.map((r) => r.id)));
  await touch(boardId);
  const ran: string[] = [];
  const to = patch[colId] ?? null;
  for (const r of rows) {
    const from = (r.values ?? {})[colId] ?? null;
    if (JSON.stringify(from) !== JSON.stringify(to)) ran.push(...(await fire(boardId, user.id, { type: "column_changed", itemId: r.id, columnId: colId, from, to })));
  }
  return { ran, count: rows.length };
}

/** Move many tasks (with their subtasks) to a group. Subtasks in the selection follow their parent and are skipped. */
export async function bulkMove(boardId: string, itemIds: string[], groupId: string): Promise<Ran & { count: number }> {
  const { db, user } = await access(boardId);
  const gid = uuid(groupId, "group");
  const [grp] = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.id, gid), eq(groups.boardId, boardId)));
  if (!grp) throw new ActionError("Group not found");
  const rows = (await bulkItems(db, boardId, itemIds)).filter((r) => !r.parentId && r.groupId !== gid);
  if (!rows.length) return { ran: [], count: 0 };
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${items.position}), -1)` })
    .from(items)
    .where(and(eq(items.groupId, gid), isNull(items.parentId)));
  let pos = Number(max);
  for (const r of rows) await db.update(items).set({ groupId: gid, position: ++pos, updatedAt: new Date() }).where(eq(items.id, r.id));
  const ids = rows.map((r) => r.id);
  await db.update(items).set({ groupId: gid }).where(inArray(items.parentId, ids));
  await touch(boardId);
  const ran: string[] = [];
  for (const id of ids) ran.push(...(await fire(boardId, user.id, { type: "item_moved", itemId: id, toGroup: gid })));
  return { ran, count: rows.length };
}

/**
 * Manual ordering from drag and drop: new positions (and, for a task dropped in another group,
 * its new group) in one statement. Subtasks follow their task into the new group.
 */
export async function reorderItems(boardId: string, updates: { id: string; position: number; groupId?: string }[]): Promise<Ran> {
  const { db, user } = await access(boardId);
  const list = (Array.isArray(updates) ? updates : []).slice(0, MAX_BULK);
  const rows = await bulkItems(db, boardId, list.map((u) => u.id));
  if (!rows.length) return { ran: [] };
  const known = new Map(rows.map((r) => [r.id, r]));
  const boardGroups = new Set((await db.select({ id: groups.id }).from(groups).where(eq(groups.boardId, boardId))).map((g) => g.id));
  const next = list
    .filter((u) => known.has(u.id) && Number.isInteger(u.position) && u.position >= 0)
    .map((u) => ({ id: u.id, position: u.position, groupId: u.groupId && boardGroups.has(u.groupId) && !known.get(u.id)!.parentId ? u.groupId : known.get(u.id)!.groupId }));
  if (!next.length) return { ran: [] };
  const ids = next.map((u) => u.id);
  const posCase = sql.join(next.map((u) => sql`when ${u.id}::uuid then ${u.position}::integer`), sql` `);
  const grpCase = sql.join(next.map((u) => sql`when ${u.id}::uuid then ${u.groupId}::uuid`), sql` `);
  await db
    .update(items)
    .set({ position: sql`case ${items.id} ${posCase} end`, groupId: sql`case ${items.id} ${grpCase} end` })
    .where(and(eq(items.boardId, boardId), inArray(items.id, ids)));
  const moved = next.filter((u) => u.groupId !== known.get(u.id)!.groupId);
  for (const m of moved) await db.update(items).set({ groupId: m.groupId }).where(eq(items.parentId, m.id));
  await touch(boardId);
  const ran: string[] = [];
  for (const m of moved) ran.push(...(await fire(boardId, user.id, { type: "item_moved", itemId: m.id, toGroup: m.groupId })));
  return { ran };
}

/** Archive many tasks and subtasks (a task's subtasks go with it). */
export async function bulkArchive(boardId: string, itemIds: string[]) {
  const { db } = await access(boardId);
  const ids = (await bulkItems(db, boardId, itemIds)).map((r) => r.id);
  if (ids.length) await db.update(items).set({ archivedAt: new Date() }).where(inArray(items.id, ids));
  await touch(boardId);
  return { count: ids.length };
}

/** Permanently delete many tasks and subtasks (a task's subtasks are deleted with it). */
export async function bulkDelete(boardId: string, itemIds: string[]) {
  const { db } = await access(boardId);
  const ids = (await bulkItems(db, boardId, itemIds)).map((r) => r.id);
  if (ids.length) await db.delete(items).where(inArray(items.id, ids));
  await touch(boardId);
  return { count: ids.length };
}

/** Duplicate many tasks (with their subtasks) or subtasks. */
export async function bulkDuplicate(boardId: string, itemIds: string[]): Promise<Ran & { count: number }> {
  await access(boardId);
  const ran: string[] = [];
  const rows = await bulkItems(await getDb(), boardId, itemIds);
  // Skip subtasks whose parent is also selected: duplicating the parent copies them.
  const picked = rows.filter((r) => !r.parentId || !rows.some((p) => p.id === r.parentId));
  for (const r of picked) ran.push(...(await duplicateItem(r.id, crypto.randomUUID())).ran);
  return { ran, count: picked.length };
}

/* ---------------- Archive ---------------- */

export async function archiveItem(itemId: string) {
  const boardId = await boardOfItem(itemId);
  const { db } = await access(boardId);
  await db.update(items).set({ archivedAt: new Date() }).where(eq(items.id, itemId));
}

export async function restoreItem(itemId: string) {
  const boardId = await boardOfItem(itemId);
  const { db } = await access(boardId);
  await db.update(items).set({ archivedAt: null }).where(eq(items.id, itemId));
}

export async function listArchived(boardId: string): Promise<ArchivedItem[]> {
  const { db } = await access(boardId);
  const rows = await db
    .select({ id: items.id, name: items.name, archivedAt: items.archivedAt, groupTitle: groups.title })
    .from(items)
    .innerJoin(groups, eq(groups.id, items.groupId))
    .where(and(eq(items.boardId, boardId), isNotNull(items.archivedAt)))
    .orderBy(desc(items.archivedAt))
    .limit(100);
  return rows.map((r) => ({ id: r.id, name: r.name, groupTitle: r.groupTitle, archivedAt: new Date(r.archivedAt!).toISOString() }));
}

/* ---------------- Updates (comments) ---------------- */

export async function listItemUpdates(itemId: string): Promise<ItemUpdate[]> {
  const boardId = await boardOfItem(itemId);
  const { db } = await access(boardId);
  const rows = await db
    .select({
      id: itemUpdates.id,
      body: itemUpdates.body,
      createdAt: itemUpdates.createdAt,
      userId: users.id,
      name: users.name,
      image: users.image,
      automation: automations.name,
    })
    .from(itemUpdates)
    .innerJoin(users, eq(users.id, itemUpdates.userId))
    .leftJoin(automations, eq(automations.id, itemUpdates.automationId))
    .where(eq(itemUpdates.itemId, itemId))
    .orderBy(asc(itemUpdates.createdAt));
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: new Date(r.createdAt).toISOString(),
    user: { id: r.userId, name: r.name, image: r.image },
    automation: r.automation ?? null,
  }));
}

export async function addItemUpdate(itemId: string, body: string): Promise<{ updates: ItemUpdate[]; ran: string[] }> {
  const boardId = await boardOfItem(itemId);
  const { db, user } = await access(boardId);
  const text = clean(body, 4000);
  if (!text) throw new ActionError("Write something first");
  await db.insert(itemUpdates).values({ itemId, userId: user.id, body: text });
  const ran = await fire(boardId, user.id, { type: "comment_added", itemId });
  return { updates: await listItemUpdates(itemId), ran };
}

/* ---------------- Automations ---------------- */

export async function listAutomations(boardId: string): Promise<AutomationWithStats[]> {
  const { db } = await access(boardId);
  const rows = await db.select().from(automations).where(eq(automations.boardId, boardId)).orderBy(asc(automations.createdAt));
  if (!rows.length) return [];
  const stats = await db
    .select({
      id: automationRuns.automationId,
      runs: sql<number>`count(*) filter (where ${automationRuns.status} = 'ok')`,
      last: sql<string | null>`max(${automationRuns.createdAt})`,
    })
    .from(automationRuns)
    .where(inArray(automationRuns.automationId, rows.map((r) => r.id)))
    .groupBy(automationRuns.automationId);
  const errors = await db
    .selectDistinctOn([automationRuns.automationId], { id: automationRuns.automationId, status: automationRuns.status, message: automationRuns.message })
    .from(automationRuns)
    .where(inArray(automationRuns.automationId, rows.map((r) => r.id)))
    .orderBy(automationRuns.automationId, desc(automationRuns.createdAt));
  const byId = new Map(stats.map((s) => [s.id, s]));
  const lastOf = new Map(errors.map((e) => [e.id, e]));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    enabled: r.enabled,
    trigger: r.trigger,
    conditions: r.conditions,
    actions: r.actions,
    runs: Number(byId.get(r.id)?.runs ?? 0),
    lastRunAt: byId.get(r.id)?.last ? new Date(byId.get(r.id)!.last!).toISOString() : null,
    lastError: lastOf.get(r.id)?.status === "error" ? lastOf.get(r.id)!.message : null,
  }));
}

export async function saveAutomation(boardId: string, input: Automation): Promise<string> {
  const { db, user } = await access(boardId);
  const a = sanitizeAutomation(input);
  if (input.id && UUID_RE.test(input.id)) {
    const [existing] = await db
      .select({ id: automations.id })
      .from(automations)
      .where(and(eq(automations.id, input.id), eq(automations.boardId, boardId)));
    if (existing) {
      await db
        .update(automations)
        .set({ name: a.name, enabled: a.enabled, trigger: a.trigger, conditions: a.conditions, actions: a.actions, updatedAt: new Date() })
        .where(eq(automations.id, existing.id));
      return existing.id;
    }
  }
  const [row] = await db
    .insert(automations)
    .values({ boardId, name: a.name, enabled: a.enabled, trigger: a.trigger, conditions: a.conditions, actions: a.actions, createdBy: user.id })
    .returning({ id: automations.id });
  return row.id;
}

export async function setAutomationEnabled(boardId: string, id: string, enabled: boolean) {
  const { db } = await access(boardId);
  await db
    .update(automations)
    .set({ enabled: Boolean(enabled), updatedAt: new Date() })
    .where(and(eq(automations.id, uuid(id)), eq(automations.boardId, boardId)));
}

export async function deleteAutomation(boardId: string, id: string) {
  const { db } = await access(boardId);
  await db.delete(automations).where(and(eq(automations.id, uuid(id)), eq(automations.boardId, boardId)));
}

export async function runAutomationNow(boardId: string, id: string) {
  const { db, user } = await access(boardId);
  const [row] = await db
    .select({ id: automations.id })
    .from(automations)
    .where(and(eq(automations.id, uuid(id)), eq(automations.boardId, boardId)));
  if (!row) throw new ActionError("Automation not found");
  return runManual(row.id, user.id);
}

export async function listAutomationRuns(boardId: string, id: string): Promise<AutomationRunRow[]> {
  const { db } = await access(boardId);
  const [row] = await db
    .select({ id: automations.id })
    .from(automations)
    .where(and(eq(automations.id, uuid(id)), eq(automations.boardId, boardId)));
  if (!row) return [];
  return recentRuns(row.id);
}

/* ---------------- Notifications ---------------- */

export async function listNotifications(): Promise<{ items: AppNotification[]; unread: number }> {
  const user = await me();
  const db = await getDb();
  const rows = await db
    .select({
      id: notifications.id,
      body: notifications.body,
      boardId: notifications.boardId,
      itemId: notifications.itemId,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      boardName: boards.name,
    })
    .from(notifications)
    .innerJoin(boards, eq(boards.id, notifications.boardId))
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(40);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)` })
    .from(notifications)
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  return {
    unread: Number(n),
    items: rows.map((r) => ({
      id: r.id,
      body: r.body,
      boardId: r.boardId,
      itemId: r.itemId,
      boardName: r.boardName,
      read: Boolean(r.readAt),
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  };
}

export async function markNotificationsRead() {
  const user = await me();
  const db = await getDb();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
}
