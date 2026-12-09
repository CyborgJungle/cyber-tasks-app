"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  ArrowDown,
  ArrowDownWideNarrow,
  ArrowUp,
  ArrowUpNarrowWide,
  Check,
  ListChecks,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minus,
  MoreHorizontal,
  Palette,
  Tags,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { ColumnScope, ColumnType } from "@/db/schema";
import { COLUMN_TYPES, GROUP_COLORS, MAX_RATING, doneKeyOf, hasLabels } from "@/lib/constants";
import type { Column, Group, Item } from "@/lib/types";
import { ValueEditor } from "./cells";
import { firstOf, isDone, subtasksOf } from "./helpers";
import { TYPE_ICON } from "./icons";
import { NAME_KEY, type Sort, sortLabel } from "./query";
import { MobileRow } from "./MobileRow";
import { LabelEditor } from "./LabelEditor";
import { InlineEdit, MenuButton, Popover } from "./ui";
import type { BoardStore } from "./useBoard";
import { HOLD_MS, type RowMove, startRowDrag } from "./rowDrag";
import { startSortDrag } from "@/lib/sortDrag";
import { convertibleTo } from "@/lib/columnConvert";

const NAME_W = 280;
const COL_W = 140;
const GUTTER = 44;
// Subtask panels sit inset: left indent + right inset + border.
const SUB_INSET = 48 + 16 + 2;
const NAME_KEY_W = "ct:nameWidth";
// Opaque selection tint for sticky cells (content scrolls underneath them).
const SEL_BG = "bg-[color-mix(in_oklab,var(--color-accent)_10%,var(--color-surface))]";

export { TYPE_ICON };
type SortProps = { sort: Sort; setSort: (s: Sort) => void };

/** Row selection shared by the table and the bulk action bar. */
export type Selection = {
  selected: Set<string>;
  any: boolean;
  toggle: (id: string, shift: boolean) => void;
  setMany: (ids: string[], on: boolean) => void;
};

/** Column widths shared by every group of the table, with live drag-resizing. */
type Layout = {
  grid: React.CSSProperties;
  widthOf: (id: string) => number;
  startResize: (id: string, e: React.PointerEvent) => void;
  resetWidth: (id: string) => void;
};

/** One grid for task rows and one for subtask rows; they share the name column width. */
function useLayouts(store: BoardStore): { task: Layout; sub: Layout; minWidth: number } {
  const { columns, subColumns } = store.data;
  const [nameW, setNameW] = useState(NAME_W);
  const [live, setLive] = useState<{ id: string; w: number } | null>(null);
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(NAME_KEY_W));
      if (v >= 140 && v <= 640) setNameW(v);
    } catch {
      /* ignore */
    }
  }, []);

  const findCol = (id: string) => columns.find((c) => c.id === id) ?? subColumns.find((c) => c.id === id);
  const base = (id: string) => (id === NAME_KEY ? nameW : (findCol(id)?.settings.width ?? COL_W));
  const widthOf = (id: string) => (live?.id === id ? live.w : base(id));

  const commit = (id: string, w: number | undefined) => {
    if (id === NAME_KEY) {
      const v = w ?? NAME_W;
      setNameW(v);
      try {
        localStorage.setItem(NAME_KEY_W, String(v));
      } catch {
        /* ignore */
      }
      return;
    }
    const col = findCol(id);
    if (!col) return;
    const { width: _old, ...rest } = col.settings;
    void _old;
    store.setColumnSettings(id, w === undefined ? rest : { ...rest, width: w });
  };

  const startResize = (id: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const start = base(id);
    const [min, max] = id === NAME_KEY ? [140, 640] : [80, 480];
    let w = start;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.min(max, Math.max(min, start + ev.clientX - x0)));
      setLive({ id, w });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setLive(null);
      if (w !== start) commit(id, w);
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  };

  const n = widthOf(NAME_KEY);
  const build = (cols: Column[]) => {
    const widths = cols.map((c) => widthOf(c.id));
    const mid = widths.map((w) => `${w}px`).join(" ");
    return {
      // The name column is exactly as wide as the user dragged it; spare room goes to the end,
      // so task and subtask columns line up and wide screens never scroll.
      grid: { gridTemplateColumns: `${GUTTER}px ${n}px ${mid} minmax(56px, 1fr)` },
      total: GUTTER + n + widths.reduce((a, w) => a + w, 0) + 56,
    };
  };
  const t = build(columns);
  const s = build(subColumns);
  const shared = { widthOf, startResize, resetWidth: (id: string) => commit(id, undefined) };
  return {
    task: { grid: t.grid, ...shared },
    sub: { grid: s.grid, ...shared },
    // + 48 for the px-6 padding (min-width includes padding with border-box)
    minWidth: Math.max(t.total, s.total + SUB_INSET) + 48,
  };
}

/** Drag handle on the right edge of a header cell. Double-click resets the width. */
function ResizeHandle({ id, layout, label }: { id: string; layout: Layout; label: string }) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      title="Drag to resize · double-click to reset"
      onPointerDown={(e) => layout.startResize(id, e)}
      onDoubleClick={() => layout.resetWidth(id)}
      onClick={(e) => e.stopPropagation()}
      className="group/rz absolute -right-[5px] top-0 z-20 flex h-full w-[9px] cursor-col-resize justify-center"
    >
      <span className="h-full w-[2px] rounded-full bg-transparent transition group-hover/rz:bg-accent/70" />
    </span>
  );
}

/** Square selection checkbox; hidden until row hover unless something is selected. */
function SelectBox({
  checked,
  mixed = false,
  visible,
  label,
  onToggle,
}: {
  checked: boolean;
  mixed?: boolean;
  visible: boolean;
  label: string;
  onToggle: (shift: boolean) => void;
}) {
  const on = checked || mixed;
  return (
    <button
      role="checkbox"
      aria-checked={mixed ? "mixed" : checked}
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.shiftKey && e.preventDefault()}
      onClick={(e) => {
        e.stopPropagation();
        onToggle(e.shiftKey);
      }}
      className={`relative z-[1] grid h-4 w-4 place-items-center rounded-[5px] border transition ${
        on ? "border-accent bg-accent text-on-accent" : "border-line-2 bg-surface text-transparent hover:border-ink-3"
      } ${on || visible ? "" : "opacity-0 focus:opacity-100 group-hover/row:opacity-100"}`}
    >
      {mixed ? <Minus size={11} strokeWidth={3} /> : <Check size={11} strokeWidth={3} />}
    </button>
  );
}

/** First grid cell: the group colour strip plus the selection checkbox. Sticky with the name cell. */
function Gutter({ color, faded = false, bg, children }: { color: string; faded?: boolean; bg: string; children?: React.ReactNode }) {
  return (
    <div className={`sticky left-0 z-10 flex items-center justify-center ${bg}`}>
      <span className={`absolute inset-y-0 left-0 w-[4px] ${faded ? "opacity-40" : ""}`} style={{ background: color }} />
      {children}
    </div>
  );
}

export function TableView({
  store,
  items,
  collapsed,
  toggleCollapsed,
  openItem,
  filtering,
  sort,
  setSort,
  expanded,
  toggleExpanded,
  subView,
  subSort,
  setSubSort,
  subControls,
  selected,
  setSelected,
  onReorder,
}: {
  store: BoardStore;
  items: Item[];
  collapsed: Set<string>;
  toggleCollapsed: (id: string) => void;
  openItem: (id: string) => void;
  filtering: boolean;
  expanded: Set<string>;
  toggleExpanded: (id: string) => void;
  /** Applies the subtask filter and sort to one task's subtasks. */
  subView: (subs: Item[]) => Item[];
  subSort: Sort;
  setSubSort: (s: Sort) => void;
  subControls: React.ReactNode;
  selected: Set<string>;
  setSelected: React.Dispatch<React.SetStateAction<Set<string>>>;
  /** Commit a drag-and-drop move (clears any active sort). */
  onReorder: (m: RowMove) => void;
} & SortProps) {
  const { groups } = store.data;
  const { task, sub, minWidth } = useLayouts(store);
  const anchor = useRef<string | null>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Press and drag anywhere in the table to draw a selection box over rows.
  const startMarquee = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('input, textarea, select, a, [contenteditable="true"], [role="separator"]')) return;
    // Press and hold on a row lifts it for reordering; moving right away sweeps a selection box instead.
    let lifted = false;
    const itemEl = (e.target as HTMLElement).closest("[data-row-id]")?.closest<HTMLElement>("[data-drag-item]");
    if (itemEl && inner.current) {
      startRowDrag(e.nativeEvent, inner.current, itemEl, (m) => flushSync(() => onReorder(m)), {
        hold: HOLD_MS,
        onArm: () => {
          lifted = true;
          setBox(null);
        },
      });
    }
    if (e.pointerType !== "mouse") return;
    const el = inner.current;
    if (!el) return;
    const r0 = el.getBoundingClientRect();
    const sx = e.clientX - r0.left;
    const sy = e.clientY - r0.top;
    const base = e.shiftKey || e.metaKey || e.ctrlKey ? new Set(selected) : new Set<string>();
    let active = false;
    const main = document.querySelector("main");
    // No text selection while sweeping: block it from the first pixel, not just once the box appears.
    const noSelect = (ev: Event) => ev.preventDefault();
    document.addEventListener("selectstart", noSelect);
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = ev.clientX - r.left;
      const cy = ev.clientY - r.top;
      if (lifted) return;
      if (!active) {
        if (Math.hypot(cx - sx, cy - sy) < 6) return;
        active = true;
        document.body.classList.add("select-none");
      }
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) selection.removeAllRanges();
      const b = { x: Math.min(sx, cx), y: Math.min(sy, cy), w: Math.abs(cx - sx), h: Math.abs(cy - sy) };
      setBox(b);
      const next = new Set(base);
      el.querySelectorAll<HTMLElement>("[data-row-id]").forEach((row) => {
        const rr = row.getBoundingClientRect();
        const top = rr.top - r.top;
        const left = rr.left - r.left;
        if (top + rr.height > b.y && top < b.y + b.h && left + rr.width > b.x && left < b.x + b.w) next.add(row.dataset.rowId!);
      });
      setSelected(next);
      // Scroll while dragging near the top or bottom edge.
      const scroller = main && main.scrollHeight > main.clientHeight ? main : null;
      const edge = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      const dy = ev.clientY < edge.top + 40 ? -14 : ev.clientY > edge.bottom - 40 ? 14 : 0;
      if (dy) (scroller ?? window).scrollBy(0, dy);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.removeEventListener("selectstart", noSelect);
      if (!active) return;
      document.body.classList.remove("select-none");
      setBox(null);
      // The release would otherwise click whatever cell it ends on.
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Subtasks shown under each expanded task, and the visible row order (for shift-click ranges).
  const shown = new Map<string, Item[]>();
  const order: string[] = [];
  for (const g of groups) {
    if (collapsed.has(g.id)) continue;
    for (const i of items) {
      if (i.groupId !== g.id) continue;
      order.push(i.id);
      if (!expanded.has(i.id)) continue;
      const subs = subView(subtasksOf(store.data.items, i.id));
      shown.set(i.id, subs);
      order.push(...subs.map((s) => s.id));
    }
  }

  const sel: Selection = {
    selected,
    any: selected.size > 0,
    toggle: (id, shift) => {
      const from = anchor.current;
      setSelected((prev) => {
        const next = new Set(prev);
        const on = !prev.has(id);
        const a = from ? order.indexOf(from) : -1;
        const b = order.indexOf(id);
        const range = shift && a >= 0 && b >= 0 ? order.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
        for (const x of range) {
          if (on) next.add(x);
          else next.delete(x);
        }
        return next;
      });
      anchor.current = id;
    },
    setMany: (ids, on) =>
      setSelected((prev) => {
        const next = new Set(prev);
        for (const x of ids) {
          if (on) next.add(x);
          else next.delete(x);
        }
        return next;
      }),
  };

  return (
    <>
      {/* Desktop / tablet: spreadsheet-style table */}
      <div className="thin-scrollbar hidden overflow-x-auto overscroll-x-contain pb-6 md:block">
        <div ref={inner} onPointerDown={startMarquee} style={{ minWidth }} className="relative space-y-8 px-6">
          {box && (
            <div
              aria-hidden
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              className="pointer-events-none absolute z-30 rounded-md border border-accent/70 bg-accent/10"
            />
          )}
          {groups.map((g) => (
            <DesktopGroup
              key={g.id}
              store={store}
              group={g}
              items={items.filter((i) => i.groupId === g.id)}
              collapsed={collapsed.has(g.id)}
              onToggle={() => toggleCollapsed(g.id)}
              openItem={openItem}
              filtering={filtering}
              sort={sort}
              setSort={setSort}
              layout={task}
              subLayout={sub}
              expanded={expanded}
              toggleExpanded={toggleExpanded}
              shown={shown}
              subSort={subSort}
              setSubSort={setSubSort}
              subControls={subControls}
              sel={sel}
            />
          ))}
          <button
            onClick={() => store.addGroup()}
            className="sticky left-6 flex h-10 w-fit items-center gap-2 rounded-xl border border-dashed border-line-2 bg-surface px-4 text-sm text-ink-2 hover:border-ink-3 hover:text-ink"
          >
            <Plus size={16} /> Add new group
          </button>
        </div>
      </div>

      {/* Mobile: card list */}
      <div data-mobile-list="" className="space-y-7 px-4 pb-4 md:hidden">
        {groups.map((g) => (
          <MobileGroup
            key={g.id}
            store={store}
            group={g}
            items={items.filter((i) => i.groupId === g.id)}
            collapsed={collapsed.has(g.id)}
            onToggle={() => toggleCollapsed(g.id)}
            openItem={openItem}
            filtering={filtering}
            sel={sel}
            onReorder={onReorder}
          />
        ))}
        <button
          onClick={() => store.addGroup()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 text-sm text-ink-2 active:bg-surface-2"
        >
          <Plus size={16} /> Add new group
        </button>
      </div>
    </>
  );
}

function GroupMenu({ store, group }: { store: BoardStore; group: Group }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={ref}
        aria-label={`Group options for ${group.title}`}
        onClick={() => setOpen(true)}
        className="grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink md:h-7 md:w-7"
      >
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <Popover
          anchor={ref.current}
          onClose={() => {
            setOpen(false);
            setConfirm(false);
          }}
          title="Group"
          width={240}
        >
          <p className="flex items-center gap-2 px-2 pb-2 pt-1 text-xs text-ink-3">
            <Palette size={13} /> Color
          </p>
          <div className="grid grid-cols-8 gap-1.5 px-2 pb-3">
            {GROUP_COLORS.map((c) => (
              <button
                key={c}
                aria-label={`Color ${c}`}
                onClick={() => store.updateGroup(group.id, { color: c })}
                style={{ background: c }}
                className={`aspect-square rounded-lg ${group.color === c ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
              />
            ))}
          </div>
          {!confirm ? (
            <MenuButton danger onClick={() => setConfirm(true)}>
              <Trash2 size={16} /> Delete group
            </MenuButton>
          ) : (
            <MenuButton
              danger
              onClick={() => {
                store.deleteGroup(group.id);
                setOpen(false);
              }}
            >
              <Trash2 size={16} /> Delete group and its items?
            </MenuButton>
          )}
        </Popover>
      )}
    </>
  );
}

function GroupTitle({
  store,
  group,
  count,
  collapsed,
  onToggle,
}: {
  store: BoardStore;
  group: Group;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <button
        aria-label={collapsed ? `Expand ${group.title}` : `Collapse ${group.title}`}
        aria-expanded={!collapsed}
        onClick={onToggle}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink md:h-7 md:w-7"
      >
        {collapsed ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
      </button>
      <span className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: group.color }} />
      <span className="min-w-0 text-[16px] font-semibold tracking-[-0.01em]">
        <InlineEdit
          ariaLabel="Group name"
          value={group.title}
          onSave={(t) => store.updateGroup(group.id, { title: t })}
          className="block max-w-[55vw] px-1.5 py-0.5 md:max-w-md"
        />
      </span>
      <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-surface-2 px-1.5 text-xs font-medium tabular-nums text-ink-2">
        {count}
      </span>
      <GroupMenu store={store} group={group} />
    </div>
  );
}

function AddItemInput({ onAdd, className = "", placeholder = "+ Add task" }: { onAdd: (name: string) => void; className?: string; placeholder?: string }) {
  const [v, setV] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        onAdd(v.trim());
        setV("");
      }}
      className={className}
    >
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        placeholder={placeholder}
        aria-label="New task name"
        enterKeyHint="done"
        className="h-full w-full bg-transparent px-3 text-sm outline-none placeholder:text-ink-3 focus:placeholder:text-ink-2"
      />
    </form>
  );
}

/* ------------------------- Desktop ------------------------- */

const allOf = (sel: Selection, ids: string[]) => ids.length > 0 && ids.every((id) => sel.selected.has(id));
const someOf = (sel: Selection, ids: string[]) => ids.some((id) => sel.selected.has(id));

function DesktopGroup({
  store,
  group,
  items,
  collapsed,
  onToggle,
  openItem,
  filtering,
  sort,
  setSort,
  layout,
  subLayout,
  expanded,
  toggleExpanded,
  shown,
  subSort,
  setSubSort,
  subControls,
  sel,
}: {
  store: BoardStore;
  group: Group;
  items: Item[];
  collapsed: boolean;
  onToggle: () => void;
  openItem: (id: string) => void;
  filtering: boolean;
  layout: Layout;
  subLayout: Layout;
  expanded: Set<string>;
  toggleExpanded: (id: string) => void;
  shown: Map<string, Item[]>;
  subSort: Sort;
  setSubSort: (s: Sort) => void;
  subControls: React.ReactNode;
  sel: Selection;
} & SortProps) {
  const { columns } = store.data;
  const grid = layout.grid;
  const ids = items.map((i) => i.id);
  const all = allOf(sel, ids);

  return (
    <section aria-label={group.title}>
      <div className="sticky left-6 mb-2.5 inline-flex">
        <GroupTitle store={store} group={group} count={items.length} collapsed={collapsed} onToggle={onToggle} />
      </div>

      {!collapsed && (
        <div className="overflow-clip rounded-2xl border border-line bg-surface shadow-card">
          {/* header */}
          <div style={grid} className="group/row grid h-10 border-b border-line bg-surface-2 text-[12.5px] text-ink-3">
            <Gutter color={group.color} bg="bg-surface-2">
              {items.length > 0 && (
                <SelectBox
                  checked={all}
                  mixed={!all && someOf(sel, ids)}
                  visible={sel.any}
                  label={all ? `Deselect tasks in ${group.title}` : `Select all tasks in ${group.title}`}
                  onToggle={() => sel.setMany(ids, !all)}
                />
              )}
            </Gutter>
            <div className="sticky left-[44px] z-10 flex items-center border-r border-line bg-surface-2 px-1.5">
              <ResizeHandle id={NAME_KEY} layout={layout} label="task column" />
              <button
                onClick={() => setSort(cycleName(sort))}
                title="Sort by task name"
                className="flex items-center gap-1.5 rounded-md px-1.5 py-1 font-medium hover:bg-surface-3 hover:text-ink"
              >
                Task
                <SortArrow sort={sort} id={NAME_KEY} />
              </button>
            </div>
            {columns.map((c) => (
              <ColumnHeader key={c.id} store={store} column={c} sort={sort} setSort={setSort} layout={layout} />
            ))}
            <AddColumnButton store={store} />
          </div>

          {/* rows */}
          <div data-drag-list={`g:${group.id}`}>
          {items.map((item) => {
            const subs = subtasksOf(store.data.items, item.id);
            const open = expanded.has(item.id);
            return (
              <div key={item.id} data-drag-item={item.id} className="relative bg-surface">
                <Row
                  store={store}
                  item={item}
                  columns={columns}
                  group={group}
                  grid={grid}
                  openItem={openItem}
                  subtasks={subs}
                  expanded={open}
                  onToggle={() => toggleExpanded(item.id)}
                  sel={sel}
                />
                {open && (
                  <SubtaskBlock
                    store={store}
                    parent={item}
                    group={group}
                    total={subs.length}
                    shown={shown.get(item.id) ?? subs}
                    layout={subLayout}
                    openItem={openItem}
                    sort={subSort}
                    setSort={setSubSort}
                    controls={subControls}
                    sel={sel}
                  />
                )}
              </div>
            );
          })}
          </div>

          {/* add row */}
          <div style={grid} className="grid h-11 border-b border-line">
            <Gutter color={group.color} faded bg="bg-surface" />
            <div className="sticky left-[44px] z-10 border-r border-line bg-surface">
              <AddItemInput onAdd={(n) => store.addItem(group.id, n)} className="ml-1 h-full" />
            </div>
          </div>

          {/* summary: rating averages, number sums and the filtered count */}
          {(filtering || hasSummary(columns, items)) && (
            <div style={grid} className="grid h-10">
              <div className="sticky left-0 z-10 bg-surface" />
              <div className="sticky left-[44px] z-10 flex items-center bg-surface px-4 text-xs text-ink-3">
                {filtering ? `${items.length} shown` : ""}
              </div>
              {columns.map((c) => (
                <div key={c.id} className="flex items-center px-2">
                  <ColumnSummary column={c} items={items} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const cycleName = (sort: Sort): Sort =>
  sort?.key === NAME_KEY ? (sort.dir === "asc" ? { key: NAME_KEY, dir: "desc" } : null) : { key: NAME_KEY, dir: "asc" };

/** Under an expanded task: a header with the subtask columns, the subtasks, and an add row. */
function SubtaskBlock({
  store,
  parent,
  group,
  total,
  shown,
  layout,
  openItem,
  sort,
  setSort,
  controls,
  sel,
}: {
  store: BoardStore;
  parent: Item;
  group: Group;
  total: number;
  shown: Item[];
  layout: Layout;
  openItem: (id: string) => void;
  controls: React.ReactNode;
  sel: Selection;
} & SortProps) {
  const { subColumns } = store.data;
  const grid = layout.grid;
  const ids = shown.map((s) => s.id);
  const all = allOf(sel, ids);
  const hidden = total - shown.length;

  return (
    <div role="group" aria-label={`Subtasks of ${parent.name}`} className="relative border-b border-line bg-surface py-2.5 pl-12 pr-4">
      <span aria-hidden className="absolute inset-y-0 left-0 w-[4px] opacity-40" style={{ background: group.color }} />
      <div className="overflow-clip rounded-xl border border-line bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
      <div style={grid} className="group/row grid h-9 border-b border-line bg-surface-2 text-[12px] text-ink-3">
        <Gutter color="transparent" bg="bg-surface-2">
          {shown.length > 0 && (
            <SelectBox
              checked={all}
              mixed={!all && someOf(sel, ids)}
              visible={sel.any}
              label={all ? `Deselect subtasks of ${parent.name}` : `Select all subtasks of ${parent.name}`}
              onToggle={() => sel.setMany(ids, !all)}
            />
          )}
        </Gutter>
        <div className="sticky left-[44px] z-10 flex min-w-0 items-center gap-1 border-r border-line bg-surface-2 pl-1.5 pr-1.5">
          <button
            onClick={() => setSort(cycleName(sort))}
            title="Sort by subtask name"
            className="flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 font-medium hover:bg-surface-3 hover:text-ink"
          >
            Subtask
            <SortArrow sort={sort} id={NAME_KEY} />
          </button>
          {hidden > 0 && <span className="truncate text-[11.5px] text-ink-3">· {hidden} hidden by filter</span>}
          <span className="ml-auto flex shrink-0 items-center gap-0.5">{controls}</span>
        </div>
        {subColumns.map((c) => (
          <ColumnHeader key={c.id} store={store} column={c} sort={sort} setSort={setSort} layout={layout} />
        ))}
        <AddColumnButton store={store} scope="subtask" />
      </div>
      <div data-drag-list={`p:${parent.id}`}>
        {shown.map((s) => (
          <Row key={s.id} store={store} item={s} columns={subColumns} group={group} grid={grid} openItem={openItem} sel={sel} />
        ))}
      </div>
      <div style={grid} className="grid h-10">
        <Gutter color="transparent" bg="bg-surface" />
        <div className="sticky left-[44px] z-10 flex items-center border-r border-line bg-surface">
          <AddItemInput onAdd={(n) => store.addSubtask(parent.id, n)} className="h-full flex-1" placeholder="+ Add subtask" />
        </div>
      </div>
      </div>
    </div>
  );
}

/** One table row; subtasks render indented in their own panel with their own columns. */
function Row({
  store,
  item,
  columns,
  group,
  grid,
  openItem,
  subtasks,
  expanded = false,
  onToggle,
  sel,
}: {
  store: BoardStore;
  item: Item;
  columns: Column[];
  group: Group;
  grid: React.CSSProperties;
  openItem: (id: string) => void;
  subtasks?: Item[];
  expanded?: boolean;
  onToggle?: () => void;
  sel: Selection;
}) {
  const { members, subColumns } = store.data;
  const status = firstOf(columns, "status");
  const done = isDone(item, columns);
  const isSub = Boolean(item.parentId);
  const picked = sel.selected.has(item.id);
  const progress = subtasks?.length ? { done: subtasks.filter((s) => isDone(s, subColumns)).length, total: subtasks.length } : null;
  const bg = picked ? SEL_BG : "bg-surface group-hover/row:bg-surface-2";

  return (
    <div
      style={grid}
      data-row-id={item.id}
      {...(isSub ? { "data-drag-item": item.id } : {})}
      aria-selected={picked}
      className={`group/row grid border-b border-line ${isSub ? "h-11" : "h-12"} ${picked ? "bg-accent/10" : "hover:bg-surface-2/60"}`}
    >
      <Gutter color={isSub ? "transparent" : group.color} bg={bg}>
        <SelectBox
          checked={picked}
          visible={sel.any}
          label={`${picked ? "Deselect" : "Select"} ${item.name}`}
          onToggle={(shift) => sel.toggle(item.id, shift)}
        />
      </Gutter>
      <div className={`sticky left-[44px] z-10 flex min-w-0 items-center gap-1 border-r border-line pr-1 ${bg}`}>
        {isSub ? (
          <span className="w-1" />
        ) : (
          <button
            aria-label={expanded ? `Hide subtasks of ${item.name}` : `Show subtasks of ${item.name}`}
            aria-expanded={expanded}
            title={progress ? (expanded ? "Hide subtasks" : "Show subtasks") : "Add subtasks"}
            onClick={onToggle}
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-3 transition hover:bg-surface-3 hover:text-ink ${
              progress || expanded ? "" : "opacity-0 focus:opacity-100 group-hover/row:opacity-100"
            }`}
          >
            <ChevronRight size={15} className={`transition ${expanded ? "rotate-90" : ""}`} />
          </button>
        )}
        {status ? (
          <button
            role="checkbox"
            aria-checked={done}
            aria-label={done ? `Mark ${item.name} as not done` : `Mark ${item.name} as done`}
            onClick={() => store.setValue(item.id, status.id, done ? null : (doneKeyOf(status) ?? "done"))}
            className={`ml-1 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border transition ${
              done ? "border-success bg-success text-on-accent" : "border-line-2 text-transparent hover:border-success hover:text-success"
            }`}
          >
            <Check size={11} strokeWidth={3} />
          </button>
        ) : (
          <span className="ml-1" />
        )}
        <InlineEdit
          ariaLabel={isSub ? "Subtask name" : "Task name"}
          value={item.name}
          onSave={(n) => store.renameItem(item.id, n)}
          className={`ml-1 block flex-1 px-1.5 py-1 ${isSub ? "text-[13.5px] text-ink-2" : "text-[14px] font-medium"} ${done ? "text-ink-3 line-through decoration-ink-3/60" : ""}`}
        />
        {progress && (
          <button
            onClick={onToggle}
            title={`${progress.done} of ${progress.total} subtasks done`}
            className={`flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium tabular-nums transition ${
              progress.done === progress.total ? "bg-success/12 text-success" : "bg-surface-2 text-ink-2 hover:bg-surface-3"
            }`}
          >
            <ListChecks size={12} />
            {progress.done}/{progress.total}
          </button>
        )}
        <button
          onClick={() => openItem(item.id)}
          aria-label={`Open ${item.name}`}
          className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-xs text-ink-2 opacity-0 shadow-card hover:text-ink focus:opacity-100 group-hover/row:opacity-100"
        >
          <Maximize2 size={13} /> Open
        </button>
      </div>
      {columns.map((c) => (
        <div key={c.id} className="min-w-0 border-r border-line">
          <ValueEditor
            column={c}
            item={item}
            members={members}
            done={done}
            onChange={(v) => store.setValue(item.id, c.id, v)}
            onSettings={(s) => store.setColumnSettings(c.id, s)}
            color={group.color}
          />
        </div>
      ))}
      <div />
    </div>
  );
}

const hasSummary = (columns: Column[], items: Item[]) =>
  columns.some((c) => c.type === "number" || (c.type === "rating" && items.some((i) => typeof i.values[c.id] === "number" && (i.values[c.id] as number) > 0)));

function ColumnSummary({ column, items }: { column: Column; items: Item[] }) {
  if (column.type === "rating") {
    const rated = items.map((i) => i.values[column.id]).filter((v): v is number => typeof v === "number" && v > 0);
    if (!rated.length) return null;
    const avg = rated.reduce((a, v) => a + v, 0) / rated.length;
    return (
      <div className="w-full text-center text-xs text-ink-2">
        {avg.toFixed(1)}
        <span className="text-ink-3">/{MAX_RATING} avg</span>
      </div>
    );
  }
  if (column.type === "number") {
    const sum = items.reduce((a, i) => a + (typeof i.values[column.id] === "number" ? (i.values[column.id] as number) : 0), 0);
    return (
      <div className="w-full text-center text-xs text-ink-2">
        {Number.isInteger(sum) ? sum : sum.toFixed(2)} <span className="text-ink-3">sum</span>
      </div>
    );
  }
  return null;
}

function SortArrow({ sort, id }: { sort: Sort; id: string }) {
  if (sort?.key !== id) return null;
  const Icon = sort.dir === "asc" ? ArrowUp : ArrowDown;
  return <Icon size={13} className="shrink-0 text-accent" aria-label={sort.dir === "asc" ? "sorted ascending" : "sorted descending"} />;
}

function ColumnHeader({ store, column, sort, setSort, layout }: { store: BoardStore; column: Column; layout: Layout } & SortProps) {
  const [open, setOpen] = useState(false);
  const [labels, setLabels] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const Icon = TYPE_ICON[column.type];
  return (
    <div
      data-sort-id={column.id}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("input, [role=separator]")) return;
        e.stopPropagation(); // not a selection sweep
        startSortDrag(e.nativeEvent, {
          item: e.currentTarget,
          axis: "x",
          hold: HOLD_MS,
          scroller: e.currentTarget.closest<HTMLElement>(".overflow-x-auto"),
          onDrop: (id, before) => flushSync(() => store.moveColumn(id, before)),
        });
      }}
      title="Press and hold to move"
      className="group/col relative flex min-w-0 touch-pan-y items-center justify-center border-r border-line bg-inherit px-2"
    >
      <ResizeHandle id={column.id} layout={layout} label={column.title} />
      {renaming ? (
        <input
          autoFocus
          defaultValue={column.title}
          aria-label="Column name"
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            setRenaming(false);
            if (e.target.value.trim() !== column.title) store.renameColumn(column.id, e.target.value.trim());
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setRenaming(false);
          }}
          className="h-7 w-full rounded-md border border-accent/60 bg-surface px-2 text-center text-xs text-ink outline-none"
        />
      ) : (
        <button
          ref={ref}
          onClick={() => setOpen(true)}
          className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium hover:bg-surface-2 hover:text-ink"
        >
          <Icon size={13} className="shrink-0 text-ink-3" />
          <span className="truncate">{column.title}</span>
          <SortArrow sort={sort} id={column.id} />
        </button>
      )}
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={column.title} width={220}>
          <MenuButton
            active={sort?.key === column.id && sort.dir === "asc"}
            onClick={() => {
              setOpen(false);
              setSort({ key: column.id, dir: "asc" });
            }}
          >
            <ArrowUpNarrowWide size={15} /> Sort: {sortLabel(column).asc}
          </MenuButton>
          <MenuButton
            active={sort?.key === column.id && sort.dir === "desc"}
            onClick={() => {
              setOpen(false);
              setSort({ key: column.id, dir: "desc" });
            }}
          >
            <ArrowDownWideNarrow size={15} /> Sort: {sortLabel(column).desc}
          </MenuButton>
          {sort?.key === column.id && (
            <MenuButton
              onClick={() => {
                setOpen(false);
                setSort(null);
              }}
            >
              <X size={15} /> Remove sort
            </MenuButton>
          )}
          <div className="my-1 h-px bg-line" />
          {hasLabels(column.type) && (
            <MenuButton
              onClick={() => {
                setOpen(false);
                setLabels(true);
              }}
            >
              <Tags size={15} /> Edit {column.type === "multiselect" ? "options" : "labels"}
            </MenuButton>
          )}
          <MenuButton
            onClick={() => {
              setOpen(false);
              setRenaming(true);
            }}
          >
            <Pencil size={15} /> Rename
          </MenuButton>
          {convertibleTo(column.type).map((t) => {
            const To = TYPE_ICON[t];
            return (
              <MenuButton
                key={t}
                onClick={() => {
                  setOpen(false);
                  store.changeColumnType(column.id, t);
                }}
              >
                <To size={15} /> Change to {COLUMN_TYPES.find((c) => c.type === t)?.label ?? t}
              </MenuButton>
            );
          })}
          <MenuButton
            danger
            onClick={() => {
              setOpen(false);
              store.deleteColumn(column.id);
            }}
          >
            <Trash2 size={15} /> Delete column
          </MenuButton>
        </Popover>
      )}
      {labels && (
        <Popover anchor={ref.current} onClose={() => setLabels(false)} title={`Edit ${column.title.toLowerCase()} ${column.type === "multiselect" ? "options" : "labels"}`} width={320}>
          <LabelEditor column={column} onSettings={(s) => store.setColumnSettings(column.id, s)} onDone={() => setLabels(false)} />
        </Popover>
      )}
    </div>
  );
}

export function ColumnTypePicker({ onPick }: { onPick: (t: ColumnType) => void }) {
  return (
    <>
      {COLUMN_TYPES.map((t) => {
        const Icon = TYPE_ICON[t.type];
        return (
          <MenuButton key={t.type} onClick={() => onPick(t.type)}>
            <Icon size={16} className="text-ink-3" /> {t.label}
          </MenuButton>
        );
      })}
    </>
  );
}

function AddColumnButton({ store, scope = "item" }: { store: BoardStore; scope?: ColumnScope }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const label = scope === "subtask" ? "Add subtask column" : "Add column";
  return (
    <div className="flex items-center pl-3">
      <button
        ref={ref}
        aria-label={label}
        title={label}
        onClick={() => setOpen(true)}
        className="grid h-7 w-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"
      >
        <Plus size={16} />
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={label} width={200}>
          <ColumnTypePicker
            onPick={(t) => {
              store.addColumn(t, scope);
              setOpen(false);
            }}
          />
        </Popover>
      )}
    </div>
  );
}

/* ------------------------- Mobile ------------------------- */

/** Long-press a card to start selecting; while selecting, a tap toggles instead of opening. */
/**
 * A phone card. Press and hold lifts it to drag it into a new place; let go without moving and
 * it toggles selection instead (the long-press). While selecting, a tap toggles.
 */
function SelectableCard({ id, sel, onReorder, children }: { id: string; sel: Selection; onReorder: (m: RowMove) => void; children: React.ReactNode }) {
  const picked = sel.selected.has(id);
  return (
    <div
      onPointerDown={(e) => {
        if (e.button !== 0 || sel.any) return;
        if ((e.target as HTMLElement).closest("input, textarea, select, a")) return;
        const itemEl = e.currentTarget.closest<HTMLElement>("[data-drag-item]");
        const root = e.currentTarget.closest<HTMLElement>("[data-mobile-list]");
        if (!itemEl || !root) return;
        startRowDrag(e.nativeEvent, root, itemEl, (m) => flushSync(() => onReorder(m)), {
          hold: HOLD_MS + 70,
          onHoldTap: () => {
            sel.toggle(id, false);
            if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(10);
          },
        });
      }}
      onContextMenu={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (sel.any) {
          e.preventDefault();
          e.stopPropagation();
          sel.toggle(id, false);
        }
      }}
      className={`relative select-none transition-colors [-webkit-touch-callout:none] ${picked ? "bg-accent/10" : ""}`}
    >
      {children}
    </div>
  );
}

function MobileGroup({
  store,
  group,
  items,
  collapsed,
  onToggle,
  openItem,
  filtering,
  sel,
  onReorder,
}: {
  store: BoardStore;
  group: Group;
  items: Item[];
  collapsed: boolean;
  onToggle: () => void;
  openItem: (id: string) => void;
  filtering: boolean;
  sel: Selection;
  onReorder: (m: RowMove) => void;
}) {
  return (
    <section aria-label={group.title}>
      <div className="mb-2 flex items-center justify-between">
        <GroupTitle store={store} group={group} count={items.length} collapsed={collapsed} onToggle={onToggle} />
      </div>
      {!collapsed && (
        <div className="rounded-2xl border border-line bg-surface shadow-card">
          {/* Rows, not cards: a divided list, about a third of the old height per task. */}
          <div data-drag-list={`g:${group.id}`} className="divide-y divide-line">
            {items.map((item) => (
              <div key={item.id} data-drag-item={item.id} className="overflow-hidden bg-surface first:rounded-t-2xl">
                <SelectableCard id={item.id} sel={sel} onReorder={onReorder}>
                  <MobileRow store={store} item={item} onOpen={() => openItem(item.id)} selecting={sel.any} picked={sel.selected.has(item.id)} />
                </SelectableCard>
              </div>
            ))}
          </div>
          {items.length === 0 && filtering && <p className="px-3 py-2.5 text-sm text-ink-3">No matching tasks.</p>}
          <div className={`h-11 ${items.length ? "border-t border-line" : ""}`}>
            <AddItemInput onAdd={(n) => store.addItem(group.id, n)} className="h-full px-1" />
          </div>
        </div>
      )}
    </section>
  );
}
