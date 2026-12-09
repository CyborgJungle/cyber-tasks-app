"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Bell, BellOff, Zap } from "lucide-react";
import { listNotifications, markNotificationsRead } from "@/app/actions";
import type { AppNotification } from "@/lib/types";
import { Popover } from "./board/ui";

type Ctx = { items: AppNotification[]; unread: number; refresh: () => void; markRead: () => void };
const NotificationsCtx = createContext<Ctx>({ items: [], unread: 0, refresh: () => {}, markRead: () => {} });

/** One shared poller for every bell in the shell (rail, sidebar, mobile bar). */
export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(() => {
    listNotifications()
      .then((r) => {
        setItems(r.items);
        setUnread(r.unread);
      })
      .catch(() => {});
  }, []);

  const markRead = useCallback(() => {
    setUnread(0);
    setItems((l) => l.map((n) => ({ ...n, read: true })));
    markNotificationsRead().catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const t = window.setInterval(() => document.visibilityState === "visible" && refresh(), 45_000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("ct-notifications-refresh", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("ct-notifications-refresh", onFocus);
    };
  }, [refresh]);

  return <NotificationsCtx.Provider value={{ items, unread, refresh, markRead }}>{children}</NotificationsCtx.Provider>;
}

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Bell button + popover. `variant` only changes the trigger's look. */
export function NotificationBell({ variant }: { variant: "rail" | "sidebar" | "mobile" }) {
  const { items, unread, markRead } = useContext(NotificationsCtx);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  const toggle = () => {
    if (!open && unread) markRead();
    setOpen(!open);
  };

  const badge =
    unread > 0 ? (
      <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10.5px] font-bold leading-none text-on-accent ring-2 ring-canvas">
        {unread > 9 ? "9+" : unread}
      </span>
    ) : null;

  const trigger =
    variant === "sidebar" ? (
      <button
        ref={ref}
        onClick={toggle}
        className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-[14.5px] text-ink-2 transition hover:bg-surface-3/60 hover:text-ink"
      >
        <span className="relative text-ink-3">
          <Bell size={18} />
        </span>
        <span className="flex-1 text-left">Notifications</span>
        {unread > 0 && <span className="rounded-full bg-accent px-1.5 text-[11.5px] font-bold leading-5 text-on-accent">{unread > 9 ? "9+" : unread}</span>}
      </button>
    ) : (
      <button
        ref={ref}
        onClick={toggle}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        title="Notifications"
        className={`relative grid place-items-center rounded-xl text-ink-3 transition hover:text-ink ${variant === "rail" ? "h-10 w-10 hover:bg-surface-3/60" : "h-11 w-11 active:bg-surface-3"}`}
      >
        <Bell size={variant === "rail" ? 18 : 20} />
        {badge}
      </button>
    );

  return (
    <>
      {trigger}
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title="Notifications" width={340}>
          {items.length === 0 ? (
            <div className="px-3 py-8 text-center text-sm text-ink-3">
              <BellOff size={22} className="mx-auto mb-2 opacity-60" />
              No notifications yet. Automations can send them to you.
            </div>
          ) : (
            <ul className="space-y-0.5">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => {
                      setOpen(false);
                      router.push(n.itemId ? `/b/${n.boardId}?item=${n.itemId}` : `/b/${n.boardId}`);
                    }}
                    className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-surface-2"
                  >
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
                      <Zap size={14} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-[13.5px] leading-snug ${n.read ? "text-ink-2" : "font-medium text-ink"}`}>{n.body}</span>
                      <span className="mt-0.5 block text-[11.5px] text-ink-3">
                        {n.boardName} · {ago(n.createdAt)}
                      </span>
                    </span>
                    {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Popover>
      )}
    </>
  );
}
