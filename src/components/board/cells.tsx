"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarRange, Check, Clock, Pencil, Plus, Star, UserRound, X } from "lucide-react";
import type { CellValue, ColumnSettings, SelectOption } from "@/db/schema";
import { EMPTY_LABEL_COLOR, MAX_RATING, OPTION_COLORS, findLabel, labelsOf } from "@/lib/constants";
import { formatRangeValue, parseRange } from "@/lib/dates";
import type { Column, Item, Member } from "@/lib/types";
import { Avatar } from "../Avatar";
import { Calendar, RangeCalendar } from "./DatePicker";
import { LabelEditor } from "./LabelEditor";
import { LabelIcon } from "./icons";
import { MenuButton, Popover } from "./ui";

export type Variant = "cell" | "field" | "chip";

const tint = (color: string) => ({ ["--c" as string]: color }) as React.CSSProperties;
const RATING_COLOR = "#f5a524";

export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function formatDate(iso: string, withYear = false) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const showYear = withYear || y !== new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(showYear ? { year: "numeric" } : {}) });
}

export const hasValue = (v: unknown) =>
  v !== null && v !== undefined && v !== "" && v !== 0 && !(Array.isArray(v) && v.length === 0);

const cellButton = "flex h-full w-full items-center justify-center px-2 outline-none hover:bg-surface-3/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40";

/* ---------------------------------------------------------------- Labels */

/** Status / priority pill with label picker. "Edit labels" turns the picker into the label editor. */
export function LabelCell({
  column,
  value,
  onChange,
  onSettings,
  variant = "cell",
  title,
}: {
  column: Column;
  value: unknown;
  onChange: (v: string | null) => void;
  onSettings?: (s: ColumnSettings) => void;
  variant?: Variant;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const type = column.type;
  const name = title ?? column.title;
  const label = findLabel(column, value);
  const labels = labelsOf(column);

  const openPicker = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setEditing(false);
  };
  const aria = `${name}: ${label?.label ?? "empty"}`;
  const pill = label && (
    <span
      style={tint(label.color)}
      className={`tint inline-flex max-w-full items-center gap-1.5 rounded-full font-medium ${variant === "chip" ? "h-7 px-2.5 text-xs" : "h-7 px-2.5 text-[12.5px]"}`}
    >
      <LabelIcon type={type} labelKey={label.key} done={label.done} size={13} />
      <span className="truncate">{label.label}</span>
    </span>
  );

  let trigger: React.ReactNode;
  if (variant === "field") {
    trigger = (
      <button
        ref={ref}
        type="button"
        aria-label={aria}
        onClick={openPicker}
        style={label ? tint(label.color) : undefined}
        className={`flex h-9 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium transition ${
          label ? "tint" : "border border-line text-ink-3 hover:border-line-2 hover:text-ink-2"
        }`}
      >
        {label && <LabelIcon type={type} labelKey={label.key} done={label.done} />}
        {label?.label ?? "Empty"}
      </button>
    );
  } else if (variant === "chip") {
    trigger = (
      <button ref={ref} type="button" aria-label={aria} onClick={openPicker} className="inline-flex max-w-full">
        {pill ?? (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed border-line-2 px-2.5 text-xs text-ink-3">
            <Plus size={13} /> {name}
          </span>
        )}
      </button>
    );
  } else {
    trigger = (
      <button ref={ref} type="button" aria-label={aria} onClick={openPicker} className={cellButton}>
        {pill}
      </button>
    );
  }

  return (
    <>
      {trigger}
      {open && (
        <Popover anchor={ref.current} onClose={close} title={editing ? `Edit ${name.toLowerCase()} labels` : name} width={editing ? 320 : 240}>
          {editing && onSettings ? (
            <LabelEditor column={column} onSettings={onSettings} onDone={() => setEditing(false)} />
          ) : (
            <div className="space-y-0.5">
              {labels.map((l) => (
                <button
                  key={l.key}
                  onClick={() => {
                    onChange(l.key);
                    close();
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 hover:bg-surface-2 md:min-h-10"
                >
                  <span style={tint(l.color)} className="tint inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium">
                    <LabelIcon type={type} labelKey={l.key} done={l.done} size={13} />
                    <span className="truncate">{l.label}</span>
                  </span>
                  {l.key === value && <Check size={16} className="ml-auto shrink-0 text-accent" />}
                </button>
              ))}
              {labels.length === 0 && <p className="px-2.5 py-2 text-sm text-ink-3">No labels yet.</p>}
              {(label || onSettings) && <div className="!my-1.5 h-px bg-line" />}
              {label && (
                <MenuButton
                  onClick={() => {
                    onChange(null);
                    close();
                  }}
                >
                  <X size={15} className="text-ink-3" /> Clear
                </MenuButton>
              )}
              {onSettings && (
                <MenuButton onClick={() => setEditing(true)}>
                  <Pencil size={15} className="text-ink-3" /> Edit labels
                </MenuButton>
              )}
            </div>
          )}
        </Popover>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Person */

export function PersonCell({
  value,
  members,
  onChange,
  variant = "cell",
  title,
}: {
  value: unknown;
  members: Member[];
  onChange: (v: string | null) => void;
  variant?: Variant;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const person = members.find((m) => m.id === value);

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`${title}: ${person?.name ?? person?.email ?? "unassigned"}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          variant === "cell"
            ? cellButton
            : variant === "chip"
              ? "flex h-7 items-center rounded-full"
              : "flex h-9 w-full items-center gap-2 rounded-lg border border-line px-3 text-sm hover:border-line-2"
        }
      >
        {person ? (
          <>
            <Avatar name={person.name} email={person.email} image={person.image} size={26} />
            {variant === "field" && <span className="truncate">{person.name ?? person.email}</span>}
          </>
        ) : variant === "cell" ? null : (
          <>
            <span className="grid h-[26px] w-[26px] place-items-center rounded-full border border-dashed border-line-2 text-ink-3">
              <UserRound size={13} />
            </span>
            {variant === "field" && <span className="text-ink-3">Unassigned</span>}
          </>
        )}
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={title} width={260}>
          {members.map((m) => (
            <MenuButton
              key={m.id}
              active={m.id === value}
              onClick={() => {
                onChange(m.id);
                setOpen(false);
              }}
            >
              <Avatar name={m.name} email={m.email} image={m.image} size={26} />
              <span className="min-w-0 flex-1 truncate">{m.name ?? m.email}</span>
              {m.id === value && <Check size={15} />}
            </MenuButton>
          ))}
          {Boolean(value) && (
            <MenuButton
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              <X size={16} className="text-ink-3" /> Unassign
            </MenuButton>
          )}
        </Popover>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Date */

export function DateCell({
  value,
  onChange,
  variant = "cell",
  done = false,
  title,
  prefix,
}: {
  value: unknown;
  onChange: (v: string | null) => void;
  variant?: Variant;
  done?: boolean;
  title: string;
  prefix?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const iso = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const overdue = Boolean(iso && !done && iso < todayISO());
  const today = iso === todayISO();
  const toneStyle = overdue ? tint("#ef4444") : today ? tint("#f59e0b") : undefined;
  const label = iso ? `${prefix ? `${prefix} ` : ""}${formatDate(iso, variant === "field")}` : "";

  const openPicker = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(true);
  };

  const chip = iso && (
    <span
      style={toneStyle}
      className={`inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] ${toneStyle ? "tint" : "bg-surface-2 text-ink-2"}`}
    >
      <Clock size={13} className="shrink-0 opacity-80" />
      <span className={`truncate ${done ? "line-through opacity-60" : ""}`}>{label}</span>
    </span>
  );

  let trigger: React.ReactNode;
  if (variant === "field") {
    trigger = (
      <div className="flex h-9 w-full items-center rounded-lg border border-line px-3 hover:border-line-2">
        <button
          ref={ref}
          type="button"
          aria-label={`${title}: ${iso ? formatDate(iso, true) : "no date"}`}
          onClick={openPicker}
          className={`flex h-full min-w-0 flex-1 items-center gap-1.5 text-sm ${iso ? (overdue ? "text-danger" : "text-ink") : "text-ink-3"}`}
        >
          <Clock size={14} className="shrink-0 opacity-80" />
          {iso ? label : "Pick a date"}
        </button>
        {iso && (
          <button
            type="button"
            aria-label={`Clear ${title}`}
            onClick={() => onChange(null)}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-ink-3 hover:text-ink"
          >
            <X size={14} />
          </button>
        )}
      </div>
    );
  } else if (variant === "chip") {
    trigger = (
      <button ref={ref} type="button" aria-label={`${title}: ${iso ? formatDate(iso, true) : "no date"}`} onClick={openPicker} className="inline-flex min-w-0">
        {chip ?? (
          <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed border-line-2 px-2.5 text-[12.5px] text-ink-3">
            <Clock size={13} /> Date
          </span>
        )}
      </button>
    );
  } else {
    trigger = (
      <button ref={ref} type="button" aria-label={`${title}: ${iso ? formatDate(iso, true) : "no date"}`} onClick={openPicker} className={cellButton}>
        {chip}
      </button>
    );
  }

  return (
    <>
      {trigger}
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={title} width={336}>
          <Calendar
            value={iso}
            onPick={(d) => {
              onChange(d);
              setOpen(false);
            }}
            onClear={() => {
              onChange(null);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Text */

/** Long text: a one-line preview in the table that opens a roomy editor. */
export function TextCell({
  value,
  onChange,
  variant = "cell",
  title,
}: {
  value: unknown;
  onChange: (v: string | null) => void;
  variant?: Variant;
  title: string;
}) {
  const current = value === null || value === undefined ? "" : String(value);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);

  if (variant === "field") return <TextArea value={current} onSave={(v) => onChange(v || null)} title={title} />;

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`${title}: ${current || "empty"}`}
        title={current || undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          variant === "chip"
            ? "line-clamp-2 text-left text-[13px] text-ink-2"
            : `${cellButton} ${current ? "!justify-start px-3 text-left" : ""}`
        }
      >
        {current ? <span className="block min-w-0 truncate text-[13px] text-ink-2">{current}</span> : null}
      </button>
      {open && (
        <LongTextEditor
          anchor={ref.current}
          title={title}
          value={current}
          onSave={(v) => v !== current && onChange(v || null)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function LongTextEditor({
  anchor,
  title,
  value,
  onSave,
  onClose,
}: {
  anchor: HTMLElement | null;
  title: string;
  value: string;
  onSave: (v: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  const close = () => {
    if (!cancelled.current) onSave(draft.trim());
    onClose();
  };
  return (
    <Popover anchor={anchor} onClose={close} title={title} width={380}>
      <div className="p-1">
        <textarea
          autoFocus
          aria-label={title}
          value={draft}
          placeholder="Write something…"
          onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              close();
            }
            if (e.key === "Escape") cancelled.current = true;
          }}
          className="field-sizing-content block max-h-[50vh] min-h-32 w-full resize-none rounded-xl border border-line bg-surface px-3 py-2.5 text-sm leading-relaxed outline-none placeholder:text-ink-3 focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="hidden text-xs text-ink-3 md:block">⌘↵ to save · Esc to cancel</span>
          <button
            type="button"
            onClick={close}
            className="ml-auto h-9 rounded-lg bg-accent px-3.5 text-sm font-medium text-on-accent hover:bg-accent-hover"
          >
            Save
          </button>
        </div>
      </div>
    </Popover>
  );
}

/** Auto-growing textarea for the task drawer, so the whole text is visible. */
function TextArea({ value, onSave, title }: { value: string; onSave: (v: string) => void; title: string }) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);
  return (
    <textarea
      aria-label={title}
      value={draft}
      placeholder="Add text"
      rows={1}
      onFocus={() => setFocused(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        if (draft.trim() !== value) onSave(draft.trim());
      }}
      className="field-sizing-content block max-h-80 min-h-9 w-full resize-none rounded-lg border border-line bg-surface px-3 py-1.5 text-sm leading-relaxed outline-none placeholder:text-ink-3 hover:border-line-2 focus:border-accent focus:ring-4 focus:ring-accent/10"
    />
  );
}

/* ---------------------------------------------------------------- Number */

export function NumberCell({
  value,
  onChange,
  variant = "cell",
  title,
}: {
  value: unknown;
  onChange: (v: number | null) => void;
  variant?: Variant;
  title: string;
}) {
  const current = typeof value === "number" ? String(value) : "";
  const [draft, setDraft] = useState(current);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(current);
  }, [current, focused]);

  const commit = () => {
    setFocused(false);
    const v = draft.trim();
    if (v === current) return;
    const n = Number(v.replace(",", "."));
    onChange(v === "" || !Number.isFinite(n) ? null : n);
  };

  return (
    <div className="relative h-full w-full">
      <input
        aria-label={title}
        value={draft}
        inputMode="decimal"
        placeholder={variant === "field" ? "0" : ""}
        onClick={(e) => e.stopPropagation()}
        onFocus={() => setFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(current);
            e.currentTarget.blur();
          }
        }}
        className={
          variant === "cell"
            ? "h-full w-full bg-transparent px-3 text-center text-[13px] tabular-nums text-ink-2 outline-none focus:bg-surface focus:text-ink focus:ring-2 focus:ring-inset focus:ring-accent/40"
            : "h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm tabular-nums outline-none placeholder:text-ink-3 hover:border-line-2 focus:border-accent focus:ring-4 focus:ring-accent/10"
        }
      />
    </div>
  );
}

/* ---------------------------------------------------------------- Multi-select */

function OptionChip({ option, size = "sm" }: { option: SelectOption; size?: "sm" | "md" }) {
  return (
    <span
      style={tint(option.color)}
      className={`tint inline-flex max-w-full shrink-0 items-center rounded-md font-medium ${size === "md" ? "h-7 px-2.5 text-[13px]" : "h-6 px-2 text-xs"}`}
    >
      <span className="truncate">{option.label}</span>
    </span>
  );
}

export function MultiSelectCell({
  column,
  value,
  onChange,
  onSettings,
  variant = "cell",
}: {
  column: Column;
  value: unknown;
  onChange: (v: string[] | null) => void;
  onSettings?: (s: ColumnSettings) => void;
  variant?: Variant;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const options = column.settings.options ?? [];
  const selectedIds = Array.isArray(value) ? value : [];
  const selected = selectedIds.map((id) => options.find((o) => o.id === id)).filter((o): o is SelectOption => Boolean(o));
  const visible = variant === "cell" ? selected.slice(0, 2) : selected;
  const more = selected.length - visible.length;

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`${column.title}: ${selected.map((o) => o.label).join(", ") || "empty"}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          variant === "field"
            ? `flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left text-sm ${
                selected.length ? "border-line hover:border-line-2" : "border-line text-ink-3 hover:border-line-2"
              }`
            : `${cellButton} gap-1 overflow-hidden`
        }
      >
        {selected.length ? (
          <>
            {visible.map((o) => (
              <OptionChip key={o.id} option={o} />
            ))}
            {more > 0 && <span className="shrink-0 rounded-md bg-surface-2 px-1.5 text-xs font-medium leading-6 text-ink-2">+{more}</span>}
          </>
        ) : variant === "field" ? (
          <span className="px-0.5">Empty</span>
        ) : null}
      </button>
      {open && (
        <OptionPicker
          anchor={ref.current}
          column={column}
          onSettings={onSettings}
          title={column.title}
          options={options}
          selected={selectedIds}
          onChange={(ids) => onChange(ids.length ? ids : null)}
          onOptions={(next) => onSettings?.({ ...column.settings, options: next })}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function OptionPicker({
  anchor,
  column,
  onSettings,
  title,
  options,
  selected,
  onChange,
  onOptions,
  onClose,
}: {
  anchor: HTMLElement | null;
  column: Column;
  onSettings?: (s: ColumnSettings) => void;
  title: string;
  options: SelectOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  onOptions: (options: SelectOption[]) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const q = query.trim();
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const exact = options.find((o) => o.label.toLowerCase() === q.toLowerCase());

  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const create = () => {
    if (!q) return;
    if (exact) return toggle(exact.id);
    const option = { id: crypto.randomUUID().slice(0, 8), label: q.slice(0, 40), color: OPTION_COLORS[options.length % OPTION_COLORS.length] };
    onOptions([...options, option]);
    onChange([...selected, option.id]);
    setQuery("");
  };

  return (
    <Popover anchor={anchor} onClose={onClose} title={editing ? `Edit ${title.toLowerCase()} options` : title} width={editing ? 320 : 260}>
      {editing && onSettings ? (
        <LabelEditor column={column} onSettings={onSettings} onDone={() => setEditing(false)} />
      ) : (
      <>
      <div className="px-1 pb-1.5">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              create();
            }
          }}
          placeholder="Search or create…"
          aria-label={`Search or create ${title} option`}
          className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none placeholder:text-ink-3 focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
        />
      </div>
      <div className="space-y-0.5">
        {shown.map((o) => {
          const on = selected.includes(o.id);
          return (
            <div key={o.id} className="group/opt flex items-center rounded-xl hover:bg-surface-2">
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => toggle(o.id)}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-2 md:min-h-9"
              >
                <span
                  className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border ${
                    on ? "border-accent bg-accent text-on-accent" : "border-line-2 text-transparent"
                  }`}
                >
                  <Check size={12} strokeWidth={3} />
                </span>
                <OptionChip option={o} />
              </button>
            </div>
          );
        })}
        {q && !exact && (
          <button
            type="button"
            onClick={create}
            className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-sm hover:bg-surface-2 md:min-h-9"
          >
            <Plus size={15} className="text-ink-3" /> Create
            <OptionChip option={{ id: "new", label: q, color: OPTION_COLORS[options.length % OPTION_COLORS.length] }} />
          </button>
        )}
        {!q && options.length === 0 && <p className="px-2.5 py-2 text-sm text-ink-3">Type to create your first option.</p>}
        {onSettings && options.length > 0 && (
          <>
            <div className="!my-1.5 h-px bg-line" />
            <MenuButton onClick={() => setEditing(true)}>
              <Pencil size={15} className="text-ink-3" /> Edit options
            </MenuButton>
          </>
        )}
      </div>
      </>
      )}
    </Popover>
  );
}

/* ---------------------------------------------------------------- Timeline */

export function formatRange(v: unknown) {
  const r = parseRange(v);
  if (!r) return "";
  if (r.start === r.end) return formatDate(r.start);
  const [ys, ms] = r.start.split("-");
  const [ye, me, de] = r.end.split("-");
  if (ys === ye && ms === me) return `${formatDate(r.start)} – ${Number(de)}`;
  return `${formatDate(r.start)} – ${formatDate(r.end)}`;
}

export function TimelineCell({
  value,
  onChange,
  variant = "cell",
  done = false,
  title,
  color = "#9b82f7",
}: {
  value: unknown;
  onChange: (v: string | null) => void;
  variant?: Variant;
  done?: boolean;
  title: string;
  color?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const range = parseRange(value);
  const today = todayISO();
  const overdue = Boolean(range && !done && range.end < today);
  // progress through the range (how much time has passed)
  const progress = range
    ? today < range.start
      ? 0
      : today > range.end
        ? 1
        : (new Date(today).getTime() - new Date(range.start).getTime() + 864e5) / (new Date(range.end).getTime() - new Date(range.start).getTime() + 864e5)
    : 0;

  const pill = range && (
    <span
      style={tint(overdue ? "#ef4444" : color)}
      className="tint relative inline-flex h-7 min-w-0 max-w-full items-center gap-1.5 overflow-hidden rounded-full px-2.5 text-[12.5px] font-medium"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 bg-[var(--c)] opacity-20" style={{ width: `${Math.round(progress * 100)}%` }} />
      <CalendarRange size={13} className="relative shrink-0 opacity-80" />
      <span className={`relative truncate ${done ? "line-through opacity-60" : ""}`}>{formatRange(value)}</span>
    </span>
  );

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={`${title}: ${range ? formatRange(value) : "no dates"}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={
          variant === "field"
            ? `flex h-9 w-full items-center gap-1.5 rounded-lg border border-line px-3 text-sm hover:border-line-2 ${range ? "" : "text-ink-3"}`
            : variant === "chip"
              ? "inline-flex min-w-0"
              : cellButton
        }
      >
        {variant === "field" ? (
          range ? (
            pill
          ) : (
            <>
              <CalendarRange size={14} className="opacity-80" /> Set dates
            </>
          )
        ) : (
          pill
        )}
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={title} width={336}>
          <RangeCalendar
            value={range}
            onPick={(r) => {
              onChange(formatRangeValue(r));
              setOpen(false);
            }}
            onClear={() => {
              onChange(null);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Rating */

export function RatingCell({
  value,
  onChange,
  variant = "cell",
  title,
}: {
  value: unknown;
  onChange: (v: number | null) => void;
  variant?: Variant;
  title: string;
}) {
  const current = typeof value === "number" ? Math.max(0, Math.min(MAX_RATING, Math.round(value))) : 0;
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? current;
  const size = variant === "field" ? 19 : 16;

  return (
    <div
      role="radiogroup"
      aria-label={`${title}: ${current} of ${MAX_RATING}`}
      onMouseLeave={() => setHover(null)}
      className={`flex items-center ${
        variant === "cell"
          ? `h-full w-full justify-center gap-0.5 transition ${current ? "" : "opacity-0 hover:opacity-100 focus-within:opacity-100"}`
          : variant === "field"
            ? "h-9 gap-1"
            : "gap-0.5"
      }`}
    >
      {Array.from({ length: MAX_RATING }, (_, i) => i + 1).map((n) => {
        const filled = n <= shown;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === current}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(n)}
            onClick={(e) => {
              e.stopPropagation();
              onChange(n === current ? null : n);
            }}
            className="grid place-items-center rounded p-0.5 transition hover:scale-110"
          >
            <Star
              size={size}
              strokeWidth={1.8}
              style={filled ? { color: RATING_COLOR, fill: RATING_COLOR } : undefined}
              className={filled ? "" : "text-ink-3/45"}
            />
          </button>
        );
      })}
      {variant === "field" && <span className="ml-2 text-sm tabular-nums text-ink-3">{current ? `${current}/${MAX_RATING}` : "Not rated"}</span>}
    </div>
  );
}

/* ---------------------------------------------------------------- Dispatcher */

/** Renders the right editor for a column type. Empty cells stay empty until clicked. */
export function ValueEditor({
  column,
  item,
  members,
  done,
  onChange,
  onSettings,
  variant = "cell",
  color,
}: {
  column: Column;
  item: Item;
  members: Member[];
  done?: boolean;
  onChange: (v: CellValue) => void;
  onSettings?: (s: ColumnSettings) => void;
  variant?: Variant;
  color?: string;
}) {
  const value = item.values[column.id];
  switch (column.type) {
    case "status":
    case "priority":
      return <LabelCell column={column} value={value} onChange={onChange} onSettings={onSettings} variant={variant} />;
    case "person":
      return <PersonCell value={value} members={members} onChange={onChange} variant={variant} title={column.title} />;
    case "date":
      return <DateCell value={value} onChange={onChange} variant={variant} done={done} title={column.title} />;
    case "timeline":
      return <TimelineCell value={value} onChange={onChange} variant={variant} done={done} title={column.title} color={color} />;
    case "number":
      return <NumberCell value={value} onChange={onChange} variant={variant} title={column.title} />;
    case "multiselect":
      return <MultiSelectCell column={column} value={value} onChange={onChange} onSettings={onSettings} variant={variant} />;
    case "rating":
      return <RatingCell value={value} onChange={onChange} variant={variant} title={column.title} />;
    default:
      return <TextCell value={value} onChange={onChange} variant={variant} title={column.title} />;
  }
}

export { EMPTY_LABEL_COLOR };
