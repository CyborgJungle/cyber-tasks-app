"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as A from "@/app/actions";
import type { CellValue, ColumnScope, ColumnSettings, ColumnType } from "@/db/schema";
import { convertValue } from "@/lib/columnConvert";
import { COLUMN_TYPES, GROUP_COLORS } from "@/lib/constants";
import type { BoardData, Column, Group, Item } from "@/lib/types";

const POLL_MS = 12000;

export function useBoard(initial: BoardData) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [toast, setToast] = useState<string | null>(null);
  const pending = useRef(0);
  const seq = useRef(0);
  const boardId = initial.board.id;

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3500);
  }, []);

  const refresh = useCallback(async () => {
    const startSeq = seq.current;
    try {
      const fresh = await A.fetchBoard(boardId);
      if (!fresh) {
        router.replace("/");
        router.refresh();
        return;
      }
      if (seq.current === startSeq && pending.current === 0) setData(fresh);
    } catch {
      /* offline or transient; next poll retries */
    }
  }, [boardId, router]);

  // Keep in sync with collaborators: poll while visible, and refresh on focus.
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && refresh();
    const id = window.setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  const run = useCallback(
    async (optimistic: (d: BoardData) => BoardData, action: () => Promise<unknown>) => {
      seq.current++;
      pending.current++;
      setData(optimistic);
      let result: unknown;
      try {
        result = await action();
      } catch (e) {
        console.error(e);
        notify("Couldn't save that change — resyncing.");
        pending.current--;
        await refresh();
        return;
      }
      pending.current--;
      // Automations may have changed more than this edit: show what ran and resync.
      const res = result as { ran?: string[]; refresh?: boolean } | undefined;
      const ran = Array.isArray(res?.ran) ? [...new Set(res.ran)] : [];
      if (ran.length) {
        notify(`⚡ ${ran.slice(0, 2).join(", ")}${ran.length > 2 ? ` +${ran.length - 2}` : ""}`);
        window.dispatchEvent(new Event("ct-notifications-refresh"));
      }
      if (ran.length || res?.refresh) await refresh();
    },
    [notify, refresh],
  );

  const patchItem = (id: string, fn: (i: Item) => Item) => (d: BoardData) => ({
    ...d,
    items: d.items.map((i) => (i.id === id ? fn(i) : i)),
  });

  const nextPos = (d: BoardData, groupId: string, parentId: string | null = null) =>
    Math.max(-1, ...d.items.filter((i) => (parentId ? i.parentId === parentId : i.groupId === groupId && !i.parentId)).map((i) => i.position)) + 1;

  const addItem = (groupId: string, name: string, values: Item["values"] = {}, parentId: string | null = null) => {
    const id = crypto.randomUUID();
    run(
      (d) => ({
        ...d,
        items: [
          ...d.items,
          {
            id,
            groupId,
            parentId,
            name: name || "New item",
            position: nextPos(d, groupId, parentId),
            values,
            createdAt: new Date().toISOString(),
            updates: 0,
          },
        ],
      }),
      () => A.addItem(boardId, { id, groupId, name, values, parentId }),
    );
    return id;
  };
  const withoutTree = (d: BoardData, id: string) => ({ ...d, items: d.items.filter((i) => i.id !== id && i.parentId !== id) });
  const withoutTrees = (d: BoardData, ids: Set<string>) => ({ ...d, items: d.items.filter((i) => !ids.has(i.id) && !(i.parentId && ids.has(i.parentId))) });
  // Column edits apply to whichever set (task or subtask) holds the column.
  const mapColumns = (d: BoardData, fn: (cols: Column[]) => Column[]) => ({ ...d, columns: fn(d.columns), subColumns: fn(d.subColumns) });

  return {
    data,
    toast,
    setUpdateCount: (itemId: string, updates: number) =>
      setData((d) => ({ ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, updates } : i)) })),
    notify,
    refresh,

    renameBoard: (name: string) =>
      run((d) => ({ ...d, board: { ...d.board, name: name || "Untitled board" } }), async () => {
        await A.updateBoard(boardId, { name });
        router.refresh();
      }),
    setIcon: (icon: string) =>
      run((d) => ({ ...d, board: { ...d.board, icon } }), async () => {
        await A.updateBoard(boardId, { icon });
        router.refresh();
      }),
    setDescription: (description: string) =>
      run((d) => ({ ...d, board: { ...d.board, description } }), () => A.updateBoard(boardId, { description })),
    deleteBoard: async () => {
      await A.deleteBoard(boardId);
      router.replace("/");
      router.refresh();
    },
    leaveBoard: async () => {
      await A.leaveBoard(boardId);
      router.replace("/");
      router.refresh();
    },

    addGroup: () => {
      const id = crypto.randomUUID();
      const color = GROUP_COLORS[data.groups.length % GROUP_COLORS.length];
      const group: Group = { id, title: "New group", color, position: data.groups.length };
      run((d) => ({ ...d, groups: [...d.groups, group] }), () => A.addGroup(boardId, { id, title: group.title, color }));
      return id;
    },
    updateGroup: (id: string, patch: { title?: string; color?: string }) =>
      run(
        (d) => ({ ...d, groups: d.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) }),
        () => A.updateGroup(boardId, id, patch),
      ),
    deleteGroup: (id: string) => {
      if (data.groups.length <= 1) return notify("A board needs at least one group.");
      run(
        (d) => ({ ...d, groups: d.groups.filter((g) => g.id !== id), items: d.items.filter((i) => i.groupId !== id) }),
        () => A.deleteGroup(boardId, id),
      );
    },

    addItem: (groupId: string, name: string, values: Item["values"] = {}) => addItem(groupId, name, values),
    addSubtask: (parentId: string, name: string) => {
      const parent = data.items.find((i) => i.id === parentId);
      if (!parent) return null;
      return addItem(parent.groupId, name, {}, parentId);
    },
    renameItem: (id: string, name: string) =>
      run(patchItem(id, (i) => ({ ...i, name: name || "Untitled" })), () => A.updateItem(id, { name })),
    moveItem: (id: string, groupId: string) =>
      run(
        (d) => ({
          ...d,
          items: d.items.map((i) => (i.id === id ? { ...i, groupId, position: nextPos(d, groupId) } : i.parentId === id ? { ...i, groupId } : i)),
        }),
        () => A.updateItem(id, { groupId }),
      ),
    setValue: (itemId: string, columnId: string, value: CellValue) =>
      run(
        patchItem(itemId, (i) => ({ ...i, values: { ...i.values, [columnId]: value } })),
        () => A.setItemValue(itemId, columnId, value),
      ),
    deleteItem: (id: string) => run((d) => withoutTree(d, id), () => A.deleteItem(id)),
    archiveItem: (id: string) => run((d) => withoutTree(d, id), () => A.archiveItem(id)),
    restoreItem: async (id: string) => {
      await A.restoreItem(id);
      await refresh();
    },
    setAutomationCount: (automationCount: number) => setData((d) => ({ ...d, automationCount })),
    duplicateItem: (id: string) => {
      const newId = crypto.randomUUID();
      run(
        (d) => {
          const src = d.items.find((i) => i.id === id);
          if (!src) return d;
          return {
            ...d,
            items: [...d.items, { ...src, id: newId, name: `${src.name} (copy)`, createdAt: new Date().toISOString(), updates: 0 }],
          };
        },
        async () => ({ ...(await A.duplicateItem(id, newId)), refresh: true }), // pulls in copied subtasks
      );
      return newId;
    },

    addColumn: (type: ColumnType, scope: ColumnScope = "item") => {
      const id = crypto.randomUUID();
      const title = COLUMN_TYPES.find((c) => c.type === type)!.defaultTitle;
      const settings: ColumnSettings = type === "multiselect" ? { options: [] } : {};
      const key = scope === "subtask" ? "subColumns" : "columns";
      run(
        (d) => ({ ...d, [key]: [...d[key], { id, type, title, position: d[key].length, settings, scope }] }),
        () => A.addColumn(boardId, { id, type, title, settings, scope }),
      );
      return id;
    },
    renameColumn: (id: string, title: string) =>
      run(
        (d) => mapColumns(d, (cols) => cols.map((c) => (c.id === id ? { ...c, title: title || "Column" } : c))),
        () => A.renameColumn(boardId, id, title),
      ),
    setColumnSettings: (id: string, settings: ColumnSettings) =>
      run(
        (d) => mapColumns(d, (cols) => cols.map((c) => (c.id === id ? { ...c, settings } : c))),
        () => A.updateColumnSettings(boardId, id, settings),
      ),
    /** Turn a column into another type; values are converted where possible. */
    changeColumnType: (id: string, type: ColumnType) => {
      const col = [...data.columns, ...data.subColumns].find((c) => c.id === id);
      if (!col || col.type === type) return;
      const from = col.type;
      return run(
        (d) => ({
          ...mapColumns(d, (cols) => cols.map((c) => (c.id === id ? { ...c, type, settings: c.settings.width ? { width: c.settings.width } : {} } : c))),
          items: d.items.map((i) => {
            if (!(id in i.values)) return i;
            const v = convertValue(from, type, i.values[id]);
            const values = { ...i.values };
            if (v === null) delete values[id];
            else values[id] = v;
            return { ...i, values };
          }),
        }),
        () => A.changeColumnType(boardId, id, type),
      );
    },
    /** Move a column so it sits before another one (null: at the end). */
    moveColumn: (id: string, beforeId: string | null) => {
      const sub = data.subColumns.some((c) => c.id === id);
      const list = (sub ? data.subColumns : data.columns).filter((c) => c.id !== id);
      const col = (sub ? data.subColumns : data.columns).find((c) => c.id === id);
      if (!col) return;
      const at = beforeId ? list.findIndex((c) => c.id === beforeId) : -1;
      list.splice(at < 0 ? list.length : at, 0, col);
      const next = list.map((c, position) => ({ ...c, position }));
      return run(
        (d) => ({ ...d, [sub ? "subColumns" : "columns"]: next }),
        () => A.reorderColumns(boardId, next.map((c) => c.id)),
      );
    },
    deleteColumn: (id: string) =>
      run((d) => mapColumns(d, (cols) => cols.filter((c) => c.id !== id)), () => A.deleteColumn(boardId, id)),

    /* Bulk actions on a selection of tasks and/or subtasks. */
    bulkSetValue: (ids: string[], columnId: string, value: CellValue) => {
      const sub = data.subColumns.some((c) => c.id === columnId);
      const set = new Set(ids);
      return run(
        (d) => ({
          ...d,
          items: d.items.map((i) => (set.has(i.id) && Boolean(i.parentId) === sub ? { ...i, values: { ...i.values, [columnId]: value } } : i)),
        }),
        () => A.bulkSetValue(boardId, ids, columnId, value),
      );
    },
    bulkMove: (ids: string[], groupId: string) => {
      const set = new Set(ids);
      return run(
        (d) => ({
          ...d,
          items: d.items.map((i) =>
            (set.has(i.id) && !i.parentId) || (i.parentId && set.has(i.parentId) && !d.items.find((p) => p.id === i.parentId)?.parentId) ? { ...i, groupId } : i,
          ),
        }),
        () => A.bulkMove(boardId, ids, groupId),
      );
    },
    /** Drag-and-drop ordering: new positions, and a new group for a task moved across groups. */
    reorder: (updates: { id: string; position: number; groupId?: string }[]) => {
      if (!updates.length) return;
      const by = new Map(updates.map((u) => [u.id, u]));
      return run(
        (d) => ({
          ...d,
          items: d.items.map((i) => {
            const u = by.get(i.id);
            if (u) return { ...i, position: u.position, groupId: u.groupId ?? i.groupId };
            const parentMove = i.parentId ? by.get(i.parentId)?.groupId : undefined;
            return parentMove ? { ...i, groupId: parentMove } : i;
          }),
        }),
        () => A.reorderItems(boardId, updates),
      );
    },
    bulkArchive: (ids: string[]) => run((d) => withoutTrees(d, new Set(ids)), () => A.bulkArchive(boardId, ids)),
    bulkDelete: (ids: string[]) => run((d) => withoutTrees(d, new Set(ids)), () => A.bulkDelete(boardId, ids)),
    bulkDuplicate: (ids: string[]) =>
      run(
        (d) => d,
        async () => ({ ...(await A.bulkDuplicate(boardId, ids)), refresh: true }),
      ),

  };
}

export type BoardStore = ReturnType<typeof useBoard>;
