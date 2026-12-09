"use client";

import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, Trash2, X } from "lucide-react";
import { deleteItem, listArchived } from "@/app/actions";
import type { ArchivedItem } from "@/lib/types";
import { Sheet } from "./ui";
import type { BoardStore } from "./useBoard";

/** Archived tasks of a board: restore them, or delete them for good. */
export function ArchivedDialog({ store, onClose }: { store: BoardStore; onClose: () => void }) {
  const [list, setList] = useState<ArchivedItem[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const boardId = store.data.board.id;

  useEffect(() => {
    listArchived(boardId)
      .then(setList)
      .catch(() => setList([]));
  }, [boardId]);

  const restore = async (id: string) => {
    setList((l) => l?.filter((x) => x.id !== id) ?? null);
    await store.restoreItem(id);
    store.notify("Task restored.");
  };
  const remove = async (id: string) => {
    if (confirm !== id) return setConfirm(id);
    setList((l) => l?.filter((x) => x.id !== id) ?? null);
    await deleteItem(id);
  };

  return (
    <Sheet onClose={onClose} label="Archived tasks">
      <div className="flex items-center gap-2 border-b border-line px-5 py-4">
        <Archive size={18} className="text-ink-3" />
        <h2 className="text-[17px] font-semibold">Archived tasks</h2>
        <button aria-label="Close" onClick={onClose} className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-ink-2 hover:bg-surface-3">
          <X size={18} />
        </button>
      </div>
      <div className="thin-scrollbar flex-1 overflow-y-auto p-3">
        {list === null ? (
          <p className="p-3 text-sm text-ink-3">Loading…</p>
        ) : list.length === 0 ? (
          <p className="p-3 text-sm text-ink-3">Nothing archived. Archive tasks from the task panel or with an automation.</p>
        ) : (
          <ul className="space-y-1">
            {list.map((a) => (
              <li key={a.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.name}</p>
                  <p className="text-xs text-ink-3">
                    {a.groupTitle} · archived {new Date(a.archivedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                  </p>
                </div>
                <button onClick={() => restore(a.id)} className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-accent/10">
                  <ArchiveRestore size={15} /> Restore
                </button>
                <button
                  onClick={() => remove(a.id)}
                  onBlur={() => setConfirm(null)}
                  aria-label={`Delete ${a.name} permanently`}
                  className={`grid h-9 place-items-center rounded-lg text-xs font-medium ${confirm === a.id ? "bg-danger/12 px-2 text-danger" : "w-9 text-ink-3 hover:text-danger"}`}
                >
                  {confirm === a.id ? "Delete forever?" : <Trash2 size={15} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
