"use client";

import { useState } from "react";
import { Check, ChevronRight, ListChecks, Plus, X } from "lucide-react";
import { doneKeyOf } from "@/lib/constants";
import type { Item } from "@/lib/types";
import { DateCell, LabelCell, PersonCell } from "./cells";
import { firstOf, isDone, subtasksOf } from "./helpers";
import type { BoardStore } from "./useBoard";

/** Checklist-style subtasks inside the task drawer. Tap a subtask to open it with all of its fields. */
export function Subtasks({ store, parent, openItem }: { store: BoardStore; parent: Item; openItem: (id: string) => void }) {
  const { subColumns: columns, members } = store.data;
  const subs = subtasksOf(store.data.items, parent.id);
  const status = firstOf(columns, "status");
  const person = firstOf(columns, "person");
  const date = firstOf(columns, "date");
  const done = subs.filter((s) => isDone(s, columns)).length;
  const [draft, setDraft] = useState("");

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    store.addSubtask(parent.id, name);
    setDraft("");
  };

  return (
    <section aria-label="Subtasks" className="rounded-2xl border border-line bg-surface-2/50 p-3">
      <div className="flex items-center gap-2 px-1">
        <ListChecks size={16} className="text-ink-3" />
        <h3 className="text-[14px] font-semibold">Subtasks</h3>
        {subs.length > 0 && (
          <span className="text-xs tabular-nums text-ink-3">
            {done}/{subs.length}
          </span>
        )}
        {subs.length > 0 && (
          <div className="ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full rounded-full bg-success transition-all" style={{ width: `${(done / subs.length) * 100}%` }} />
          </div>
        )}
      </div>

      {subs.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {subs.map((s) => {
            const isDoneSub = isDone(s, columns);
            return (
              <li key={s.id} className="group/sub flex min-h-9 items-center gap-1.5 rounded-xl px-1 hover:bg-surface">
                {status ? (
                  <button
                    role="checkbox"
                    aria-checked={isDoneSub}
                    aria-label={isDoneSub ? `Mark ${s.name} as not done` : `Mark ${s.name} as done`}
                    onClick={() => store.setValue(s.id, status.id, isDoneSub ? null : (doneKeyOf(status) ?? "done"))}
                    className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border transition ${
                      isDoneSub ? "border-success bg-success text-on-accent" : "border-line-2 text-transparent hover:border-success hover:text-success"
                    }`}
                  >
                    <Check size={11} strokeWidth={3} />
                  </button>
                ) : (
                  <span className="w-[18px]" />
                )}
                {/* The name opens the subtask with all of its fields. */}
                <button
                  onClick={() => openItem(s.id)}
                  title="Open subtask"
                  className={`min-w-0 flex-1 truncate rounded-md px-1.5 py-1 text-left text-[13.5px] hover:text-accent ${isDoneSub ? "text-ink-3 line-through decoration-ink-3/60" : ""}`}
                >
                  {s.name}
                </button>
                <span className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  {status && (
                    <LabelCell column={status} value={s.values[status.id]} onChange={(v) => store.setValue(s.id, status.id, v)} variant="chip" title={status.title} />
                  )}
                  {date && (
                    <span className="max-sm:hidden">
                      <DateCell value={s.values[date.id]} onChange={(v) => store.setValue(s.id, date.id, v)} variant="chip" done={isDoneSub} title={date.title} />
                    </span>
                  )}
                  {person && (
                    <PersonCell value={s.values[person.id]} members={members} onChange={(v) => store.setValue(s.id, person.id, v)} variant="chip" title={person.title} />
                  )}
                </span>
                <button
                  aria-label={`Open ${s.name}`}
                  title="Open subtask"
                  onClick={() => openItem(s.id)}
                  className="grid h-8 w-7 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  aria-label={`Delete ${s.name}`}
                  title="Delete subtask"
                  onClick={() => store.deleteItem(s.id)}
                  className="grid h-8 w-7 shrink-0 place-items-center rounded-lg text-ink-3 opacity-0 hover:bg-surface-2 hover:text-danger focus:opacity-100 group-hover/sub:opacity-100 max-md:hidden"
                >
                  <X size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
        className="mt-1.5 flex items-center gap-1.5 rounded-xl px-1"
      >
        <Plus size={16} className="ml-0.5 shrink-0 text-ink-3" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={subs.length ? "Add another subtask" : "Break this task into subtasks"}
          aria-label="New subtask name"
          enterKeyHint="done"
          className="h-9 min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-3"
        />
        {draft.trim() && (
          <button className="h-8 rounded-lg bg-accent px-3 text-xs font-medium text-on-accent hover:bg-accent-hover">Add</button>
        )}
      </form>
    </section>
  );
}
