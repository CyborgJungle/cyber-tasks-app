import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { redirect, unstable_rethrow } from "next/navigation";
import { auth } from "@/auth";
import { getDb, schema } from "@/db";
import { doneKeyOf } from "./constants";
import { deadlineOf } from "./dates";
import type { BoardData, BoardSummary, Column, OpenTask } from "./types";

const { automations, boards, boardMembers, columns, groups, items, itemUpdates, users } = schema;

export async function getSessionUser() {
  try {
    const session = await auth();
    if (!session?.user?.id) return null;
    return session.user;
  } catch (e) {
    unstable_rethrow(e);
    console.error("[auth] could not read session", e);
    return null;
  }
}

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function listBoards(userId: string): Promise<BoardSummary[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: boards.id, name: boards.name, icon: boards.icon, role: boardMembers.role, position: boardMembers.position })
    .from(boardMembers)
    .innerJoin(boards, eq(boards.id, boardMembers.boardId))
    .where(eq(boardMembers.userId, userId))
    .orderBy(asc(boards.createdAt));
  return rows;
}

/** Returns the caller's role on the board, or null if they have no access. */
export async function getRole(boardId: string, userId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ role: boardMembers.role })
    .from(boardMembers)
    .where(and(eq(boardMembers.boardId, boardId), eq(boardMembers.userId, userId)));
  return row?.role ?? null;
}

const toColumn = (c: typeof columns.$inferSelect): Column => ({
  id: c.id,
  title: c.title,
  type: c.type,
  position: c.position,
  settings: c.settings ?? {},
  scope: c.scope === "subtask" ? "subtask" : "item",
});

export async function loadBoard(boardId: string, userId: string): Promise<BoardData | null> {
  const role = await getRole(boardId, userId);
  if (!role) return null;
  const db = await getDb();
  const [board] = await db
    .select({ id: boards.id, name: boards.name, description: boards.description, icon: boards.icon, ownerId: boards.ownerId })
    .from(boards)
    .where(eq(boards.id, boardId));
  if (!board) return null;

  const [cols, grps, its, mems, autos, counts] = await Promise.all([
    db.select().from(columns).where(eq(columns.boardId, boardId)).orderBy(asc(columns.position)),
    db.select().from(groups).where(eq(groups.boardId, boardId)).orderBy(asc(groups.position)),
    db
      .select()
      .from(items)
      .where(and(eq(items.boardId, boardId), isNull(items.archivedAt)))
      .orderBy(asc(items.position), asc(items.createdAt)),
    db
      .select({ id: users.id, name: users.name, email: users.email, image: users.image, role: boardMembers.role })
      .from(boardMembers)
      .innerJoin(users, eq(users.id, boardMembers.userId))
      .where(eq(boardMembers.boardId, boardId))
      .orderBy(asc(boardMembers.createdAt)),
    db
      .select({ n: sql<number>`count(*)` })
      .from(automations)
      .where(and(eq(automations.boardId, boardId), eq(automations.enabled, true))),
    db
      .select({ itemId: itemUpdates.itemId, n: sql<number>`count(*)` })
      .from(itemUpdates)
      .innerJoin(items, eq(items.id, itemUpdates.itemId))
      .where(eq(items.boardId, boardId))
      .groupBy(itemUpdates.itemId),
  ]);
  const updateCount = new Map(counts.map((c) => [c.itemId, Number(c.n)]));
  const live = new Set(its.map((i) => i.id));

  return {
    board,
    role,
    columns: cols.filter((c) => c.scope !== "subtask").map(toColumn),
    subColumns: cols.filter((c) => c.scope === "subtask").map(toColumn),
    groups: grps.map((g) => ({ id: g.id, title: g.title, color: g.color, position: g.position })),
    items: its
      // a subtask whose parent is archived stays hidden with it
      .filter((i) => !i.parentId || live.has(i.parentId))
      .map((i) => ({
      id: i.id,
      groupId: i.groupId,
      parentId: i.parentId ?? null,
      name: i.name,
      position: i.position,
      values: i.values ?? {},
      createdAt: new Date(i.createdAt).toISOString(),
      updates: updateCount.get(i.id) ?? 0,
    })),
    members: mems,
    automationCount: Number(autos[0]?.n ?? 0),
  };
}

/**
 * Every live task and subtask on the user's boards, with the fields the Open tasks page shows:
 * due date (first Date column, else a Timeline's end), status, priority and owner.
 */
export async function loadOpenTasks(userId: string): Promise<OpenTask[]> {
  const db = await getDb();
  const mine = await listBoards(userId);
  if (!mine.length) return [];
  const ids = mine.map((b) => b.id);
  const names = new Map(mine.map((b) => [b.id, b.name]));
  const icons = new Map(mine.map((b) => [b.id, b.icon]));

  const [cols, grps, its] = await Promise.all([
    db.select().from(columns).where(inArray(columns.boardId, ids)).orderBy(asc(columns.position)),
    db.select().from(groups).where(inArray(groups.boardId, ids)),
    db
      .select()
      .from(items)
      .where(and(inArray(items.boardId, ids), isNull(items.archivedAt)))
      .orderBy(asc(items.position)),
  ]);

  type Picks = { due?: Column; status?: Column; person?: Column; priority?: Column };
  const pick = (bc: Column[]): Picks => ({
    due: bc.find((c) => c.type === "date") ?? bc.find((c) => c.type === "timeline"),
    status: bc.find((c) => c.type === "status"),
    person: bc.find((c) => c.type === "person"),
    priority: bc.find((c) => c.type === "priority"),
  });
  // Tasks and subtasks have separate column sets.
  const byBoard = new Map<string, { item: Picks; subtask: Picks }>();
  for (const id of ids) {
    const bc = cols.filter((c) => c.boardId === id).map(toColumn);
    byBoard.set(id, { item: pick(bc.filter((c) => c.scope === "item")), subtask: pick(bc.filter((c) => c.scope === "subtask")) });
  }
  const groupOf = new Map(grps.map((g) => [g.id, g]));
  const live = new Map(its.map((i) => [i.id, i]));

  const out: OpenTask[] = [];
  const ownerIds = new Set<string>();
  for (const i of its) {
    const sets = byBoard.get(i.boardId);
    const c = sets ? (i.parentId ? sets.subtask : sets.item) : undefined;
    if (!c) continue;
    const values = i.values ?? {};
    const due = c.due ? deadlineOf(c.due.type, values[c.due.id]) : null;
    if (i.parentId && !live.has(i.parentId)) continue;
    const status = c.status ? ((values[c.status.id] as string | null) ?? null) : null;
    const owner = c.person ? values[c.person.id] : null;
    if (typeof owner === "string") ownerIds.add(owner);
    const g = groupOf.get(i.groupId);
    out.push({
      id: i.id,
      boardId: i.boardId,
      boardName: names.get(i.boardId) ?? "",
      boardIcon: icons.get(i.boardId) ?? "kanban",
      groupTitle: g?.title ?? "",
      groupColor: g?.color ?? "#9898a2",
      parentName: i.parentId ? (live.get(i.parentId)?.name ?? null) : null,
      name: i.name,
      due,
      dueColumn: c.due?.title ?? "",
      statusColumn: c.status ?? null,
      status,
      done: Boolean(c.status && status && status === doneKeyOf(c.status)),
      priorityColumn: c.priority ?? null,
      priority: c.priority ? ((values[c.priority.id] as string | null) ?? null) : null,
      createdAt: new Date(i.createdAt).toISOString(),
      owner: typeof owner === "string" ? ({ id: owner } as OpenTask["owner"]) : null,
    });
  }

  if (ownerIds.size) {
    const people = await db
      .select({ id: users.id, name: users.name, email: users.email, image: users.image })
      .from(users)
      .where(inArray(users.id, [...ownerIds]));
    const byId = new Map(people.map((p) => [p.id, p]));
    for (const t of out) if (t.owner) t.owner = byId.get(t.owner.id) ?? null;
  }
  return out;
}
