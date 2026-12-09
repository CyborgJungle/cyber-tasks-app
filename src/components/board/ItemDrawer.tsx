"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, ChevronLeft, Copy, FolderInput, Send, Trash2, X, Zap } from "lucide-react";
import { addItemUpdate, listItemUpdates } from "@/app/actions";
import type { ItemUpdate } from "@/lib/types";
import { Avatar } from "../Avatar";
import { ValueEditor } from "./cells";
import { columnsFor, isDone } from "./helpers";
import { TYPE_ICON } from "./icons";
import { Subtasks } from "./Subtasks";
import { MenuButton, Popover, Sheet } from "./ui";
import type { BoardStore } from "./useBoard";

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function ItemDrawer({
  store,
  itemId,
  onClose,
  openItem,
  autoFocusName = false,
}: {
  store: BoardStore;
  itemId: string;
  onClose: () => void;
  openItem: (id: string) => void;
  autoFocusName?: boolean;
}) {
  const { groups, members } = store.data;
  const item = store.data.items.find((i) => i.id === itemId);
  const [name, setName] = useState(item?.name ?? "");
  const [updates, setUpdates] = useState<ItemUpdate[] | null>(null);
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const moveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    listItemUpdates(itemId)
      .then((u) => alive && setUpdates(u))
      .catch(() => alive && setUpdates([]));
    return () => {
      alive = false;
    };
  }, [itemId]);

  useEffect(() => {
    if (item) setName(item.name);
    // only sync when switching items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId]);

  if (!item) return null;
  const group = groups.find((g) => g.id === item.groupId);
  const parent = item.parentId ? store.data.items.find((i) => i.id === item.parentId) : null;
  // Subtasks show their own column set.
  const columns = columnsFor(store.data, item);
  const done = isDone(item, columns);

  const post = async () => {
    if (!draft.trim()) return;
    setPosting(true);
    try {
      const { updates: next, ran } = await addItemUpdate(itemId, draft);
      setUpdates(next);
      store.setUpdateCount(itemId, next.length);
      setDraft("");
      if (ran.length) {
        store.notify(`⚡ ${ran.join(", ")}`);
        store.refresh();
      }
    } catch {
      store.notify("Couldn't post the update.");
    } finally {
      setPosting(false);
    }
  };

  return (
    <Sheet onClose={onClose} side label={`Task: ${item.name}`}>
      <div className="flex items-start gap-3 border-b border-line px-5 pb-5 pt-7 md:px-8">
        <div className="min-w-0 flex-1">
          {parent ? (
            <button
              onClick={() => openItem(parent.id)}
              className="mb-2 inline-flex h-7 max-w-full items-center gap-1 rounded-lg bg-surface-2 px-2 text-xs font-medium text-ink-2 hover:bg-surface-3 hover:text-ink"
            >
              <ChevronLeft size={14} className="shrink-0" />
              <span className="text-ink-3">Subtask of</span>
              <span className="truncate">{parent.name}</span>
            </button>
          ) : (
            <button
              ref={moveRef}
              onClick={() => setMoveOpen(true)}
              style={{ ["--c" as string]: group?.color ?? "#9898a2" }}
              className="tint mb-2 inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium"
            >
              {group?.title}
              <FolderInput size={12} className="opacity-70" />
            </button>
          )}
          <textarea
            aria-label="Task name"
            value={name}
            rows={1}
            autoFocus={autoFocusName}
            onFocus={(e) => autoFocusName && e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() !== item.name && store.renameItem(item.id, name.trim())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            className="field-sizing-content w-full resize-none rounded-lg bg-transparent text-[20px] font-semibold leading-snug tracking-[-0.02em] outline-none focus:ring-4 focus:ring-accent/10"
          />
        </div>
        <button aria-label="Close" onClick={onClose} className="-mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink">
          <X size={18} />
        </button>
      </div>

      {moveOpen && (
        <Popover anchor={moveRef.current} onClose={() => setMoveOpen(false)} title="Move to group" width={240}>
          {groups.map((g) => (
            <MenuButton
              key={g.id}
              active={g.id === item.groupId}
              onClick={() => {
                if (g.id !== item.groupId) store.moveItem(item.id, g.id);
                setMoveOpen(false);
              }}
            >
              <span className="h-3 w-3 rounded-[4px]" style={{ background: g.color }} />
              {g.title}
            </MenuButton>
          ))}
        </Popover>
      )}

      <div className="thin-scrollbar flex-1 overflow-y-auto">
        <div className="px-5 pb-8 pt-6 md:px-8">
          <div className="space-y-1.5">
          {columns.map((c) => {
            const Icon = TYPE_ICON[c.type];
            return (
              <div key={c.id} className="grid grid-cols-[104px_1fr] items-center gap-3 sm:grid-cols-[120px_1fr]">
                <span className="flex items-center gap-2 truncate text-[13px] text-ink-3">
                  <Icon size={14} className="shrink-0 text-ink-3" />
                  {c.title}
                </span>
                <ValueEditor
                  column={c}
                  item={item}
                  members={members}
                  done={done}
                  variant="field"
                  onChange={(v) => store.setValue(item.id, c.id, v)}
                  onSettings={(s) => store.setColumnSettings(c.id, s)}
                />
              </div>
            );
          })}
          </div>
          {!item.parentId && (
            <div className="mt-6">
              <Subtasks store={store} parent={item} openItem={openItem} />
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              onClick={() => {
                store.duplicateItem(item.id);
                store.notify("Task duplicated.");
              }}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink shadow-card hover:bg-surface-2"
            >
              <Copy size={15} /> Duplicate
            </button>
            <button
              onClick={() => {
                store.archiveItem(item.id);
                store.notify("Task archived. Restore it from the board menu.");
                onClose();
              }}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink shadow-card hover:bg-surface-2"
            >
              <Archive size={15} /> Archive
            </button>
            <button
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true);
                store.deleteItem(item.id);
                onClose();
              }}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium shadow-card ${
                confirmDelete ? "border-danger/60 bg-danger/15 text-danger" : "border-line text-ink-2 hover:border-danger/50 hover:text-danger"
              }`}
            >
              <Trash2 size={15} /> {confirmDelete ? "Tap again to delete" : "Delete"}
            </button>
          </div>
        </div>

        <div className="border-t border-line px-5 pb-10 pt-6 md:px-8">
          <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold">Updates {updates?.length ? <span className="grid h-5 min-w-5 place-items-center rounded-md bg-surface-2 px-1 text-xs font-medium text-ink-2">{updates.length}</span> : null}</h3>
          {updates === null ? (
            <p className="text-sm text-ink-3">Loading…</p>
          ) : updates.length === 0 ? (
            <p className="text-sm text-ink-3">No updates yet. Share progress, links or blockers.</p>
          ) : (
            <ul className="space-y-3">
              {updates.map((u) => (
                <li key={u.id} className="rounded-2xl border border-line bg-surface-2 p-3.5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <Avatar name={u.user.name} image={u.user.image} size={24} />
                    <span className="text-sm font-medium">{u.user.name ?? "Someone"}</span>
                    {u.automation && (
                      <span title={`Posted by the automation “${u.automation}”`} className="inline-flex h-5 items-center gap-1 rounded-md bg-accent/10 px-1.5 text-[11px] font-medium text-accent">
                        <Zap size={11} /> Automation
                      </span>
                    )}
                    <span className="ml-auto text-[11px] text-ink-3">{timeAgo(u.createdAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm text-ink">{u.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          post();
        }}
        className="flex items-end gap-2 border-t border-line bg-surface px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-8"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) post();
          }}
          rows={1}
          placeholder="Write an update…"
          aria-label="Write an update"
          className="field-sizing-content max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm outline-none placeholder:text-ink-3 focus:border-accent/60 focus:bg-surface focus:ring-4 focus:ring-accent/10"
        />
        <button
          disabled={posting || !draft.trim()}
          aria-label="Post update"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent shadow-card hover:bg-accent-hover disabled:opacity-40"
        >
          <Send size={17} />
        </button>
      </form>
    </Sheet>
  );
}
