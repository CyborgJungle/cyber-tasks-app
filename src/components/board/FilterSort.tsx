"use client";

import { useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, ListFilter, Plus, Star, UserRound, X } from "lucide-react";
import { MAX_RATING } from "@/lib/constants";
import type { Column, Group, Member } from "@/lib/types";
import { TYPE_ICON } from "./icons";
import { type Field, ME, NAME_KEY, type Rule, type Sort, countActive, defaultRule, emptyValueFor, fieldsFor, listChoices, opsFor, resolveField, sortLabel } from "./query";
import { Popover, Select } from "./ui";

export const selectCls =
  "h-9 min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none hover:border-line-2 focus:border-accent/60 focus:ring-4 focus:ring-accent/10";
const toolbarBtn = (on: boolean) =>
  `flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium shadow-card transition ${
    on ? "border-accent/50 bg-accent/10 text-accent" : "border-line bg-surface text-ink hover:bg-surface-2"
  }`;
/** Small inline trigger used in the subtask header rows of the table. */
const miniBtn = (on: boolean) =>
  `flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium transition ${
    on ? "bg-accent/12 text-accent" : "text-ink-3 hover:bg-surface-3 hover:text-ink"
  }`;
type Noun = "task" | "subtask";
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/* ------------------------------------------------------------------ Filter */

export function FilterButton({
  columns,
  members,
  rules,
  setRules,
  noun = "task",
  mini = false,
}: {
  columns: Column[];
  members: Member[];
  rules: Rule[];
  setRules: (r: Rule[]) => void;
  noun?: Noun;
  mini?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const active = countActive(rules, columns);
  const person = columns.find((c) => c.type === "person");
  const mineRule = rules.find((r) => r.id === "mine");

  const update = (id: string, patch: Partial<Rule>) => setRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const toggleMine = () =>
    setRules(mineRule ? rules.filter((r) => r.id !== "mine") : [...rules, { id: "mine", columnId: person!.id, op: "any", value: [ME] }]);

  return (
    <>
      <button
        ref={ref}
        onClick={() => setOpen(true)}
        aria-label={`Filter ${noun}s${active ? ` (${active} active)` : ""}`}
        title={mini ? `Filter ${noun}s` : undefined}
        className={mini ? miniBtn(active > 0) : toolbarBtn(active > 0)}
      >
        <ListFilter size={mini ? 13 : 16} />
        {mini ? (
          active > 0 && <span className="tabular-nums">{active}</span>
        ) : (
          <>
            <span className="hidden @xl:inline">Filter</span>
            {active > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-on-accent">{active}</span>
            )}
          </>
        )}
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={noun === "subtask" ? "Subtask filters" : "Filters"} width={440}>
          <div className="space-y-2 p-1">
            {person && (
              <button
                onClick={toggleMine}
                aria-pressed={Boolean(mineRule)}
                className={`flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${
                  mineRule ? "border-accent/50 bg-accent/10 text-accent" : "border-line text-ink-2 hover:bg-surface-2 hover:text-ink"
                }`}
              >
                <UserRound size={15} /> Only my {noun}s
              </button>
            )}

            {rules
              .filter((r) => r.id !== "mine")
              .map((rule, idx) => (
                <RuleEditor
                  key={rule.id}
                  connector={idx === 0 ? "Where" : "And"}
                  rule={rule}
                  fields={fieldsFor(columns, false, `${cap(noun)} name`)}
                  columns={columns}
                  members={members}
                  onChange={(patch) => update(rule.id, patch)}
                  onRemove={() => setRules(rules.filter((r) => r.id !== rule.id))}
                />
              ))}

            <div className="flex items-center justify-between pt-1">
              <button
                onClick={() => setRules([...rules, defaultRule(columns[0] ?? null)])}
                className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-accent hover:bg-accent/10"
              >
                <Plus size={16} /> Add filter
              </button>
              {rules.length > 0 && (
                <button onClick={() => setRules([])} className="h-9 rounded-lg px-2.5 text-sm text-ink-3 hover:bg-surface-2 hover:text-ink">
                  Clear all
                </button>
              )}
            </div>
          </div>
        </Popover>
      )}
    </>
  );
}

/** One "field · condition · value" row. Shared by board filters and automation conditions. */
export function RuleEditor({
  connector,
  rule,
  fields,
  columns,
  members,
  groups = [],
  meLabel = "Me",
  onChange,
  onRemove,
}: {
  connector: React.ReactNode;
  rule: Rule;
  fields: Field[];
  columns: Column[];
  members: Member[];
  groups?: Group[];
  meLabel?: string;
  onChange: (patch: Partial<Rule>) => void;
  onRemove: () => void;
}) {
  const field = resolveField(rule.columnId, columns) ?? fields[0];
  const ops = opsFor(field.type);
  const op = ops.find((o) => o.op === rule.op) ?? ops[0];

  const changeField = (id: string) => {
    const next = defaultRule(fields.find((f) => f.id === id) ?? null);
    onChange({ columnId: next.columnId, op: next.op, value: next.value });
  };
  const changeOp = (o: string) => {
    const nextOp = ops.find((x) => x.op === o)!;
    onChange({ op: o, value: nextOp.needs === op.needs ? rule.value : emptyValueFor(nextOp.needs) });
  };

  return (
    <div className="rounded-xl border border-line bg-surface-2/60 p-2.5">
      <div className="flex items-center gap-1.5">
        <span className="w-11 shrink-0 text-xs font-medium text-ink-3">{connector}</span>
        <Select aria-label="Field" value={field.id} onChange={(e) => changeField(e.target.value)} className={`${selectCls} flex-1`}>
          {fields.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
        </Select>
        <Select aria-label="Condition" value={op.op} onChange={(e) => changeOp(e.target.value)} className={`${selectCls} flex-1`}>
          {ops.map((o) => (
            <option key={o.op} value={o.op}>
              {o.label}
            </option>
          ))}
        </Select>
        <button
          type="button"
          aria-label="Remove condition"
          onClick={onRemove}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"
        >
          <X size={16} />
        </button>
      </div>

      {op.needs !== "none" && (
        <div className="mt-2 pl-[50px]">
          {op.needs === "list" && (
            <div className="flex flex-wrap gap-1.5">
              {listChoices(field, members, groups, meLabel).map((ch) => {
                const list = Array.isArray(rule.value) ? rule.value : [];
                const on = list.includes(ch.key);
                return (
                  <button
                    key={ch.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onChange({ value: on ? list.filter((v) => v !== ch.key) : [...list, ch.key] })}
                    style={{ ["--c" as string]: ch.color }}
                    className={`h-8 rounded-full px-3 text-[13px] font-medium transition ${
                      on ? "tint shadow-[inset_0_0_0_1.5px_var(--c)]" : "border border-line bg-surface text-ink-2 hover:border-line-2 hover:text-ink"
                    }`}
                  >
                    {ch.label}
                  </button>
                );
              })}
            </div>
          )}
          {op.needs === "text" && (
            <input
              autoFocus
              value={typeof rule.value === "string" ? rule.value : ""}
              onChange={(e) => onChange({ value: e.target.value })}
              placeholder="Type a value…"
              aria-label="Value"
              className={`${selectCls} w-full`}
            />
          )}
          {op.needs === "number" && (
            <input
              autoFocus
              inputMode="decimal"
              value={typeof rule.value === "number" ? String(rule.value) : ""}
              onChange={(e) => {
                const v = e.target.value.trim().replace(",", ".");
                const n = Number(v);
                onChange({ value: v === "" || !Number.isFinite(n) ? null : n });
              }}
              placeholder="0"
              aria-label="Value"
              className={`${selectCls} w-32 tabular-nums`}
            />
          )}
          {op.needs === "stars" && (
            <div className="flex items-center gap-0.5" role="radiogroup" aria-label="Stars">
              {Array.from({ length: MAX_RATING }, (_, i) => i + 1).map((n) => {
                const on = typeof rule.value === "number" && n <= rule.value;
                return (
                  <button key={n} type="button" role="radio" aria-checked={rule.value === n} aria-label={`${n} stars`} onClick={() => onChange({ value: n })} className="p-1">
                    <Star size={20} strokeWidth={1.8} style={on ? { color: "#f5a524", fill: "#f5a524" } : undefined} className={on ? "" : "text-ink-3/45"} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Sort */

export function SortButton({
  columns,
  sort,
  setSort,
  noun = "task",
  mini = false,
}: {
  columns: Column[];
  sort: Sort;
  setSort: (s: Sort) => void;
  noun?: Noun;
  mini?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const column = sort && sort.key !== NAME_KEY ? (columns.find((c) => c.id === sort.key) ?? null) : null;
  const labels = sortLabel(column);
  const fields = [{ id: NAME_KEY, title: `${cap(noun)} name`, Icon: TYPE_ICON.text }, ...columns.map((c) => ({ id: c.id, title: c.title, Icon: TYPE_ICON[c.type] }))];
  const DirIcon = sort?.dir === "desc" ? ArrowDownWideNarrow : ArrowUpNarrowWide;

  return (
    <>
      <button
        ref={ref}
        onClick={() => setOpen(true)}
        aria-label={`Sort ${noun}s`}
        title={mini ? `Sort ${noun}s` : undefined}
        className={mini ? miniBtn(Boolean(sort)) : toolbarBtn(Boolean(sort))}
      >
        <DirIcon size={mini ? 13 : 16} />
        {!mini && <span className="hidden @xl:inline">{sort ? "Sorted" : "Sort"}</span>}
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={`Sort ${noun}s`} width={300}>
          <div className="space-y-0.5">
            {fields.map((f) => {
              const on = sort?.key === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setSort(on ? null : { key: f.id, dir: sort?.dir ?? "asc" })}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 text-left text-sm md:min-h-9 ${
                    on ? "bg-accent/10 font-medium text-accent" : "text-ink hover:bg-surface-2"
                  }`}
                >
                  <f.Icon size={15} className={on ? "" : "text-ink-3"} />
                  <span className="min-w-0 flex-1 truncate">{f.title}</span>
                </button>
              );
            })}
          </div>
          {sort && (
            <div className="mt-2 border-t border-line px-1 pt-2">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
                {(["asc", "desc"] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setSort({ key: sort.key, dir: d })}
                    aria-pressed={sort.dir === d}
                    className={`h-8 rounded-[10px] text-[13px] font-medium ${sort.dir === d ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink"}`}
                  >
                    {labels[d]}
                  </button>
                ))}
              </div>
              <button onClick={() => setSort(null)} className="mt-1.5 h-9 w-full rounded-lg text-sm text-ink-3 hover:bg-surface-2 hover:text-ink">
                Remove sort
              </button>
            </div>
          )}
        </Popover>
      )}
    </>
  );
}
