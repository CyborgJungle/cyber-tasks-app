"use client";

import { useEffect, useRef, useState } from "react";
import { CircleCheck, GripVertical, Plus, Trash2 } from "lucide-react";
import type { ColumnSettings, SelectOption } from "@/db/schema";
import { LABEL_COLORS, labelsOf, toOption } from "@/lib/constants";
import type { Column } from "@/lib/types";

const tint = (color: string) => ({ ["--c" as string]: color }) as React.CSSProperties;

/**
 * Edit the labels of a status / priority / multi-select column:
 * rename, recolour, add, delete, reorder (drag), and — for status — mark which label means "completed".
 * Every change saves immediately.
 */
export function LabelEditor({
  column,
  onSettings,
  onDone,
}: {
  column: Column;
  onSettings: (s: ColumnSettings) => void;
  onDone?: () => void;
}) {
  const options: SelectOption[] = labelsOf(column).map(toOption);
  const [palette, setPalette] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const isStatus = column.type === "status";
  const noun = column.type === "multiselect" ? "option" : "label";

  const save = (next: SelectOption[]) => onSettings({ ...column.settings, options: next });
  const patch = (id: string, p: Partial<SelectOption>) => save(options.map((o) => (o.id === id ? { ...o, ...p } : o)));

  const add = () => {
    const used = new Set(options.map((o) => o.color));
    const color = LABEL_COLORS.find((c) => !used.has(c)) ?? LABEL_COLORS[options.length % LABEL_COLORS.length];
    const id = crypto.randomUUID().slice(0, 8);
    save([...options, { id, label: `New ${noun}`, color }]);
    setFocusId(id);
  };

  const remove = (id: string) => {
    if (confirm !== id) return setConfirm(id);
    setConfirm(null);
    save(options.filter((o) => o.id !== id));
  };

  const toggleDone = (id: string) =>
    save(options.map((o) => ({ ...o, done: o.id === id ? !o.done : false })).map(({ done, ...o }) => (done ? { ...o, done } : o)));

  const moveTo = (from: string, to: string) => {
    if (from === to) return;
    const list = [...options];
    const a = list.findIndex((o) => o.id === from);
    const b = list.findIndex((o) => o.id === to);
    const [moved] = list.splice(a, 1);
    list.splice(b, 0, moved);
    save(list);
  };

  return (
    <div className="p-1">
      <ul className="space-y-1">
        {options.map((o) => (
          <li
            key={o.id}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              moveTo(drag, o.id);
            }}
            className={`rounded-xl ${drag === o.id ? "opacity-50" : ""}`}
          >
            <div className="flex items-center gap-1">
              <span
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  setDrag(o.id);
                }}
                onDragEnd={() => setDrag(null)}
                aria-hidden
                title="Drag to reorder"
                className="grid h-8 w-5 shrink-0 cursor-grab place-items-center text-ink-3/60 hover:text-ink-2 active:cursor-grabbing"
              >
                <GripVertical size={14} />
              </span>
              <button
                type="button"
                aria-label={`Change colour of ${o.label}`}
                aria-expanded={palette === o.id}
                onClick={() => setPalette(palette === o.id ? null : o.id)}
                style={{ background: o.color }}
                className="h-7 w-7 shrink-0 rounded-lg ring-offset-2 ring-offset-surface transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-accent"
              />
              <LabelName
                value={o.label}
                color={o.color}
                autoFocus={focusId === o.id}
                onSave={(label) => patch(o.id, { label })}
              />
              {isStatus && (
                <button
                  type="button"
                  aria-pressed={Boolean(o.done)}
                  aria-label={o.done ? `${o.label} marks tasks as done` : `Use ${o.label} to mark tasks as done`}
                  title={o.done ? "This label marks a task as done" : "Use this label to mark tasks as done"}
                  onClick={() => toggleDone(o.id)}
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition ${
                    o.done ? "text-success" : "text-ink-3/50 hover:bg-surface-2 hover:text-ink-2"
                  }`}
                >
                  <CircleCheck size={16} />
                </button>
              )}
              <button
                type="button"
                aria-label={confirm === o.id ? `Confirm delete ${o.label}` : `Delete ${o.label}`}
                onClick={() => remove(o.id)}
                onBlur={() => setConfirm((c) => (c === o.id ? null : c))}
                className={`grid h-8 shrink-0 place-items-center rounded-lg text-xs font-medium transition ${
                  confirm === o.id ? "bg-danger/12 px-2 text-danger" : "w-8 text-ink-3 hover:bg-surface-2 hover:text-danger"
                }`}
              >
                {confirm === o.id ? "Delete?" : <Trash2 size={14} />}
              </button>
            </div>
            {palette === o.id && (
              <div className="ml-6 mt-1.5 grid grid-cols-8 gap-1.5 rounded-xl bg-surface-2 p-2">
                {LABEL_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={o.color === c}
                    onClick={() => {
                      patch(o.id, { color: c });
                      setPalette(null);
                    }}
                    style={{ background: c }}
                    className={`aspect-square rounded-md transition hover:scale-110 ${o.color === c ? "ring-2 ring-ink ring-offset-2 ring-offset-surface-2" : ""}`}
                  />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {options.length === 0 && <p className="px-2 py-2 text-sm text-ink-3">No {noun}s yet.</p>}

      <div className="mt-2 flex items-center gap-2 border-t border-line pt-2">
        <button type="button" onClick={add} className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-accent/10">
          <Plus size={16} /> New {noun}
        </button>
        {onDone && (
          <button type="button" onClick={onDone} className="ml-auto h-9 rounded-lg bg-accent px-3.5 text-sm font-medium text-on-accent hover:bg-accent-hover">
            Done
          </button>
        )}
      </div>
      {isStatus && (
        <p className="mt-2 px-1 text-[11.5px] leading-snug text-ink-3">
          <CircleCheck size={11} className="-mt-0.5 mr-1 inline text-success" />
          marks the label that completes a task. Deleting a label clears it from tasks that use it.
        </p>
      )}
    </div>
  );
}

function LabelName({ value, color, autoFocus, onSave }: { value: string; color: string; autoFocus: boolean; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (!autoFocus) return;
    // wait a frame so the popover has positioned itself before focusing
    const id = requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [autoFocus]);
  const commit = () => {
    const v = draft.trim().slice(0, 40);
    if (!v) return setDraft(value);
    if (v !== value) onSave(v);
  };
  return (
    <input
      ref={ref}
      value={draft}
      aria-label="Label name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      style={tint(color)}
      className="tint h-8 min-w-0 flex-1 rounded-lg px-2.5 text-[13px] font-medium outline-none focus:ring-2 focus:ring-[var(--c)]"
    />
  );
}
