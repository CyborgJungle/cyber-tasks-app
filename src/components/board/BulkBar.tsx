"use client";

import { useEffect, useState } from "react";
import { Archive, ArrowLeft, CheckCircle2, ChevronRight, Copy, FolderInput, PenLine, Trash2, X } from "lucide-react";
import type { CellValue } from "@/db/schema";
import { doneKeyOf } from "@/lib/constants";
import type { Column, Item } from "@/lib/types";
import { ValueEditor } from "./cells";
import { firstOf } from "./helpers";
import { TYPE_ICON } from "./icons";
import type { BoardStore } from "./useBoard";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Floating bar for acting on every selected task and subtask at once. */
export function BulkBar({ store, selected, clear }: { store: BoardStore; selected: Set<string>; clear: () => void }) {
  const { items, columns, subColumns, groups, members } = store.data;
  const chosen = items.filter((i) => selected.has(i.id));
  const tasks = chosen.filter((i) => !i.parentId);
  const subs = chosen.filter((i) => i.parentId);
  const ids = chosen.map((i) => i.id);

  const [panel, setPanel] = useState<null | "set" | "move">(null);
  const [col, setCol] = useState<Column | null>(null);
  const [draft, setDraft] = useState<CellValue>(null);
  const [confirm, setConfirm] = useState(false);

  // Esc clears the selection, unless a popover or dialog is open on top.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.body.querySelector(":scope > .fixed.inset-0")) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (panel) setPanel(null);
      else clear();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [panel, clear]);

  useEffect(() => setConfirm(false), [selected]);

  if (!chosen.length) return null;

  const what =
    tasks.length && subs.length ? `${plural(tasks.length, "task")}, ${plural(subs.length, "subtask")}` : subs.length ? plural(subs.length, "subtask") : plural(tasks.length, "task");

  const taskStatus = firstOf(columns, "status");
  const subStatus = firstOf(subColumns, "status");
  const canDone = Boolean((taskStatus && tasks.length) || (subStatus && subs.length));
  const markDone = () => {
    if (taskStatus && tasks.length) store.bulkSetValue(tasks.map((i) => i.id), taskStatus.id, doneKeyOf(taskStatus) ?? "done");
    if (subStatus && subs.length) store.bulkSetValue(subs.map((i) => i.id), subStatus.id, doneKeyOf(subStatus) ?? "done");
    store.notify(`Marked ${what} done.`);
  };

  const pickColumn = (c: Column) => {
    setCol(c);
    setDraft(null);
  };
  const apply = (v: CellValue) => {
    if (!col) return;
    setDraft(v);
    store.bulkSetValue(ids, col.id, v);
  };
  const scopeCount = col ? (subColumns.some((c) => c.id === col.id) ? plural(subs.length, "subtask") : plural(tasks.length, "task")) : "";
  // A stand-in item so the regular cell editors can pick the value.
  const fake: Item = { id: "__bulk", groupId: "", parentId: null, name: "", position: 0, values: col ? { [col.id]: draft } : {}, createdAt: "", updates: 0 };

  const btn = "flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 sm:px-2.5 text-[13px] font-medium transition disabled:pointer-events-none disabled:opacity-40";

  return (
    // Sticky at the end of the board, so it floats centred over the board rather than the sidebar.
    <div className="pointer-events-none sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:bottom-6">
      <div className="pointer-events-auto relative max-w-full">
      {panel && (
        <div className="animate-pop-in absolute bottom-full left-0 right-0 mb-2 max-h-[55vh] min-w-72 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          <div className="flex items-center gap-1 px-1 pb-1">
            {panel === "set" && col && (
              <button aria-label="Back to columns" onClick={() => setCol(null)} className="grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink">
                <ArrowLeft size={15} />
              </button>
            )}
            <p className="flex-1 px-1.5 text-xs font-medium text-ink-3">
              {panel === "move" ? `Move ${plural(tasks.length, "task")} to` : col ? `${col.title} · applies to ${scopeCount}` : "Set a value"}
            </p>
            <button aria-label="Close" onClick={() => setPanel(null)} className="grid h-7 w-7 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink">
              <X size={15} />
            </button>
          </div>

          {panel === "move" &&
            groups.map((g) => (
              <button
                key={g.id}
                onClick={() => {
                  store.bulkMove(tasks.map((i) => i.id), g.id);
                  store.notify(`Moved ${plural(tasks.length, "task")} to ${g.title}.`);
                  setPanel(null);
                }}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-surface-2"
              >
                <span className="h-3 w-3 rounded-[4px]" style={{ background: g.color }} />
                {g.title}
              </button>
            ))}

          {panel === "set" && !col && (
            <>
              {tasks.length > 0 && <ColumnList title={subs.length ? "Task columns" : undefined} columns={columns} onPick={pickColumn} />}
              {subs.length > 0 && <ColumnList title={tasks.length ? "Subtask columns" : undefined} columns={subColumns} onPick={pickColumn} />}
            </>
          )}

          {panel === "set" && col && (
            <div className="space-y-2 p-1.5">
              <ValueEditor column={col} item={fake} members={members} variant="field" onChange={apply} onSettings={(s) => store.setColumnSettings(col.id, s)} />
              <button onClick={() => apply(null)} className="h-8 w-full rounded-lg text-[13px] text-ink-3 hover:bg-surface-2 hover:text-ink">
                Clear {col.title.toLowerCase()} on all
              </button>
            </div>
          )}
        </div>
      )}

      <div role="toolbar" aria-label="Bulk actions" className="animate-pop-in flex items-center gap-0.5 overflow-x-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop thin-scrollbar">
        <span className="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-accent/12 px-3 text-[13px] font-semibold text-accent" title={`${what} selected`}>
          <span className="sm:hidden">{chosen.length}</span>
          <span className="hidden sm:inline">{what} selected</span>
        </span>
        <button onClick={() => (setPanel(panel === "set" ? null : "set"), setCol(null))} aria-pressed={panel === "set"} className={`${btn} text-ink hover:bg-surface-2`}>
          <PenLine size={15} /> <span className="hidden sm:inline">Set value</span>
        </button>
        <button onClick={markDone} disabled={!canDone} className={`${btn} text-ink hover:bg-surface-2`}>
          <CheckCircle2 size={15} /> <span className="hidden sm:inline">Done</span>
        </button>
        <button
          onClick={() => setPanel(panel === "move" ? null : "move")}
          disabled={!tasks.length || groups.length < 2}
          title={subs.length && !tasks.length ? "Subtasks move with their task" : undefined}
          aria-pressed={panel === "move"}
          className={`${btn} text-ink hover:bg-surface-2`}
        >
          <FolderInput size={15} /> <span className="hidden sm:inline">Move</span>
        </button>
        <button
          onClick={() => {
            store.bulkDuplicate(ids);
            store.notify(`Duplicated ${what}.`);
          }}
          className={`${btn} text-ink hover:bg-surface-2`}
        >
          <Copy size={15} /> <span className="hidden sm:inline">Duplicate</span>
        </button>
        <button
          onClick={() => {
            store.bulkArchive(ids);
            store.notify(`Archived ${what}. Restore from the board menu.`);
            clear();
          }}
          className={`${btn} text-ink hover:bg-surface-2`}
        >
          <Archive size={15} /> <span className="hidden sm:inline">Archive</span>
        </button>
        <button
          onClick={() => {
            if (!confirm) return setConfirm(true);
            store.bulkDelete(ids);
            store.notify(`Deleted ${what}.`);
            clear();
          }}
          className={`${btn} ${confirm ? "bg-danger/15 text-danger" : "text-ink-2 hover:bg-danger/10 hover:text-danger"}`}
        >
          <Trash2 size={15} /> <span className={confirm ? "" : "hidden sm:inline"}>{confirm ? "Click to confirm" : "Delete"}</span>
        </button>
        <span className="mx-0.5 h-6 w-px shrink-0 bg-line" />
        <button aria-label="Clear selection" title="Clear selection (Esc)" onClick={clear} className={`${btn} text-ink-3 hover:bg-surface-2 hover:text-ink`}>
          <X size={16} />
        </button>
      </div>
      </div>
    </div>
  );
}

function ColumnList({ title, columns, onPick }: { title?: string; columns: Column[]; onPick: (c: Column) => void }) {
  return (
    <div className="pb-1">
      {title && <p className="px-2.5 pb-0.5 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{title}</p>}
      {columns.length === 0 && <p className="px-2.5 py-1.5 text-sm text-ink-3">No columns yet.</p>}
      {columns.map((c) => {
        const Icon = TYPE_ICON[c.type];
        return (
          <button key={c.id} onClick={() => onPick(c)} className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm hover:bg-surface-2">
            <Icon size={15} className="text-ink-3" />
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            <ChevronRight size={14} className="text-ink-3" />
          </button>
        );
      })}
    </div>
  );
}
