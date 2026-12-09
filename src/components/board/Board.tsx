"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CircleCheck,
  CircleDashed,
  Archive,
  CalendarRange,
  Columns3,
  FolderPlus,
  KanbanSquare,
  LogOut,
  MoreHorizontal,
  PieChart,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { BoardData, Item } from "@/lib/types";
import { AutomationsPanel } from "../automations/AutomationsPanel";
import { BoardIconPicker } from "../BoardIcon";
import { ArchivedDialog } from "./ArchivedDialog";
import { BulkBar } from "./BulkBar";
import type { RowMove } from "./rowDrag";

const byPosition = (a: Item, b: Item) => a.position - b.position;
import { firstOf, isDone } from "./helpers";
import { FilterButton, SortButton } from "./FilterSort";
import { ItemDrawer } from "./ItemDrawer";
import { KanbanView } from "./KanbanView";
import {
  type Rule,
  type Sort,
  applyRules,
  countActive,
  sortItems,
} from "./query";
import { SummaryView } from "./SummaryView";
import { ColumnTypePicker, TableView } from "./TableView";
import { TimelineView } from "./TimelineView";
import { InlineEdit, MenuButton, Popover } from "./ui";
import { useBoard } from "./useBoard";

type View = "table" | "kanban" | "timeline" | "summary";
const VIEWS: { key: View; label: string; icon: typeof Table2 }[] = [
  { key: "table", label: "Table", icon: Table2 },
  { key: "kanban", label: "Kanban", icon: KanbanSquare },
  { key: "timeline", label: "Timeline", icon: CalendarRange },
  { key: "summary", label: "Summary", icon: PieChart },
];

function readLocal<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

type Prefs = {
  view?: View;
  collapsed?: string[];
  expanded?: string[];
  rules?: Rule[];
  sort?: Sort;
  subRules?: Rule[];
  subSort?: Sort;
  /** Completed tasks are hidden unless this is true (stored as showDone so old saved "off" values don't count). */
  showDone?: boolean;
};

export function Board({
  initial,
  me,
  initialOpenId = null,
}: {
  initial: BoardData;
  me: string;
  initialOpenId?: string | null;
}) {
  const store = useBoard(initial);
  const {
    board,
    columns,
    subColumns,
    groups,
    items,
    members,
    role,
    automationCount,
  } = store.data;

  const [view, setView] = useState<View>("table");
  const [query, setQuery] = useState("");
  const [rules, setRules] = useState<Rule[]>([]);
  const [sort, setSort] = useState<Sort>(null);
  const [subRules, setSubRules] = useState<Rule[]>([]);
  const [subSort, setSubSort] = useState<Sort>(null);
  const [hideDone, setHideDone] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [colMenu, setColMenu] = useState(false);
  const [automate, setAutomate] = useState(false);
  const [archived, setArchived] = useState(false);
  const [confirmDanger, setConfirmDanger] = useState(false);
  const menuRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const colRef = useRef<HTMLButtonElement>(null);

  // ⌘K / Ctrl+K focuses task search
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Deep link (?item=…): drop the param once opened so a refresh doesn't reopen it.
  useEffect(() => {
    if (!initialOpenId) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("item");
    window.history.replaceState(null, "", url.toString());
  }, [initialOpenId]);

  const prefsKey = `ct:board:${board.id}`;
  useEffect(() => {
    const p = readLocal<Prefs>(prefsKey, {});
    if (p.view && VIEWS.some((v) => v.key === p.view)) setView(p.view);
    if (p.collapsed) setCollapsed(new Set(p.collapsed));
    if (p.expanded) setExpanded(new Set(p.expanded));
    if (Array.isArray(p.rules)) setRules(p.rules);
    if (p.sort) setSort(p.sort);
    if (Array.isArray(p.subRules)) setSubRules(p.subRules);
    if (p.subSort) setSubSort(p.subSort);
    setHideDone(p.showDone !== true);
  }, [prefsKey]);
  useEffect(
    () =>
      writeLocal(prefsKey, {
        view,
        collapsed: [...collapsed],
        expanded: [...expanded],
        rules,
        sort,
        subRules,
        subSort,
        showDone: !hideDone,
      }),
    [prefsKey, view, collapsed, expanded, rules, sort, subRules, subSort, hideDone],
  );

  // Drop selected rows that no longer exist (deleted, archived, or removed by a collaborator).
  useEffect(() => {
    setSelected((s) => {
      if (!s.size) return s;
      const live = new Set(items.map((i) => i.id));
      const next = new Set([...s].filter((id) => live.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [items]);
  useEffect(() => setSelected(new Set()), [view]);
  const clearSelection = useCallback(() => setSelected(new Set()), []);

  const toggleIn =
    (set: React.Dispatch<React.SetStateAction<Set<string>>>) => (id: string) =>
      set((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const toggleCollapsed = useCallback(toggleIn(setCollapsed), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const toggleExpanded = useCallback(toggleIn(setExpanded), []);

  // Views list top-level tasks; a search also matches a task's subtasks.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const top = items.filter((i) => !i.parentId && !(hideDone && isDone(i, columns))).sort(byPosition);
    const searched = q
      ? top.filter(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            items.some(
              (s) => s.parentId === i.id && s.name.toLowerCase().includes(q),
            ),
        )
      : top;
    return sortItems(
      applyRules(searched, columns, rules, me),
      columns,
      sort,
      members,
    );
  }, [items, query, rules, sort, columns, members, me, hideDone]);
  const filtering = Boolean(query.trim() || countActive(rules, columns) || hideDone);
  // The quick "hide completed" switch needs a status column to know what's done.
  const hasStatus = Boolean(firstOf(columns, "status") || firstOf(subColumns, "status"));
  const doneCount = items.filter((i) => isDone(i, i.parentId ? subColumns : columns)).length;

  /**
   * Drag and drop: rebuild the order of the lists involved and save it. With a sort active,
   * the sorted order becomes the manual order (for every list it applied to) and the sort turns off.
   */
  const reorder = (m: RowMove) => {
    const sub = m.kind === "sub";
    const dragged = items.find((i) => i.id === m.id);
    if (!dragged) return;
    const activeSort = sub ? subSort : sort;
    const cols = sub ? subColumns : columns;
    const listOf = (key: string) => {
      const list = items.filter((i) => (sub ? i.parentId === key : !i.parentId && i.groupId === key)).sort(byPosition);
      return activeSort ? sortItems(list, cols, activeSort, members) : list;
    };
    const from = sub ? dragged.parentId! : dragged.groupId;
    const to = sub ? (m.parentId ?? from) : (m.groupId ?? from);
    const keys = activeSort
      ? [...new Set(items.filter((i) => (sub ? i.parentId : !i.parentId)).map((i) => (sub ? i.parentId! : i.groupId)))]
      : [...new Set([from, to])];
    if (!keys.includes(to)) keys.push(to);
    const updates: { id: string; position: number; groupId?: string }[] = [];
    for (const key of keys) {
      const list = listOf(key).filter((i) => i.id !== m.id);
      if (key === to) {
        const at = m.beforeId ? list.findIndex((i) => i.id === m.beforeId) : -1;
        list.splice(at < 0 ? list.length : at, 0, dragged);
      }
      list.forEach((it, position) => {
        const regroup = !sub && it.id === m.id && to !== from;
        if (it.position !== position || regroup) updates.push({ id: it.id, position, ...(regroup ? { groupId: to } : {}) });
      });
    }
    if (activeSort) (sub ? setSubSort : setSort)(null);
    store.reorder(updates);
  };

  /**
   * Kanban lanes mix groups, so the whole board is treated as one list in the order the views
   * show it, the card goes between its new neighbours, and everything is renumbered.
   */
  const reorderFlat = (id: string, beforeId: string | null, afterId: string | null) => {
    const dragged = items.find((i) => i.id === id);
    if (!dragged) return;
    const top = items.filter((i) => !i.parentId).sort(byPosition);
    const list = (sort ? sortItems(top, columns, sort, members) : top).filter((i) => i.id !== id);
    const at = beforeId ? list.findIndex((i) => i.id === beforeId) : list.findIndex((i) => i.id === afterId) + 1;
    if (at < 0 || (!beforeId && at === 0)) return;
    list.splice(at, 0, dragged);
    const updates = list.flatMap((it, position) => (it.position !== position ? [{ id: it.id, position }] : []));
    if (sort) setSort(null);
    store.reorder(updates);
  };

  // Subtasks have their own filter and sort, applied under each expanded task.
  const subView = useCallback(
    (subs: Item[]) =>
      sortItems(
        applyRules(hideDone ? subs.filter((s) => !isDone(s, subColumns)) : subs, subColumns, subRules, me),
        subColumns,
        subSort,
        members,
      ),
    [subColumns, subRules, subSort, members, me, hideDone],
  );
  const subControls = (
    <>
      <FilterButton
        mini
        noun="subtask"
        columns={subColumns}
        members={members}
        rules={subRules}
        setRules={setSubRules}
      />
      <SortButton
        mini
        noun="subtask"
        columns={subColumns}
        sort={subSort}
        setSort={setSubSort}
      />
    </>
  );

  const newItem = () => {
    if (!groups.length) return;
    const id = store.addItem(groups[0].id, "New task");
    setCollapsed((s) => {
      const n = new Set(s);
      n.delete(groups[0].id);
      return n;
    });
    setFreshId(id);
    setOpenId(id);
  };

  const closeMenu = () => {
    setMenu(false);
    setConfirmDanger(false);
  };

  return (
    <div className="pb-24 md:pb-10">
      {/* Header */}
      <div className="flex items-start gap-3 border-b border-line px-4 pb-3 pt-4 md:items-center md:px-6 md:py-3">
        <BoardIconPicker
          icon={board.icon}
          onPick={store.setIcon}
          className="mt-0.5 hidden h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink-2 shadow-card transition hover:border-accent/50 hover:text-accent md:grid"
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] md:text-[18px]">
            <InlineEdit
              ariaLabel="Board name"
              value={board.name}
              onSave={store.renameBoard}
              className="-ml-1.5 block max-w-full px-1.5 py-0.5"
            />
          </h1>
          <div className="text-[13px] text-ink-3">
            <InlineEdit
              ariaLabel="Board description"
              value={board.description}
              placeholder="Add a description"
              onSave={store.setDescription}
              className="-ml-1.5 block max-w-full px-1.5"
            />
          </div>
        </div>

        <button
          onClick={() => setAutomate(true)}
          aria-label={`Automations${automationCount ? ` (${automationCount} active)` : ""}`}
          className="flex h-10 shrink-0 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium shadow-card hover:bg-surface-2"
        >
          <Zap
            size={16}
            className={
              automationCount ? "fill-accent/25 text-accent" : "text-ink-2"
            }
          />
          <span className="hidden sm:inline">Automate</span>
          {automationCount > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent/12 px-1 text-[11px] font-semibold text-accent">
              {automationCount}
            </span>
          )}
        </button>

        <button
          ref={menuRef}
          aria-label="Board options"
          onClick={() => setMenu(true)}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink-2 shadow-card hover:bg-surface-2 hover:text-ink"
        >
          <MoreHorizontal size={18} />
        </button>
        {menu && (
          <Popover
            anchor={menuRef.current}
            onClose={closeMenu}
            title="Board"
            width={240}
          >
            <MenuButton
              onClick={() => {
                closeMenu();
                setAutomate(true);
              }}
            >
              <Zap size={16} /> Automations
            </MenuButton>
            <MenuButton
              onClick={() => {
                store.addGroup();
                closeMenu();
              }}
            >
              <FolderPlus size={16} /> Add group
            </MenuButton>
            <MenuButton
              onClick={() => {
                closeMenu();
                setArchived(true);
              }}
            >
              <Archive size={16} /> Archived tasks
            </MenuButton>
            <div className="my-1 h-px bg-line" />
            {role === "owner" ? (
              <MenuButton
                danger
                onClick={() =>
                  confirmDanger ? store.deleteBoard() : setConfirmDanger(true)
                }
              >
                <Trash2 size={16} />{" "}
                {confirmDanger ? "Tap again to delete board" : "Delete board"}
              </MenuButton>
            ) : (
              <MenuButton
                danger
                onClick={() =>
                  confirmDanger ? store.leaveBoard() : setConfirmDanger(true)
                }
              >
                <LogOut size={16} />{" "}
                {confirmDanger ? "Tap again to leave" : "Leave board"}
              </MenuButton>
            )}
          </Popover>
        )}
      </div>

      {/* Toolbar */}
      <div className="sticky top-[calc(3.25rem+env(safe-area-inset-top))] z-20 bg-surface/90 backdrop-blur-md lg:top-0">
        <div className="@container">
          <div className="flex items-center gap-2 px-4 py-3 md:px-6">
            <div
              role="tablist"
              aria-label="Views"
              className="mr-auto hidden shrink-0 rounded-xl bg-surface-2 p-1 md:flex"
            >
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  role="tab"
                  onClick={() => setView(v.key)}
                  aria-selected={view === v.key}
                  className={`flex h-8 items-center gap-2 rounded-[10px] px-3 text-sm font-medium transition ${
                    view === v.key
                      ? "bg-surface text-ink shadow-card"
                      : "text-ink-3 hover:text-ink"
                  }`}
                >
                  <v.icon size={16} />{" "}
                  <span className="hidden @4xl:inline">{v.label}</span>
                </button>
              ))}
            </div>

            <label className="relative flex h-10 min-w-24 flex-1 items-center md:max-w-64">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 text-ink-3"
              />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                aria-label="Search tasks"
                type="search"
                className="h-full w-full rounded-xl border border-line bg-surface pl-9 pr-14 text-sm shadow-card outline-none placeholder:text-ink-3 focus:border-accent/60 focus:ring-4 focus:ring-accent/10"
              />
              {query ? (
                <button
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 text-ink-3 hover:text-ink"
                >
                  <X size={15} />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2 hidden h-6 items-center rounded-md border border-line bg-surface-2 px-1.5 text-[11px] font-medium text-ink-3 @2xl:flex">
                  ⌘K
                </kbd>
              )}
            </label>

            <FilterButton
              columns={columns}
              members={members}
              rules={rules}
              setRules={setRules}
            />
            <SortButton columns={columns} sort={sort} setSort={setSort} />
            {hasStatus && (
              <button
                onClick={() => setHideDone((v) => !v)}
                aria-pressed={hideDone}
                aria-label={hideDone ? "Show completed tasks" : "Hide completed tasks"}
                title={hideDone ? `Show completed tasks (${doneCount} hidden)` : "Hide completed tasks"}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-medium shadow-card transition ${
                  hideDone ? "border-accent/40 bg-accent/10 text-accent" : "border-line bg-surface text-ink-2 hover:text-ink"
                }`}
              >
                {hideDone ? <CircleDashed size={16} /> : <CircleCheck size={16} />}
                <span className="hidden whitespace-nowrap @2xl:inline">{hideDone ? "Show done" : "Hide done"}</span>
                {hideDone && doneCount > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-md bg-accent/15 px-1 text-xs tabular-nums">{doneCount}</span>
                )}
              </button>
            )}

            <button
              ref={colRef}
              onClick={() => setColMenu(true)}
              aria-label="Add column"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface text-ink-2 shadow-card md:hidden"
            >
              <Columns3 size={16} />
            </button>
            {colMenu && (
              <Popover
                anchor={colRef.current}
                onClose={() => setColMenu(false)}
                title="Add column"
                width={200}
              >
                <ColumnTypePicker
                  onPick={(t) => {
                    store.addColumn(t);
                    setColMenu(false);
                    store.notify("Column added — you'll see it in each task.");
                  }}
                />
              </Popover>
            )}

            <span className="mx-1 hidden h-6 w-px bg-line md:block" />
            <button
              onClick={newItem}
              aria-label="Create task"
              className="hidden h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-3 text-sm font-medium text-on-accent shadow-card hover:bg-accent-hover md:flex @3xl:px-4"
            >
              <Plus size={17} />{" "}
              <span className="hidden @3xl:inline">Create Task</span>
            </button>
          </div>
        </div>
      </div>

      <div className="pt-1">
        {view === "table" && (
          <TableView
            store={store}
            items={filtered}
            collapsed={collapsed}
            toggleCollapsed={toggleCollapsed}
            expanded={expanded}
            toggleExpanded={toggleExpanded}
            openItem={setOpenId}
            filtering={filtering}
            sort={sort}
            setSort={setSort}
            subView={subView}
            subSort={subSort}
            setSubSort={setSubSort}
            subControls={subControls}
            selected={selected}
            setSelected={setSelected}
            onReorder={reorder}
          />
        )}
        {view === "kanban" && (
          <KanbanView store={store} items={filtered} openItem={setOpenId} onReorder={reorderFlat} />
        )}
        {view === "timeline" && (
          <TimelineView store={store} items={filtered} openItem={setOpenId} />
        )}
        {view === "summary" && (
          <SummaryView store={store} items={filtered} openItem={setOpenId} />
        )}
      </div>

      {/* Mobile bottom bar */}
      <nav
        aria-label="Views"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-safe backdrop-blur md:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {VIEWS.slice(0, 2).map((v) => (
            <TabButton
              key={v.key}
              active={view === v.key}
              onClick={() => setView(v.key)}
              icon={<v.icon size={20} />}
              label={v.label}
            />
          ))}
          <div className="flex justify-center">
            <button
              onClick={newItem}
              aria-label="Create task"
              className="-mt-6 grid h-14 w-14 place-items-center rounded-2xl bg-accent text-on-accent shadow-pop ring-4 ring-surface active:scale-95"
            >
              <Plus size={26} strokeWidth={2.5} />
            </button>
          </div>
          {VIEWS.slice(2).map((v) => (
            <TabButton
              key={v.key}
              active={view === v.key}
              onClick={() => setView(v.key)}
              icon={<v.icon size={20} />}
              label={v.label}
            />
          ))}
        </div>
      </nav>

      {openId && (
        <ItemDrawer
          key={openId}
          store={store}
          itemId={openId}
          openItem={setOpenId}
          autoFocusName={openId === freshId}
          onClose={() => {
            setOpenId(null);
            setFreshId(null);
          }}
        />
      )}
      {automate && (
        <AutomationsPanel store={store} onClose={() => setAutomate(false)} />
      )}
      {archived && (
        <ArchivedDialog store={store} onClose={() => setArchived(false)} />
      )}

      {selected.size > 0 && (
        <BulkBar store={store} selected={selected} clear={clearSelection} />
      )}

      {store.toast && (
        <div
          role="status"
          className={`animate-pop-in fixed left-1/2 z-[70] max-w-[90vw] -translate-x-1/2 truncate rounded-xl bg-ink px-4 py-2.5 text-sm font-medium text-surface shadow-pop ${selected.size ? "bottom-40 md:bottom-24" : "bottom-24 md:bottom-6"}`}
        >
          {store.toast}
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "text-accent" : "text-ink-3"}`}
    >
      {icon}
      {label}
    </button>
  );
}
