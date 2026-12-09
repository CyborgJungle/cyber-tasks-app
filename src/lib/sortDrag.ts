/**
 * Drag-to-reorder for one simple list (sidebar boards, table column headers), horizontal or vertical.
 * Like the row drag: direct DOM work during the drag (a floating copy, neighbours slide aside),
 * one callback at the drop. Items are the siblings of the grabbed element that carry [data-sort-id].
 *
 * Press and hold lifts the item. Moving before the hold cancels (a scroll or a sweep), unless
 * `moveStarts` lets a mouse drag start right away.
 */

type Opts = {
  item: HTMLElement;
  axis: "x" | "y";
  onDrop: (id: string, beforeId: string | null) => void;
  hold?: number;
  /** Scroll container to nudge near its edges along the axis. */
  scroller?: HTMLElement | null;
  onArm?: () => void;
  /** Let a mouse start the drag by moving, without holding first (default: hold only). */
  moveStarts?: boolean;
};

/** How long a press must stay still before an item lifts (used across the app). */
export const HOLD_MS = 280;

const EASE = "cubic-bezier(.2,.8,.2,1)";
const SHIFT_MS = 170;
const LAND_MS = 150;

export function startSortDrag(e: PointerEvent, o: Opts) {
  const { item, axis } = o;
  const parent = item.parentElement;
  if (!parent || e.button !== 0) return;
  const els = [...parent.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c.dataset.sortId !== undefined);
  const selfIdx = els.indexOf(item);
  if (selfIdx < 0) return;
  const X = axis === "x";
  const rects = els.map((el) => el.getBoundingClientRect());
  const start = (r: DOMRect) => (X ? r.left : r.top);
  const end = (r: DOMRect) => (X ? r.right : r.bottom);
  const self = rects[selfIdx];
  const size = end(self) - start(self);
  const gap = els.length > 1 ? Math.max(0, start(rects[1]) - end(rects[0])) : 0;
  const step = size + gap;
  const p0 = X ? e.clientX : e.clientY;
  const x0 = e.clientX;
  const y0 = e.clientY;
  const moveStarts = Boolean(o.moveStarts) && e.pointerType === "mouse";
  const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sc = o.scroller ?? null;
  const scrollPos = () => (sc ? (X ? sc.scrollLeft : sc.scrollTop) : 0);
  const scroll0 = scrollPos();

  let started = false;
  let moved = false;
  let delta = 0;
  let index = selfIdx;
  let ghost: HTMLElement | null = null;
  let raf = 0;
  let timer = 0;

  const noSelect = (ev: Event) => ev.preventDefault();
  const blockScroll = (ev: TouchEvent) => started && ev.cancelable && ev.preventDefault();
  document.addEventListener("selectstart", noSelect);
  document.addEventListener("touchmove", blockScroll, { passive: false });

  const begin = () => {
    if (started) return;
    started = true;
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("select-none", "dragging");
    o.onArm?.();
    ghost = item.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("data-sort-id");
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${self.left}px`,
      top: `${self.top}px`,
      width: `${self.width}px`,
      height: `${self.height}px`,
      margin: "0",
      zIndex: "95",
      pointerEvents: "none",
      borderRadius: "10px",
      background: "var(--color-surface)",
      boxShadow: "0 18px 40px -12px rgb(0 0 0 / .28), 0 4px 12px -4px rgb(0 0 0 / .14), 0 0 0 1px color-mix(in oklab, var(--color-accent) 35%, transparent)",
      transition: motion ? `transform 120ms ${EASE}` : "none",
      transform: "scale(1)",
    });
    document.body.appendChild(ghost);
    requestAnimationFrame(() => ghost && (ghost.style.transform = "scale(1.03)"));
    item.style.opacity = "0";
    els.forEach((el, k) => k !== selfIdx && (el.style.transition = motion ? `transform ${SHIFT_MS}ms ${EASE}` : "none"));
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6);
  };

  const layout = () => {
    raf = 0;
    if (ghost) ghost.style.translate = X ? `${delta}px 0` : `0 ${delta}px`;
    const centre = (start(self) + end(self)) / 2 + delta + scrollPos() - scroll0;
    let t = 0;
    els.forEach((_, k) => {
      if (k === selfIdx) return;
      const r = rects[k];
      const shift = k > selfIdx ? step : 0;
      if ((start(r) + end(r)) / 2 - shift < centre) t++;
    });
    index = t;
    let n = 0;
    els.forEach((el, k) => {
      if (k === selfIdx) return;
      let off = k > selfIdx ? -step : 0;
      if (n >= t) off += step;
      n++;
      el.style.transform = off ? (X ? `translateX(${off}px)` : `translateY(${off}px)`) : "";
    });
  };

  const move = (ev: PointerEvent) => {
    const far = Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 6;
    if (!started) {
      if (!far) return;
      if (!moveStarts) return cancel(); // moved before the hold: not a drag
      begin();
    }
    if (far) moved = true;
    delta = (X ? ev.clientX : ev.clientY) - p0;
    if (sc) {
      const r = sc.getBoundingClientRect();
      const pos = X ? ev.clientX : ev.clientY;
      const lo = X ? r.left : r.top;
      const hi = X ? r.right : r.bottom;
      const s = pos < lo + 40 ? -12 : pos > hi - 40 ? 12 : 0;
      if (s) sc.scrollBy(X ? s : 0, X ? 0 : s);
    }
    if (!raf) raf = requestAnimationFrame(layout);
  };

  const cleanup = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    document.removeEventListener("selectstart", noSelect);
    document.removeEventListener("touchmove", blockScroll);
    document.body.classList.remove("select-none", "dragging");
    window.clearTimeout(timer);
    if (raf) cancelAnimationFrame(raf);
  };

  const reset = () => {
    for (const el of els) el.style.transition = "none";
    for (const el of els) {
      el.style.transform = "";
      el.style.opacity = "";
    }
    ghost?.remove();
    ghost = null;
    requestAnimationFrame(() => els.forEach((el) => (el.style.transition = "")));
  };

  function cancel() {
    cleanup();
    if (started) reset();
  }

  function up(ev: PointerEvent) {
    cleanup();
    if (!started) return;
    const swallow = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
    if (!moved) return reset();
    delta = (X ? ev.clientX : ev.clientY) - p0;
    layout();
    const others = els.filter((_, k) => k !== selfIdx);
    const beforeId = others[index]?.dataset.sortId ?? null;
    const unchanged = index === selfIdx;
    // Where the copy lands, in viewport coordinates.
    let land: number;
    if (index === 0) land = start(rects[0]);
    else {
      const k = els.indexOf(others[index - 1]);
      land = end(rects[k]) - (k > selfIdx ? step : 0) + gap;
    }
    land -= scrollPos() - scroll0;
    const finish = () => {
      if (!unchanged) o.onDrop(item.dataset.sortId!, beforeId);
      reset();
    };
    if (ghost && motion) {
      ghost.style.transition = `translate ${LAND_MS}ms ${EASE}, transform ${LAND_MS}ms ${EASE}`;
      ghost.style.translate = X ? `${land - self.left}px 0` : `0 ${land - self.top}px`;
      ghost.style.transform = "scale(1)";
      window.setTimeout(finish, LAND_MS);
    } else finish();
  }

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  if (o.hold) timer = window.setTimeout(begin, o.hold);
}
