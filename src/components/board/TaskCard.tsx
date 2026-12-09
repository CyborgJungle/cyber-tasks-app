"use client";

import { ListChecks, MessageSquare, MoreHorizontal } from "lucide-react";
import type { Group, Item } from "@/lib/types";
import { DateCell, LabelCell, PersonCell } from "./cells";
import { firstOf, isDone, subtaskProgress } from "./helpers";
import type { BoardStore } from "./useBoard";

/**
 * Card used on the Kanban board and the mobile list.
 * context="kanban": the lane already shows status, so the card shows the group tag.
 * context="list": the group header is above, so the card shows the status pill.
 */
export function TaskCard({
  store,
  item,
  group,
  onOpen,
  context,
}: {
  store: BoardStore;
  item: Item;
  group?: Group;
  onOpen: () => void;
  context: "kanban" | "list";
}) {
  const { columns, members } = store.data;
  const status = firstOf(columns, "status");
  const priority = firstOf(columns, "priority");
  const person = firstOf(columns, "person");
  const date = firstOf(columns, "date");
  const notesCol = firstOf(columns, "text");
  const notes = notesCol ? item.values[notesCol.id] : null;
  const done = isDone(item, columns);
  const progress = subtaskProgress(store.data.items, item.id, store.data.subColumns);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget === e.target && onOpen()}
      className="group/card cursor-pointer rounded-2xl border border-line bg-surface p-4 shadow-card transition hover:border-line-2 hover:shadow-pop focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.995]"
    >
      <div className="flex items-center justify-between gap-2">
        {date ? (
          <DateCell
            value={item.values[date.id]}
            onChange={(v) => store.setValue(item.id, date.id, v)}
            variant="chip"
            done={done}
            title={date.title}
            prefix="Due:"
          />
        ) : (
          <span />
        )}
        <button
          aria-label={`Open ${item.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          className="-mr-1.5 grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
        >
          <MoreHorizontal size={18} />
        </button>
      </div>

      <h4 className={`mt-2.5 text-[15.5px] font-semibold leading-snug tracking-[-0.01em] ${done ? "text-ink-2" : ""}`}>
        {item.name}
      </h4>
      {notes ? <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-2">{String(notes)}</p> : null}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {context === "kanban" && group && (
          <span
            style={{ ["--c" as string]: group.color }}
            className="tint inline-flex h-6 items-center rounded-md px-2 text-xs font-medium"
          >
            {group.title}
          </span>
        )}
        {context === "list" && status && (
          <LabelCell
            column={status}
            value={item.values[status.id]}
            onChange={(v) => store.setValue(item.id, status.id, v)}
            onSettings={(s) => store.setColumnSettings(status.id, s)}
            variant="chip"
          />
        )}
      </div>

      {person && (
        <div className="mt-3 flex items-center justify-between">
          <span className="text-[13px] text-ink-3">Assigned to</span>
          <PersonCell
            value={item.values[person.id]}
            members={members}
            onChange={(v) => store.setValue(item.id, person.id, v)}
            variant="chip"
            title={person.title}
          />
        </div>
      )}

      <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
        {priority ? (
          <LabelCell
            column={priority}
            value={item.values[priority.id]}
            onChange={(v) => store.setValue(item.id, priority.id, v)}
            onSettings={(s) => store.setColumnSettings(priority.id, s)}
            variant="chip"
          />
        ) : (
          <span />
        )}
        <span className="ml-auto" />
        {progress && (
          <span
            aria-label={`${progress.done} of ${progress.total} subtasks done`}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium tabular-nums ${
              progress.done === progress.total ? "bg-success/12 text-success" : "border border-line text-ink-2"
            }`}
          >
            <ListChecks size={13} />
            {progress.done}/{progress.total}
          </span>
        )}
        <span
          className={`inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-xs tabular-nums ${
            item.updates ? "text-ink-2" : "text-ink-3"
          }`}
          aria-label={`${item.updates} updates`}
        >
          <MessageSquare size={13} />
          {item.updates}
        </span>
      </div>
    </div>
  );
}
