"use client";

import Link from "next/link";
import { flushSync } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  ChevronDown,
  LayoutGrid,
  ListTodo,
  LogOut,
  Menu,
  PanelLeftClose,
  Pin,
  Plus,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { createBoard, reorderBoards } from "@/app/actions";
import { HOLD_MS, startSortDrag } from "@/lib/sortDrag";
import { BOARD_SORT_COOKIE } from "@/lib/boardSort";
import type { BoardSummary } from "@/lib/types";
import { Avatar } from "./Avatar";
import { BoardIcon } from "./BoardIcon";
import { UpdatePrompt } from "./UpdatePrompt";
import { Logo } from "./Logo";
import { NotificationBell, NotificationsProvider } from "./Notifications";
import { SIDEBAR_COOKIE, SIDEBAR_EVENT, type SidebarMode } from "@/lib/theme";
import type { BoardSort } from "@/lib/boardSort";
import { BoardSortToggle } from "./BoardSortToggle";

type ShellUser = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
};

export function AppShell({
  user,
  boards,
  signOut,
  sidebarMode = "auto",
  boardSort = "created",
  children,
}: {
  user: ShellUser;
  boards: BoardSummary[];
  signOut: () => Promise<void>;
  sidebarMode?: SidebarMode;
  boardSort?: BoardSort;
  children: React.ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const [mode, setModeState] = useState<SidebarMode>(sidebarMode);
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<number | undefined>(undefined);
  const overlayRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    setDrawer(false);
    setPeek(false);
  }, [pathname]);

  const setMode = useCallback((next: SidebarMode) => {
    setModeState(next);
    setPeek(false);
    document.cookie = `${SIDEBAR_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  // The settings page can change the mode too.
  useEffect(() => {
    const h = (e: Event) => setMode((e as CustomEvent<SidebarMode>).detail);
    window.addEventListener(SIDEBAR_EVENT, h);
    return () => window.removeEventListener(SIDEBAR_EVENT, h);
  }, [setMode]);

  const toggleSidebar = useCallback(
    () => setMode(mode === "pinned" ? "auto" : "pinned"),
    [mode, setMode],
  );

  // Auto-hide: hovering the rail slides the full sidebar over the page; leaving hides it again.
  const enter = () => {
    window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => setPeek(true), 110);
  };
  const leave = () => {
    window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => {
      if (!overlayRef.current?.contains(document.activeElement)) setPeek(false);
    }, 260);
  };

  // "[" toggles the sidebar (when not typing)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        e.key !== "[" ||
        e.metaKey ||
        e.ctrlKey ||
        (t instanceof Element && t.closest("input, textarea, select, [contenteditable]"))
      )
        return;
      e.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [toggleSidebar]);

  return (
    <NotificationsProvider>
      <UpdatePrompt />
      <div className="flex min-h-dvh bg-canvas">
        {/* Desktop sidebar: one panel that slides in and out; the column width animates with it. */}
        <aside
          onMouseEnter={mode === "auto" ? enter : undefined}
          onMouseLeave={mode === "auto" ? leave : undefined}
          style={{ width: mode === "pinned" ? 264 : 68 }}
          className="sticky top-0 z-40 hidden h-dvh shrink-0 transition-[width] duration-[350ms] ease-[cubic-bezier(.65,0,.35,1)] lg:block"
        >
          <div
            aria-hidden={mode === "pinned"}
            className={`flex h-full w-[68px] flex-col items-center transition-opacity duration-[350ms] ease-[cubic-bezier(.65,0,.35,1)] ${mode === "pinned" ? "pointer-events-none opacity-0" : "opacity-100"}`}
          >
            <Rail user={user} boards={boards} onPin={() => setMode("pinned")} />
          </div>
          <div
            ref={overlayRef}
            inert={mode === "auto" && !peek}
            onBlur={(e) => {
              if (mode === "auto" && !e.currentTarget.contains(e.relatedTarget as Node)) leave();
            }}
            className={`absolute inset-y-0 left-0 flex w-[264px] flex-col bg-canvas transition-[translate,box-shadow] duration-[350ms] ease-[cubic-bezier(.65,0,.35,1)] ${
              mode === "pinned"
                ? "translate-x-0"
                : peek
                  ? "translate-x-0 border-r border-line shadow-pop"
                  : "pointer-events-none -translate-x-full"
            }`}
          >
            <Sidebar
              user={user}
              boards={boards}
              boardSort={boardSort}
              signOut={signOut}
              onPin={mode === "auto" ? () => setMode("pinned") : undefined}
              onCollapse={mode === "pinned" ? () => setMode("auto") : undefined}
            />
          </div>
        </aside>

        {/* Mobile drawer */}
        <div inert={!drawer} className={`fixed inset-0 z-50 lg:hidden ${drawer ? "" : "pointer-events-none"}`}>
            <button
              aria-label="Close menu"
              tabIndex={drawer ? 0 : -1}
              className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${drawer ? "opacity-100" : "opacity-0"}`}
              onClick={() => setDrawer(false)}
            />
            <aside
              className={`absolute inset-y-0 left-0 flex w-[84%] max-w-[300px] flex-col bg-canvas pt-safe pb-safe shadow-pop transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] ${
                drawer ? "translate-x-0" : "-translate-x-full"
              }`}
            >
              <button
                aria-label="Close menu"
                onClick={() => setDrawer(false)}
                className="absolute right-3 top-3 z-10 mt-[env(safe-area-inset-top)] grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-3"
              >
                <X size={18} />
              </button>
              <Sidebar user={user} boards={boards} boardSort={boardSort} signOut={signOut} />
            </aside>
        </div>

        <div className="flex min-w-0 flex-1 flex-col lg:py-2 lg:pr-2">
          {/* Mobile top bar */}
          <header className="sticky top-0 z-30 flex h-[calc(3.25rem+env(safe-area-inset-top))] items-center gap-1 border-b border-line bg-surface/90 px-2 pt-safe backdrop-blur-md lg:hidden">
            <button
              aria-label="Open menu"
              onClick={() => setDrawer(true)}
              className="grid h-11 w-11 place-items-center rounded-xl text-ink-2 active:bg-surface-3"
            >
              <Menu size={21} />
            </button>
            <Link href="/" className="flex items-center gap-2">
              <Logo size={24} />
              <span className="text-[15px] font-semibold tracking-tight">
                Cyber Tasks
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-1 pr-1.5">
              <NotificationBell variant="mobile" />
              <Avatar
                name={user.name}
                email={user.email}
                image={user.image}
                size={30}
              />
            </div>
          </header>
          <main className="min-w-0 flex-1 bg-surface lg:h-[calc(100dvh-1rem)] lg:flex-none lg:overflow-y-auto lg:rounded-2xl lg:border lg:border-line lg:shadow-card thin-scrollbar">
            {children}
          </main>
        </div>
      </div>
    </NotificationsProvider>
  );
}

/** Collapsed desktop sidebar: icons only. */
function Rail({
  user,
  boards,
  onPin,
}: {
  user: ShellUser;
  boards: BoardSummary[];
  onPin: () => void;
}) {
  const pathname = usePathname();
  const item = (active: boolean) =>
    `grid h-10 w-10 place-items-center rounded-xl transition ${
      active
        ? "bg-highlight text-on-highlight"
        : "text-ink-3 hover:bg-surface-3/60 hover:text-ink"
    }`;
  return (
    <>
      <Link href="/" aria-label="Cyber Tasks home" className="mt-5">
        <Logo size={30} />
      </Link>
      <button
        onClick={onPin}
        aria-label="Keep sidebar open"
        title="Keep sidebar open  ["
        className="mt-4 grid h-10 w-10 place-items-center rounded-xl text-ink-3 hover:bg-surface-3 hover:text-ink"
      >
        <Pin size={17} />
      </button>
      <nav className="thin-scrollbar mt-3 flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto border-t border-line pt-3">
        <Link
          href="/"
          aria-label="All boards"
          title="All boards"
          className={item(pathname === "/")}
        >
          <LayoutGrid size={18} />
        </Link>
        <Link
          href="/tasks"
          aria-label="Open tasks"
          title="Open tasks"
          className={item(pathname === "/tasks")}
        >
          <ListTodo size={18} />
        </Link>
        {boards.map((b) => (
          <Link
            key={b.id}
            href={`/b/${b.id}`}
            aria-label={b.name}
            title={b.name}
            className={item(pathname === `/b/${b.id}`)}
          >
            <BoardIcon icon={b.icon} size={18} />
          </Link>
        ))}
      </nav>
      <div className="flex flex-col items-center gap-2 pb-4 pt-2">
        <NotificationBell variant="rail" />
        <Link
          href="/settings"
          aria-label="Settings"
          title="Settings"
          className={item(pathname === "/settings")}
        >
          <Settings size={18} />
        </Link>
        <span title={user.email}>
          <Avatar
            name={user.name}
            email={user.email}
            image={user.image}
            size={34}
          />
        </span>
      </div>
    </>
  );
}

function Sidebar({
  user,
  boards,
  boardSort,
  signOut,
  onCollapse,
  onPin,
}: {
  user: ShellUser;
  boards: BoardSummary[];
  boardSort: BoardSort;
  signOut: () => Promise<void>;
  onCollapse?: () => void;
  onPin?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(true);
  const [pending, start] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" focuses board search (when not typing elsewhere)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.key !== "/" || (t instanceof Element && t.closest("input, textarea, [contenteditable]")))
        return;
      if (!searchRef.current?.offsetParent) return; // hidden copy
      e.preventDefault();
      searchRef.current.focus();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Local copy so a dragged board stays put while the server catches up.
  const [ordered, setOrdered] = useState(boards);
  useEffect(() => setOrdered(boards), [boards]);
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? ordered.filter((b) => b.name.toLowerCase().includes(q)) : ordered;
  }, [ordered, filter]);
  const dragBoard = (e: React.PointerEvent<HTMLElement>) => {
    if (filter.trim()) return; // order only makes sense on the full list
    startSortDrag(e.nativeEvent, {
      item: e.currentTarget,
      axis: "y",
      hold: HOLD_MS,
      scroller: e.currentTarget.closest<HTMLElement>(".overflow-y-auto"),
      onDrop: (id, before) => {
        const list = ordered.filter((b) => b.id !== id);
        const moved = ordered.find((b) => b.id === id);
        if (!moved) return;
        const at = before ? list.findIndex((b) => b.id === before) : -1;
        list.splice(at < 0 ? list.length : at, 0, moved);
        flushSync(() => setOrdered(list));
        // Dragging switches the list to your own order.
        document.cookie = `${BOARD_SORT_COOKIE}=custom; path=/; max-age=31536000; samesite=lax`;
        reorderBoards(list.map((b) => b.id)).then(() => router.refresh());
      },
    });
  };

  const submit = () =>
    start(async () => {
      const id = await createBoard({ name: name || "New board" });
      setName("");
      setCreating(false);
      router.push(`/b/${id}`);
    });

  return (
    <>
      <div className="flex items-center gap-2.5 px-5 pb-3 pt-5">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <Logo size={30} />
          <span className="truncate text-[17px] font-semibold tracking-tight">
            Cyber Tasks
          </span>
        </Link>
        {onCollapse && (
          <button
            onClick={onCollapse}
            aria-label="Auto-hide sidebar"
            title="Auto-hide sidebar  ["
            className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"
          >
            <PanelLeftClose size={17} />
          </button>
        )}
        {onPin && (
          <button
            onClick={onPin}
            aria-label="Keep sidebar open"
            title="Keep sidebar open  ["
            className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"
          >
            <Pin size={16} />
          </button>
        )}
      </div>

      <div className="px-4">
        <label className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3 shadow-card focus-within:border-accent/60">
          <Search size={16} className="shrink-0 text-ink-3" />
          <input
            ref={searchRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search boards"
            aria-label="Search boards"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
          />
          <kbd className="hidden h-6 min-w-6 place-items-center rounded-md border border-line bg-surface-2 px-1.5 text-[11px] font-medium text-ink-3 lg:grid">
            /
          </kbd>
        </label>
      </div>

      <nav className="mt-4 space-y-0.5 px-3">
        <NavLink
          href="/"
          active={pathname === "/"}
          icon={<LayoutGrid size={18} />}
          label="All boards"
        />
        <NavLink
          href="/tasks"
          active={pathname === "/tasks"}
          icon={<ListTodo size={18} />}
          label="Open tasks"
        />
      </nav>

      <div className="mt-5 flex items-center justify-between px-5">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1 text-[13px] font-medium text-ink-3 hover:text-ink-2"
          aria-expanded={open}
        >
          Boards{" "}
          <ChevronDown
            size={14}
            className={`transition ${open ? "" : "-rotate-90"}`}
          />
        </button>
        <span className="ml-auto" />
        <BoardSortToggle sort={boardSort} className="h-7 w-7 justify-center" />
        <button
          aria-label="New board"
          onClick={() => setCreating((v) => !v)}
          className="grid h-7 w-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"
        >
          <Plus size={16} />
        </button>
      </div>

      {creating && (
        <form
          className="mx-3 mt-2 flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Board name"
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-accent"
          />
          <button
            disabled={pending}
            className="h-9 rounded-lg bg-accent px-3 text-sm font-medium text-on-accent disabled:opacity-50"
          >
            Add
          </button>
        </form>
      )}

      <div className="thin-scrollbar mt-1.5 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {open && (
          <>
            {shown.length === 0 && (
              <p className="px-3 py-2 text-sm text-ink-3">
                {boards.length ? "No matching boards." : "No boards yet."}
              </p>
            )}
            {shown.map((b) => (
              <NavLink
                key={b.id}
                sortId={b.id}
                onPointerDown={dragBoard}
                href={`/b/${b.id}`}
                active={pathname === `/b/${b.id}`}
                icon={<BoardIcon icon={b.icon} size={18} />}
                label={b.name}
                trailing={
                  b.role === "member" ? (
                    <Users
                      size={14}
                      className="text-ink-3"
                      aria-label="Shared with you"
                    />
                  ) : null
                }
              />
            ))}
          </>
        )}
      </div>

      <div className="space-y-0.5 px-3 pb-4 pt-2">
        <NotificationBell variant="sidebar" />
        <NavLink
          href="/settings"
          active={pathname === "/settings"}
          icon={<Settings size={18} />}
          label="Settings"
        />
        <div className="flex items-center gap-3 rounded-xl px-2 pt-1">
          <Avatar
            name={user.name}
            email={user.email}
            image={user.image}
            size={34}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {user.name ?? user.email}
            </p>
            <p className="truncate text-xs text-ink-3">{user.email}</p>
          </div>
          <form action={signOut}>
            <button
              aria-label="Sign out"
              title="Sign out"
              className="grid h-9 w-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"
            >
              <LogOut size={17} />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

function NavLink({
  href,
  active,
  icon,
  label,
  trailing,
  sortId,
  onPointerDown,
}: {
  href: string;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  trailing?: React.ReactNode;
  /** Makes the link a draggable item in a sortable list. */
  sortId?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLElement>) => void;
}) {
  return (
    <Link
      href={href}
      {...(sortId ? { "data-sort-id": sortId, draggable: false, onPointerDown } : {})}
      aria-current={active ? "page" : undefined}
      className={`flex h-10 items-center gap-3 rounded-xl px-3 text-[14.5px] transition ${
        active
          ? "bg-highlight font-medium text-on-highlight"
          : "text-ink-2 hover:bg-surface-3/60 hover:text-ink"
      }`}
    >
      <span className={active ? "text-on-highlight" : "text-ink-3"}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </Link>
  );
}
