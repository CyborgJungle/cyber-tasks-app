"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarRange, Check, ChevronDown, Crosshair } from "lucide-react";
import { EMPTY_LABEL_COLOR, findLabel } from "@/lib/constants";
import { addDaysISO, daysBetween, fromISO, isISODate, parseRange, startOfWeek, toISO, type Range } from "@/lib/dates";
import type { Column, Item } from "@/lib/types";
import { formatRange } from "./cells";
import { firstOf, isDone } from "./helpers";
import { MenuButton, Popover } from "./ui";
import type { BoardStore } from "./useBoard";

type Zoom = "day" | "week" | "month";
const PX: Record<Zoom, number> = { day: 44, week: 20, month: 7 };
const ROW = 44;
const GROUP_ROW = 40;
type Prefs = { zoom: Zoom; colId?: string; colorBy: "group" | "status"; v?: number };

function spanOf(item: Item, col: Column): Range | null {
  const v = item.values[col.id];
  if (col.type === "timeline") return parseRange(v);
  return isISODate(v) ? { start: v, end: v } : null;
}

type Drag = { id: string; mode: "move" | "start" | "end"; x0: number; s0: string; e0: string; s: string; e: string; moved: boolean };

/** Gantt-style view: one row per task, bars from a Timeline (date range) or Date column. */
export function TimelineView({ store, items, openItem }: { store: BoardStore; items: Item[]; openItem: (id: string) => void }) {
  const { columns, groups, board } = store.data;
  const sources = columns.filter((c) => c.type === "timeline" || c.type === "date");
  const prefsKey = `ct:timeline:${board.id}`;
  const [prefs, setPrefs] = useState<Prefs>({ zoom: "week", colorBy: "group" });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState<{ id: string; day: number } | null>(null);
  const [pick, setPick] = useState(false);
  const pickRef = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(prefsKey) ?? "null");
      // Older saves pinned a bar source; drop it once so the Timeline column becomes the default.
      if (p && p.v !== 2) delete p.colId;
      if (p) setPrefs((x) => ({ ...x, ...p }));
    } catch {
      /* ignore */
    }
  }, [prefsKey]);
  const update = (patch: Partial<Prefs>) =>
    setPrefs((p) => {
      const next = { ...p, ...patch, v: 2 };
      try {
        localStorage.setItem(prefsKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });

  const col = sources.find((c) => c.id === prefs.colId) ?? sources.find((c) => c.type === "timeline") ?? sources[0];
  const status = firstOf(columns, "status");
  const px = PX[prefs.zoom];
  const today = toISO(new Date());

  // Visible date range: around today and every scheduled task, starting on a Monday.
  const { lo, days } = useMemo(() => {
    let a = addDaysISO(today, -14);
    let b = addDaysISO(today, prefs.zoom === "month" ? 150 : prefs.zoom === "week" ? 70 : 35);
    if (col)
      for (const i of items) {
        const r = spanOf(i, col);
        if (!r) continue;
        if (addDaysISO(r.start, -7) < a) a = addDaysISO(r.start, -7);
        if (addDaysISO(r.end, 21) > b) b = addDaysISO(r.end, 21);
      }
    const start = toISO(startOfWeek(fromISO(a)));
    return { lo: start, days: daysBetween(start, b) + 1 };
  }, [items, col, today, prefs.zoom]);

  const width = days * px;
  const x = (iso: string) => daysBetween(lo, iso) * px;

  // Start scrolled so today sits near the left.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, x(today) - px * (prefs.zoom === "day" ? 3 : 7));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [col?.id, prefs.zoom]);

  if (!col) {
    return (
      <div className="mx-4 mt-2 rounded-2xl border border-dashed border-line-2 bg-surface-2 p-8 text-center md:mx-6">
        <CalendarRange size={22} className="mx-auto text-accent" />
        <p className="mt-3 font-semibold">Plan with a timeline</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-ink-2">Add a Timeline column to give tasks a start and end date, then drag bars to reschedule.</p>
        <button
          onClick={() => store.addColumn("timeline")}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-on-accent hover:bg-accent-hover"
        >
          <CalendarRange size={16} /> Add timeline column
        </button>
      </div>
    );
  }

  const colorOf = (item: Item) => {
    if (prefs.colorBy === "status" && status) return findLabel(status, item.values[status.id])?.color ?? EMPTY_LABEL_COLOR;
    return groups.find((g) => g.id === item.groupId)?.color ?? EMPTY_LABEL_COLOR;
  };

  const rows = groups
    .map((g) => ({ group: g, items: items.filter((i) => i.groupId === g.id) }))
    .filter((r) => r.items.length > 0);
  const unscheduled = items.filter((i) => !spanOf(i, col)).length;

  /* ---------------------------------------------------------------- drag */
  const onDown = (e: React.PointerEvent, item: Item, mode: Drag["mode"], r: Range) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id: item.id, mode, x0: e.clientX, s0: r.start, e0: r.end, s: r.start, e: r.end, moved: false });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const dd = Math.round((e.clientX - drag.x0) / px);
    let s = drag.s0;
    let en = drag.e0;
    if (drag.mode === "move") {
      s = addDaysISO(drag.s0, dd);
      en = addDaysISO(drag.e0, dd);
    } else if (drag.mode === "start") s = [addDaysISO(drag.s0, dd), drag.e0].sort()[0];
    else en = [addDaysISO(drag.e0, dd), drag.s0].sort()[1];
    setDrag({ ...drag, s, e: en, moved: drag.moved || Math.abs(e.clientX - drag.x0) > 3 });
  };
  const onUp = () => {
    if (!drag) return;
    if (!drag.moved) openItem(drag.id);
    else if (drag.s !== drag.s0 || drag.e !== drag.e0) store.setValue(drag.id, col.id, col.type === "timeline" ? `${drag.s}/${drag.e}` : drag.s);
    setDrag(null);
  };

  const schedule = (item: Item, day: number) => {
    const start = addDaysISO(lo, day);
    const len = prefs.zoom === "day" ? 2 : prefs.zoom === "week" ? 4 : 13;
    store.setValue(item.id, col.id, col.type === "timeline" ? `${start}/${addDaysISO(start, len)}` : start);
    setGhost(null);
  };

  /* ---------------------------------------------------------------- header ticks */
  const rawMonths: { left: number; date: Date }[] = [];
  const ticks: { left: number; label: string; today: boolean; weekend: boolean }[] = [];
  for (let d = 0; d < days; d++) {
    const iso = addDaysISO(lo, d);
    const date = fromISO(iso);
    if (date.getDate() === 1 || d === 0) rawMonths.push({ left: d * px, date });
    const monday = date.getDay() === 1;
    if (prefs.zoom === "day" || monday)
      ticks.push({
        left: d * px,
        label:
          prefs.zoom === "day"
            ? `${date.toLocaleDateString(undefined, { weekday: "narrow" })} ${date.getDate()}`
            : String(date.getDate()),
        today: iso === today,
        weekend: date.getDay() === 0 || date.getDay() === 6,
      });
  }

  // Month labels: long when they fit before the next month starts, short ("Oct") when tight, none when too cramped.
  const months = rawMonths.map((m, i) => {
    const room = (rawMonths[i + 1]?.left ?? width) - m.left - 12;
    const withYear = m.date.getMonth() === 0 || i === 0;
    const long = m.date.toLocaleDateString(undefined, { month: "long", ...(withYear ? { year: "numeric" } : {}) });
    const short = m.date.toLocaleDateString(undefined, { month: "short" });
    const fits = (t: string) => t.length * 7.4 <= room;
    return { left: m.left, w: room + 12, label: fits(long) ? long : fits(short) ? short : "", edge: i > 0 };
  });

  // Grid lines + weekend shading as CSS backgrounds (lo is always a Monday).
  const weekendShade = prefs.zoom !== "month";
  const gridBg = [
    `repeating-linear-gradient(90deg, color-mix(in oklab, var(--line) 100%, transparent) 0 1px, transparent 1px ${prefs.zoom === "day" ? px : px * 7}px)`,
    weekendShade ? `repeating-linear-gradient(90deg, transparent 0 ${px * 5}px, color-mix(in oklab, var(--ink) 3.5%, transparent) ${px * 5}px ${px * 7}px)` : "",
  ]
    .filter(Boolean)
    .join(", ");

  const leftW = "w-[150px] md:w-[260px]";

  return (
    <div className="px-4 pb-8 md:px-6">
      {/* view controls */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Zoom" className="flex rounded-xl bg-surface-2 p-1">
          {(["day", "week", "month"] as const).map((z) => (
            <button
              key={z}
              role="radio"
              aria-checked={prefs.zoom === z}
              onClick={() => update({ zoom: z })}
              className={`h-8 rounded-[10px] px-3 text-[13px] font-medium capitalize ${prefs.zoom === z ? "bg-surface text-ink shadow-card" : "text-ink-3 hover:text-ink"}`}
            >
              {z === "day" ? "Days" : z === "week" ? "Weeks" : "Months"}
            </button>
          ))}
        </div>
        <button
          onClick={() => scroller.current?.scrollTo({ left: Math.max(0, x(today) - px * 7), behavior: "smooth" })}
          className="flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-medium shadow-card hover:bg-surface-2"
        >
          <Crosshair size={15} /> Today
        </button>
        <button
          ref={pickRef}
          onClick={() => setPick(true)}
          className="flex h-10 min-w-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm shadow-card hover:bg-surface-2"
        >
          <span className="text-ink-3">Bars:</span> <span className="truncate font-medium">{col.title}</span>
          <span className="text-ink-3">· {prefs.colorBy === "group" ? "group colour" : "status colour"}</span>
          <ChevronDown size={15} className="text-ink-3" />
        </button>
        {pick && (
          <Popover anchor={pickRef.current} onClose={() => setPick(false)} title="Timeline settings" width={260}>
            <p className="px-2.5 pb-1 pt-1 text-xs text-ink-3">Dates from</p>
            {sources.map((c) => (
              <MenuButton key={c.id} active={c.id === col.id} onClick={() => update({ colId: c.id })}>
                <CalendarRange size={15} /> <span className="flex-1">{c.title}</span>
                <span className="text-xs text-ink-3">{c.type === "timeline" ? "range" : "single day"}</span>
              </MenuButton>
            ))}
            {!columns.some((c) => c.type === "timeline") && (
              <MenuButton
                onClick={() => {
                  const id = store.addColumn("timeline");
                  update({ colId: id });
                  setPick(false);
                }}
              >
                <CalendarRange size={15} className="text-accent" /> Add a Timeline column
              </MenuButton>
            )}
            <div className="my-1 h-px bg-line" />
            <p className="px-2.5 pb-1 pt-1 text-xs text-ink-3">Colour bars by</p>
            {(["group", "status"] as const).map((k) => (
              <MenuButton key={k} active={prefs.colorBy === k} onClick={() => update({ colorBy: k })}>
                <span className="flex-1 capitalize">{k}</span>
                {prefs.colorBy === k && <Check size={15} />}
              </MenuButton>
            ))}
          </Popover>
        )}
        {unscheduled > 0 && (
          <span className="text-[13px] text-ink-3">
            {unscheduled} unscheduled · click a row to schedule
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-2 p-8 text-center text-sm text-ink-3">No tasks to show.</p>
      ) : (
        <div className="flex overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {/* left: task names */}
          <div className={`${leftW} shrink-0 border-r border-line`}>
            <div className="flex h-14 items-end border-b border-line bg-surface-2 px-3 pb-2 text-[12.5px] font-medium text-ink-3">Task</div>
            {rows.map(({ group, items: gi }) => (
              <div key={group.id}>
                <div style={{ height: GROUP_ROW }} className="flex items-center gap-2 border-b border-line bg-surface-2/50 px-3">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: group.color }} />
                  <span className="truncate text-[13px] font-semibold">{group.title}</span>
                  <span className="text-xs text-ink-3">{gi.length}</span>
                </div>
                {gi.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => openItem(item.id)}
                    style={{ height: ROW }}
                    className="flex w-full items-center gap-2 border-b border-line px-3 text-left hover:bg-surface-2"
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colorOf(item) }} />
                    <span className={`truncate text-[13.5px] ${isDone(item, columns) ? "text-ink-3 line-through" : ""}`}>{item.name}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>

          {/* right: scrollable chart */}
          <div ref={scroller} className="thin-scrollbar min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
            <div style={{ width }} className="relative">
              {/* header */}
              <div className="sticky top-0 z-10 h-14 border-b border-line bg-surface-2">
                {months.map((m) => (
                  // The label sticks to the left edge while its month is scrolled partly out of view.
                  <div key={m.left} style={{ left: m.left, width: m.w }} className={`absolute top-0 h-7 ${m.edge ? "border-l border-line-2" : ""}`}>
                    <span className="sticky left-0 inline-block whitespace-nowrap pl-2 pt-1.5 text-[12.5px] font-semibold capitalize text-ink-2">{m.label}</span>
                  </div>
                ))}
                {ticks.map((t) => (
                  <span
                    key={t.left}
                    style={{ left: t.left, width: prefs.zoom === "day" ? px : undefined }}
                    className={`absolute bottom-1.5 whitespace-nowrap text-[11px] tabular-nums ${prefs.zoom === "day" ? "text-center" : "pl-1.5"} ${
                      t.today ? "font-semibold text-accent" : t.weekend ? "text-ink-3/60" : "text-ink-3"
                    }`}
                  >
                    {t.label}
                  </span>
                ))}
              </div>

              {/* body */}
              <div className="relative" style={{ backgroundImage: gridBg }}>
                {/* today marker */}
                <div aria-hidden style={{ left: x(today) + px / 2 }} className="pointer-events-none absolute inset-y-0 z-[2] w-0.5 -translate-x-1/2 bg-accent/70" />
                {rows.map(({ group, items: gi }) => (
                  <div key={group.id}>
                    <div style={{ height: GROUP_ROW }} className="border-b border-line bg-surface-2/40" />
                    {gi.map((item) => {
                      const live = drag?.id === item.id ? { start: drag.s, end: drag.e } : spanOf(item, col);
                      const c = colorOf(item);
                      const done = isDone(item, columns);
                      return (
                        <div
                          key={item.id}
                          style={{ height: ROW }}
                          className={`relative border-b border-line ${live ? "" : "cursor-copy"}`}
                          onMouseMove={(e) => {
                            if (live) return;
                            const r = e.currentTarget.getBoundingClientRect();
                            setGhost({ id: item.id, day: Math.floor((e.clientX - r.left) / px) });
                          }}
                          onMouseLeave={() => setGhost((g) => (g?.id === item.id ? null : g))}
                          onClick={(e) => {
                            if (live) return;
                            const r = e.currentTarget.getBoundingClientRect();
                            schedule(item, Math.floor((e.clientX - r.left) / px));
                          }}
                          title={live ? undefined : "Click to schedule"}
                        >
                          {live ? (
                            <Bar
                              item={item}
                              range={live}
                              left={x(live.start)}
                              width={(daysBetween(live.start, live.end) + 1) * px}
                              color={c}
                              done={done}
                              milestone={col.type === "date"}
                              dragging={drag?.id === item.id}
                              onDown={(e, mode) => onDown(e, item, mode, live)}
                              onMove={onMove}
                              onUp={onUp}
                            />
                          ) : (
                            ghost?.id === item.id && (
                              <div
                                aria-hidden
                                style={{
                                  left: ghost.day * px,
                                  width: col.type === "date" ? px : (prefs.zoom === "day" ? 3 : prefs.zoom === "week" ? 5 : 14) * px,
                                  ["--c" as string]: c,
                                }}
                                className="pointer-events-none absolute top-2 h-7 rounded-lg border border-dashed border-[var(--c)] opacity-60"
                              />
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Bar({
  item,
  range,
  left,
  width,
  color,
  done,
  milestone,
  dragging,
  onDown,
  onMove,
  onUp,
}: {
  item: Item;
  range: Range;
  left: number;
  width: number;
  color: string;
  done: boolean;
  milestone: boolean;
  dragging: boolean;
  onDown: (e: React.PointerEvent, mode: "move" | "start" | "end") => void;
  onMove: (e: React.PointerEvent) => void;
  onUp: () => void;
}) {
  const label = `${item.name} · ${formatRange(`${range.start}/${range.end}`)}`;
  const handlers = { onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp };

  if (milestone) {
    return (
      <div style={{ left, width, ["--c" as string]: color }} className="absolute top-0 flex h-full items-center">
        <button
          aria-label={label}
          title={label}
          onPointerDown={(e) => onDown(e, "move")}
          {...handlers}
          className={`relative mx-auto h-4 w-4 shrink-0 rotate-45 cursor-grab touch-none rounded-[3px] bg-[var(--c)] shadow-card active:cursor-grabbing ${done ? "opacity-50" : ""}`}
        />
        <span style={{ left: "calc(50% + 22px)" }} className={`pointer-events-none absolute whitespace-nowrap text-[12.5px] text-ink-2 ${done ? "text-ink-3 line-through" : ""}`}>
          {item.name}
        </span>
      </div>
    );
  }

  const narrow = width < 90;
  return (
    <div style={{ left, width: Math.max(width, 10), ["--c" as string]: color }} className="absolute top-2 h-7">
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        title={label}
        onPointerDown={(e) => onDown(e, "move")}
        {...handlers}
        className={`tint group/bar relative flex h-full cursor-grab touch-none select-none items-center overflow-hidden rounded-lg border-l-[3px] border-[var(--c)] pl-2 pr-2 text-[12.5px] font-medium shadow-card active:cursor-grabbing ${
          dragging ? "ring-2 ring-[var(--c)]" : ""
        } ${done ? "opacity-60" : ""}`}
      >
        {done && <Check size={12} className="mr-1 shrink-0" />}
        {!narrow && <span className={`truncate ${done ? "line-through" : ""}`}>{item.name}</span>}
        <span
          aria-hidden
          onPointerDown={(e) => onDown(e, "start")}
          {...handlers}
          className="absolute inset-y-0 left-0 w-2 cursor-ew-resize opacity-0 group-hover/bar:opacity-100"
        />
        <span
          aria-hidden
          onPointerDown={(e) => onDown(e, "end")}
          {...handlers}
          className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-lg bg-[var(--c)]/30 opacity-0 group-hover/bar:opacity-100"
        />
      </div>
      {narrow && <span className="pointer-events-none absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap text-[12.5px] text-ink-2">{item.name}</span>}
    </div>
  );
}
