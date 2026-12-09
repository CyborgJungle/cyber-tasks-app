"use client";

import { Check, ListChecks, MessageSquare } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { doneKeyOf, findLabel } from "@/lib/constants";
import { daysBetween, deadlineOf, fromISO, toISO } from "@/lib/dates";
import type { Item } from "@/lib/types";
import { firstOf, isDone, subtaskProgress } from "./helpers";
import { LabelIcon } from "./icons";
import type { BoardStore } from "./useBoard";

/**
 * One task as a compact list row on phones: done circle, name, a line of small facts
 * (status, priority, subtasks, updates) and the due date with the owner on the right.
 */
export function MobileRow({
  store,
  item,
  onOpen,
  selecting,
  picked,
}: {
  store: BoardStore;
  item: Item;
  onOpen: () => void;
  selecting: boolean;
  picked: boolean;
}) {
  const { columns, members } = store.data;
  const status = firstOf(columns, "status");
  const priority = firstOf(columns, "priority");
  const person = firstOf(columns, "person");
  const dueCol = firstOf(columns, "date") ?? firstOf(columns, "timeline");
  const done = isDone(item, columns);
  const st = status ? findLabel(status, item.values[status.id]) : undefined;
  const pr = priority ? findLabel(priority, item.values[priority.id]) : undefined;
  const owner = person ? members.find((m) => m.id === item.values[person.id]) : undefined;
  const progress = subtaskProgress(store.data.items, item.id, store.data.subColumns);
  const due = dueCol ? deadlineOf(dueCol.type, item.values[dueCol.id]) : null;
  const diff = due ? daysBetween(toISO(new Date()), due) : null;
  const late = !done && diff !== null && diff < 0;
  const dueText =
    diff === null ? null : diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : late ? `${-diff}d late` : fromISO(due!).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget === e.target && onOpen()}
      className="flex min-h-[56px] cursor-pointer items-center gap-3 px-3 py-2 active:bg-surface-2/70"
    >
      {selecting ? (
        <span
          aria-hidden
          className={`grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-[1.5px] ${picked ? "border-accent bg-accent text-on-accent" : "border-line-2 text-transparent"}`}
        >
          <Check size={13} strokeWidth={3} />
        </span>
      ) : status ? (
        <button
          aria-label={done ? `Mark ${item.name} as not done` : `Mark ${item.name} as done`}
          onClick={(e) => {
            e.stopPropagation();
            store.setValue(item.id, status.id, done ? null : (doneKeyOf(status) ?? "done"));
          }}
          className={`-m-2 grid shrink-0 place-items-center p-2`}
        >
          <span className={`grid h-[22px] w-[22px] place-items-center rounded-full border-[1.5px] transition ${done ? "border-success bg-success text-white" : "border-line-2"}`}>
            {done && <Check size={13} strokeWidth={3} />}
          </span>
        </button>
      ) : null}

      <div className="min-w-0 flex-1">
        <p className={`truncate text-[15px] font-medium leading-snug ${done ? "text-ink-3 line-through" : ""}`}>{item.name}</p>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[12px] text-ink-3">
          {st && (
            <span style={{ ["--c" as string]: st.color }} className="tint inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium">
              <LabelIcon type="status" labelKey={st.key} done={st.done} size={11} />
              {st.label}
            </span>
          )}
          {pr && (
            <span style={{ ["--c" as string]: pr.color }} className="tint-text inline-flex shrink-0 items-center gap-0.5 text-[11.5px] font-medium">
              <LabelIcon type="priority" labelKey={pr.key} size={11} />
              {pr.label}
            </span>
          )}
          {progress && (
            <span className={`inline-flex shrink-0 items-center gap-0.5 tabular-nums ${progress.done === progress.total ? "text-success" : ""}`}>
              <ListChecks size={12} />
              {progress.done}/{progress.total}
            </span>
          )}
          {item.updates > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums">
              <MessageSquare size={11} />
              {item.updates}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        {owner ? <Avatar name={owner.name} email={owner.email} image={owner.image} size={22} /> : <span className="h-[22px]" />}
        {dueText && (
          <span className={`text-[11.5px] font-medium tabular-nums leading-none ${late ? "text-danger" : diff === 0 ? "text-accent" : "text-ink-3"}`}>{dueText}</span>
        )}
      </div>
    </div>
  );
}
