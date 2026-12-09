"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { CircleDot, Plus } from "lucide-react";
import { EMPTY_LABEL_COLOR, labelsOf } from "@/lib/constants";
import type { Item } from "@/lib/types";
import { firstOf } from "./helpers";
import { LabelIcon } from "./icons";
import { TaskCard } from "./TaskCard";
import type { BoardStore } from "./useBoard";

type Drag = {
  id: string;
  from: string; // lane key the card started in
  lane: string | null; // lane under the pointer
  /** Where the card would go among the target lane's other cards. */
  index: number;
  w: number;
  h: number;
  offX: number;
  offY: number;
  /** Set while the card flies to its landing spot. */
  landing?: { x: number; y: number };
};

const MOUSE_SLOP = 6;
const TOUCH_HOLD_MS = 220;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function KanbanView({
  store,
  items,
  openItem,
  onReorder,
}: {
  store: BoardStore;
  items: Item[];
  openItem: (id: string) => void;
  /** Place a card between two neighbours (either may be missing at a lane's ends). */
  onReorder: (id: string, beforeId: string | null, afterId: string | null) => void;
}) {
  const { columns, groups } = store.data;
  const status = firstOf(columns, "status");
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const settleId = useRef<string | null>(null);
  // The floating card follows the pointer through direct style writes, not React renders.
  const ghost = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0, tilt: 0 });
  dragRef.current = drag;
  const paint = () => {
    const d = dragRef.current;
    const el = ghost.current;
    if (!d || !el || d.landing) return;
    const p = pos.current;
    el.style.transform = `translate(${p.x - d.offX}px, ${p.y - d.offY}px) rotate(${p.tilt}deg) scale(1.04)`;
  };
  useLayoutEffect(paint);

  // FLIP: cards that moved because the slot moved glide from where they were drawn.
  const flip = useRef<Map<string, DOMRect> | null>(null);
  const flipKey = (el: HTMLElement) => (el.dataset.slot !== undefined ? "slot" : el.dataset.card!);
  const snap = () => {
    if (reducedMotion()) return;
    const m = new Map<string, DOMRect>();
    scroller.current?.querySelectorAll<HTMLElement>("[data-card],[data-slot]").forEach((el) => m.set(flipKey(el), el.getBoundingClientRect()));
    flip.current = m;
  };
  useLayoutEffect(() => {
    const m = flip.current;
    if (!m) return;
    flip.current = null;
    scroller.current?.querySelectorAll<HTMLElement>("[data-card],[data-slot]").forEach((el) => {
      const key = flipKey(el);
      el.getAnimations().forEach((a) => a.id === "flip" && a.cancel());
      const old = m.get(key);
      if (!old) {
        if (key === "slot") el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140 }).id = "flip";
        return;
      }
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 190, easing: "cubic-bezier(.2,.8,.2,1)" }).id = "flip";
    });
  });

  // After a drop re-renders the card in its new lane, give it a little bounce.
  useLayoutEffect(() => {
    const id = settleId.current;
    if (!id || drag) return;
    settleId.current = null;
    const el = document.querySelector<HTMLElement>(`[data-card="${id}"]`);
    if (!el || reducedMotion()) return;
    el.animate(
      [
        { transform: "scale(1.04) rotate(1.5deg)" },
        { transform: "scale(0.97) rotate(-0.5deg)", offset: 0.55 },
        { transform: "scale(1) rotate(0)" },
      ],
      { duration: 380, easing: "cubic-bezier(.3,1.4,.5,1)" },
    );
  });

  if (!status) {
    return (
      <div className="mx-4 mt-2 rounded-2xl border border-line bg-surface-2 p-8 text-center md:mx-6">
        <p className="font-semibold">Kanban needs a Status column</p>
        <p className="mt-1 text-sm text-ink-2">Add one and your tasks will line up in lanes.</p>
        <button
          onClick={() => store.addColumn("status")}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-on-accent hover:bg-accent-hover"
        >
          <CircleDot size={16} /> Add status column
        </button>
      </div>
    );
  }

  const lanes: { key: string; label: string; color: string; done?: boolean }[] = [...labelsOf(status), { key: "", label: "No status", color: EMPTY_LABEL_COLOR }];
  const known = (v: unknown) => lanes.some((l) => l.key && l.key === v);
  const laneOf = (i: Item) => (known(i.values[status.id]) ? String(i.values[status.id]) : "");
  const groupOf = (id: string) => groups.find((g) => g.id === id);
  const add = (laneKey: string) => {
    const id = store.addItem(groups[0].id, "New task", { [status.id]: laneKey || null });
    openItem(id);
  };

  /* ------------------------------------------------------------ pointer drag */

  // The lane is picked by column, so dropping anywhere above or below its cards counts.
  const laneAt = (x: number) => {
    let best: string | null = null;
    let bestDist = Infinity;
    scroller.current?.querySelectorAll<HTMLElement>("[data-lane]").forEach((el) => {
      const r = el.getBoundingClientRect();
      const dist = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      if (dist < bestDist) {
        bestDist = dist;
        best = el.getAttribute("data-lane");
      }
    });
    return best;
  };
  // Insert index from the floating card's centre against the lane's other cards (layout positions, not animated ones).
  const indexAt = (lane: string, y: number, id: string) => {
    const sec = scroller.current?.querySelector<HTMLElement>(`[data-lane="${CSS.escape(lane)}"]`);
    if (!sec) return 0;
    const top = sec.getBoundingClientRect().top;
    let n = 0;
    sec.querySelectorAll<HTMLElement>("[data-card]").forEach((el) => {
      if (el.dataset.card !== id && top + el.offsetTop + el.offsetHeight / 2 < y) n++;
    });
    return n;
  };

  const startPress = (e: React.PointerEvent<HTMLDivElement>, item: Item) => {
    if (e.button !== 0) return;
    const card = e.currentTarget;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const touch = e.pointerType !== "mouse";
    let started = false;
    let lastX = x0;
    let holdTimer: number | null = null;
    // Keep the browser from selecting text in other cards while the mouse sweeps over them.
    const noSelect = (ev: Event) => ev.preventDefault();
    document.addEventListener("selectstart", noSelect);

    const begin = (x: number, y: number) => {
      started = true;
      const r = card.getBoundingClientRect();
      if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(8);
      window.getSelection()?.removeAllRanges();
      document.body.classList.add("select-none", "dragging");
      pos.current = { x, y, tilt: 0 };
      // Write the ref right away: a quick flick can release before React renders the drag.
      const from = laneOf(item);
      const index = items.filter((i) => laneOf(i) === from).findIndex((i) => i.id === item.id);
      const d: Drag = { id: item.id, from, lane: from, index, w: r.width, h: r.height, offX: x0 - r.left, offY: y0 - r.top };
      dragRef.current = d;
      setDrag(d);
    };
    // Once dragging on touch, stop the page from scrolling under the finger.
    const blockScroll = (ev: TouchEvent) => started && ev.preventDefault();
    document.addEventListener("touchmove", blockScroll, { passive: false });

    const move = (ev: PointerEvent) => {
      if (!started) {
        const dist = Math.hypot(ev.clientX - x0, ev.clientY - y0);
        if (touch) {
          if (dist > 8) cleanup(); // a scroll, not a hold
          return;
        }
        if (dist < MOUSE_SLOP) return;
        begin(ev.clientX, ev.clientY);
      }
      const vx = ev.clientX - lastX;
      lastX = ev.clientX;
      const lane = laneAt(ev.clientX);
      // Nudge the lanes sideways near the edges.
      const sc = scroller.current;
      if (sc) {
        const r = sc.getBoundingClientRect();
        if (ev.clientX < r.left + 48) sc.scrollLeft -= 14;
        else if (ev.clientX > r.right - 48) sc.scrollLeft += 14;
      }
      const p = pos.current;
      pos.current = { x: ev.clientX, y: ev.clientY, tilt: Math.max(-8, Math.min(8, p.tilt * 0.75 + vx * 0.6)) };
      paint();
      const cur = dragRef.current;
      if (!cur) return;
      const index = indexAt(lane ?? cur.from, ev.clientY - cur.offY + cur.h / 2, cur.id);
      if (cur.lane !== lane || cur.index !== index) {
        snap();
        dragRef.current = { ...cur, lane, index };
        setDrag(dragRef.current);
      }
    };

    const up = (ev: PointerEvent) => {
      const cur = dragRef.current;
      cleanup();
      if (!started || !cur) return;
      // Trust where the pointer was released, even if no move event arrived there.
      const release = ev.type === "pointerup";
      const lane = release ? laneAt(ev.clientX) : cur.from;
      const original = items.filter((i) => laneOf(i) === cur.from).findIndex((i) => i.id === cur.id);
      const index = release ? indexAt(lane ?? cur.from, ev.clientY - cur.offY + cur.h / 2, cur.id) : original;
      const d = { ...cur, lane, index };
      if (d.lane !== cur.lane || d.index !== cur.index) {
        snap();
        flushSync(() => setDrag(d));
      }
      // Swallow the click that follows the drag so the card doesn't open.
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
      const target = d.lane ?? d.from;
      const slot = document.querySelector<HTMLElement>(`[data-lane="${CSS.escape(target)}"] [data-slot]`) ?? card;
      const r = slot.getBoundingClientRect();
      const land = () => {
        if (target !== d.from) store.setValue(d.id, status.id, target || null);
        if (target !== d.from || d.index !== original) {
          const others = items.filter((i) => laneOf(i) === target && i.id !== d.id);
          const before = others[d.index]?.id ?? null;
          const after = d.index > 0 ? (others[d.index - 1]?.id ?? null) : null;
          if (before || after) onReorder(d.id, before, after);
        }
        settleId.current = d.id;
        setDrag(null);
      };
      if (reducedMotion()) return land();
      setDrag({ ...d, landing: { x: r.left, y: r.top } });
      window.setTimeout(land, 170);
    };

    function cleanup() {
      if (holdTimer) window.clearTimeout(holdTimer);
      document.removeEventListener("selectstart", noSelect);
      document.body.classList.remove("select-none", "dragging");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.removeEventListener("touchmove", blockScroll);
    }

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    if (touch) holdTimer = window.setTimeout(() => begin(x0, y0), TOUCH_HOLD_MS);
  };

  const dragging = drag && !drag.landing ? drag : null;

  return (
    <div
      ref={scroller}
      className={`no-scrollbar flex items-stretch gap-4 overflow-x-auto overscroll-x-contain px-4 pb-8 md:px-6 ${drag ? "cursor-grabbing select-none" : "snap-x snap-mandatory md:snap-none"}`}
    >
      {lanes.map((lane) => {
        const laneItems = items.filter((i) => laneOf(i) === lane.key);
        const target = drag ? (drag.lane ?? drag.from) : null;
        const hovered = dragging && dragging.lane === lane.key;
        const dragged = drag ? laneItems.find((i) => i.id === drag.id) : undefined;
        const others = dragged ? laneItems.filter((i) => i !== dragged) : laneItems;
        const card = (item: Item) => (
          <div
            key={item.id}
            data-card={item.id}
            onPointerDown={(e) => startPress(e, item)}
            onContextMenu={(e) => drag && e.preventDefault()}
            className="touch-manipulation [-webkit-touch-callout:none]"
          >
            <TaskCard store={store} item={item} group={groupOf(item.groupId)} onOpen={() => openItem(item.id)} context="kanban" />
          </div>
        );
        const nodes = others.map(card);
        if (drag && target === lane.key) {
          // The slot. In the card's own lane it is the card's own element, moved (never unmounted, so touch keeps tracking).
          nodes.splice(
            Math.min(drag.index, others.length),
            0,
            <div key={dragged ? dragged.id : "__slot"} data-slot="" {...(dragged ? { "data-card": dragged.id } : {})} style={{ height: drag.h }}>
              <Slot />
            </div>,
          );
        } else if (dragged) {
          // Dragged to another lane: keep the element mounted but folded away.
          nodes.splice(laneItems.indexOf(dragged), 0, <div key={dragged.id} data-card={dragged.id} aria-hidden style={{ height: 0, marginBottom: -12 }} />);
        }
        return (
          <section
            key={lane.key || "none"}
            data-lane={lane.key}
            aria-label={lane.label}
            style={{ ["--c" as string]: lane.color }}
            className={`relative flex w-[86vw] max-w-[340px] shrink-0 snap-center flex-col gap-3 rounded-3xl p-1.5 transition-colors duration-200 md:w-[320px] ${
              hovered ? "bg-[color-mix(in_oklab,var(--c)_9%,transparent)]" : "bg-transparent"
            }`}
          >
            <header className="tint-soft flex h-12 items-center gap-2.5 rounded-2xl px-4">
              <span className="tint-text">
                <LabelIcon type="status" labelKey={lane.key} done={lane.done} size={18} />
              </span>
              <h3 className="text-[15px] font-semibold text-ink">{lane.label}</h3>
              <span className="tint grid h-6 min-w-6 place-items-center rounded-md px-1.5 text-xs font-semibold tabular-nums">{laneItems.length}</span>
              <button
                aria-label={`Add task to ${lane.label}`}
                onClick={() => add(lane.key)}
                className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-ink-2 hover:bg-surface/70 hover:text-ink"
              >
                <Plus size={18} />
              </button>
            </header>

            {nodes}

            {laneItems.length === 0 && target !== lane.key && (
              <button
                onClick={() => add(lane.key)}
                className="flex h-20 items-center justify-center gap-1.5 rounded-2xl bg-surface-2/60 text-sm text-ink-3 transition hover:bg-surface-2 hover:text-ink-2"
              >
                <Plus size={15} /> Add task
              </button>
            )}
          </section>
        );
      })}

      {drag &&
        createPortal(
          <div
            ref={ghost}
            aria-hidden
            style={{
              width: drag.w,
              ...(drag.landing
                ? { transform: `translate(${drag.landing.x}px, ${drag.landing.y}px) rotate(0deg) scale(1)`, transition: "transform 170ms cubic-bezier(.2,.8,.3,1)" }
                : null),
            }}
            className="pointer-events-none fixed left-0 top-0 z-[80]"
          >
            <div className={`rounded-2xl transition-shadow duration-200 ${drag.landing ? "shadow-card" : "shadow-[0_24px_48px_-12px_rgb(0_0_0/0.35),0_8px_16px_-8px_rgb(0_0_0/0.2)]"}`}>
              {(() => {
                const item = items.find((i) => i.id === drag.id);
                return item ? <TaskCard store={store} item={item} group={groupOf(item.groupId)} onOpen={() => {}} context="kanban" /> : null;
              })()}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Where the card will land: a soft tinted well in the lane colour. */
function Slot() {
  return <div className="h-full w-full animate-pulse rounded-2xl bg-[color-mix(in_oklab,var(--c)_14%,transparent)] ring-1 ring-inset ring-[color-mix(in_oklab,var(--c)_35%,transparent)] [animation-duration:1.6s]" />;
}
