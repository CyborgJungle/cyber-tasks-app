/**
 * Drag-to-reorder for table rows. Everything during the drag is direct DOM work (transforms on
 * the rows, a floating copy of the grabbed row), so nothing re-renders until the drop.
 *
 * Markup it expects:
 *  - lists:  [data-drag-list="g:<groupId>"] (tasks of a group) or "p:<parentId>" (subtasks)
 *  - items:  direct children of a list with [data-drag-item="<itemId>"]
 * The caller passes the grabbed item. With `hold`, the press has to stay still that long before
 * the row lifts (moving earlier aborts, so a sweep or a scroll can take over).
 * Items may be spaced apart (the phone card list); the spacing is measured and kept.
 */

export type RowMove = { id: string; kind: "task" | "sub"; groupId?: string; parentId?: string; beforeId: string | null };

type Snap = { el: HTMLElement; id: string; top: number; bottom: number; full: number };
type ListSnap = { el: HTMLElement; key: string; top: number; bottom: number; items: Snap[] };

const EASE = "cubic-bezier(.2,.8,.2,1)";
const SHIFT_MS = 170;
const LAND_MS = 150;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type HoldOptions = {
  /** Milliseconds the press must stay still before the row lifts (0: lift on the first move). */
  hold?: number;
  /** The row lifted. */
  onArm?: () => void;
  /** Held long enough, then released without moving. */
  onHoldTap?: () => void;
};
export { HOLD_MS } from "@/lib/sortDrag";
const SLOP = 6;

export function startRowDrag(e: PointerEvent, root: HTMLElement, itemEl: HTMLElement, onDrop: (m: RowMove) => void, opts: HoldOptions = {}) {
  const sourceList = itemEl.parentElement?.closest<HTMLElement>("[data-drag-list]");
  if (!sourceList) return;
  const hold = opts.hold ?? 0;
  if (!hold) e.preventDefault();

  const id = itemEl.dataset.dragItem!;
  const kind: RowMove["kind"] = sourceList.dataset.dragList!.startsWith("p:") ? "sub" : "task";
  const listEls = kind === "task" ? [...root.querySelectorAll<HTMLElement>('[data-drag-list^="g:"]')] : [sourceList];

  const lists: ListSnap[] = listEls.map((el) => {
    const r = el.getBoundingClientRect();
    const children = [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && Boolean(c.dataset.dragItem));
    return {
      el,
      key: el.dataset.dragList!,
      top: r.top,
      bottom: r.bottom,
      items: children.map((c, full) => {
        const cr = c.getBoundingClientRect();
        return { el: c, id: c.dataset.dragItem!, top: cr.top, bottom: cr.bottom, full };
      }),
    };
  });
  const source = lists.find((l) => l.el === sourceList)!;
  const self = source.items.find((s) => s.id === id)!;
  const h = self.bottom - self.top; // includes an expanded task's subtasks
  const spaced = lists.find((l) => l.items.length > 1);
  const gap = spaced ? Math.max(0, spaced.items[1].top - spaced.items[0].bottom) : 0;
  const step = h + gap; // how far neighbours move to open or close the gap
  const rowEl = itemEl.querySelector<HTMLElement>("[data-row-id]") ?? itemEl;
  const rowRect = rowEl.getBoundingClientRect();
  const y0 = e.clientY;
  const x0 = e.clientX;
  const motion = !reducedMotion();

  let ghost: HTMLDivElement | null = null;
  let started = false;
  let moved = false;
  let holdTimer = 0;
  let target = source;
  let index = source.items.indexOf(self);
  let dy = 0;
  let raf = 0;
  const main = document.querySelector("main");
  // Rows were measured before any auto-scroll: track how far the page has moved since.
  const scrollPos = () => (main && main.scrollHeight > main.clientHeight ? main.scrollTop : window.scrollY);
  const scroll0 = scrollPos();
  const scrolled = () => scrollPos() - scroll0;
  const noSelect = (ev: Event) => ev.preventDefault();
  document.addEventListener("selectstart", noSelect);
  // Once lifted, a finger drags the row instead of scrolling the page.
  const blockScroll = (ev: TouchEvent) => started && ev.cancelable && ev.preventDefault();
  document.addEventListener("touchmove", blockScroll, { passive: false });

  const begin = () => {
    started = true;
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("select-none", "dragging");
    opts.onArm?.();
    // A copy of the row that follows the pointer, clipped to the visible part of the table.
    const scroller = root.closest<HTMLElement>(".overflow-x-auto") ?? root;
    const sr = scroller.getBoundingClientRect();
    const left = Math.max(rowRect.left, sr.left);
    const right = Math.min(rowRect.right, sr.right);
    ghost = document.createElement("div");
    Object.assign(ghost.style, {
      position: "fixed",
      left: `${left}px`,
      top: `${rowRect.top}px`,
      width: `${right - left}px`,
      height: `${rowRect.height}px`,
      overflow: "hidden",
      zIndex: "90",
      pointerEvents: "none",
      borderRadius: itemEl.querySelector("[data-row-id]") ? "10px" : getComputedStyle(itemEl.querySelector(".rounded-2xl") ?? itemEl).borderRadius,
      background: "var(--color-surface)",
      boxShadow: "0 18px 40px -12px rgb(0 0 0 / .28), 0 4px 12px -4px rgb(0 0 0 / .14), 0 0 0 1px color-mix(in oklab, var(--color-accent) 35%, transparent)",
      transition: motion ? `transform 120ms ${EASE}` : "none",
      transform: "scale(1)",
      willChange: "transform",
    });
    const copy = rowEl.cloneNode(true) as HTMLElement;
    copy.removeAttribute("data-row-id");
    Object.assign(copy.style, { width: `${rowRect.width}px`, marginLeft: `${rowRect.left - left}px`, borderBottom: "0" });
    ghost.appendChild(copy);
    document.body.appendChild(ghost);
    requestAnimationFrame(() => {
      if (ghost) {
        ghost.style.transform = "scale(1.015)";
        ghost.style.transition = "none";
      }
    });
    itemEl.style.opacity = "0";
    for (const l of lists) {
      l.el.style.transition = motion ? `padding-bottom ${SHIFT_MS}ms ${EASE}, margin-bottom ${SHIFT_MS}ms ${EASE}` : "none";
      for (const s of l.items) if (s !== self) s.el.style.transition = motion ? `transform ${SHIFT_MS}ms ${EASE}` : "none";
    }
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6);
  };

  /** Where the grabbed row would land for the current pointer position. */
  const locate = () => {
    // Pointer position in the coordinates the rows were measured in.
    const cy = rowRect.top + dy + rowRect.height / 2 + scrolled();
    let best = source;
    if (kind === "task") {
      let bestDist = Infinity;
      for (const l of lists) {
        const top = l.top;
        const bottom = Math.max(l.bottom, l.top + 24);
        const dist = cy < top ? top - cy : cy > bottom ? cy - bottom : 0;
        if (dist < bestDist) {
          bestDist = dist;
          best = l;
        }
      }
    }
    const others = best.items.filter((s) => s !== self);
    let t = 0;
    for (const s of others) {
      // In the source list, rows below the grabbed one sit higher once its gap closes.
      const shift = best === source && s.full > self.full ? step : 0;
      if ((s.top + s.bottom) / 2 - shift < cy) t++;
    }
    return { list: best, t };
  };

  const layout = () => {
    raf = 0;
    if (ghost) ghost.style.translate = `0 ${dy}px`;
    const { list, t } = locate();
    target = list;
    index = t;
    for (const l of lists) {
      const others = l.items.filter((s) => s !== self);
      others.forEach((s, k) => {
        let off = 0;
        if (l === source) off -= s.full > self.full ? step : 0;
        if (l === target) off += k >= t ? step : 0;
        s.el.style.transform = off ? `translateY(${off}px)` : "";
      });
      l.el.style.paddingBottom = l === target && target !== source ? `${step}px` : "";
      l.el.style.marginBottom = l === source && target !== source ? `-${step}px` : "";
    }
  };

  const move = (ev: PointerEvent) => {
    const far = Math.hypot(ev.clientX - x0, ev.clientY - y0) >= (hold ? SLOP : 4);
    if (!started) {
      if (!far) return;
      if (hold) return cancel(); // moved before the hold: a sweep or a scroll, not a drag
      begin();
    }
    if (far) moved = true;
    dy = ev.clientY - y0;
    if (!raf) raf = requestAnimationFrame(layout);
    const scroller = main && main.scrollHeight > main.clientHeight ? main : null;
    const edge = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const step = ev.clientY < edge.top + 48 ? -12 : ev.clientY > edge.bottom - 48 ? 12 : 0;
    if (step) {
      (scroller ?? window).scrollBy(0, step);
      if (!raf) raf = requestAnimationFrame(layout);
    }
  };

  const cleanup = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    document.removeEventListener("selectstart", noSelect);
    document.removeEventListener("touchmove", blockScroll);
    window.clearTimeout(holdTimer);
    document.body.classList.remove("select-none", "dragging");
    if (raf) cancelAnimationFrame(raf);
  };

  /** Drop every inline style without animating back (the DOM already shows the new order). */
  const reset = () => {
    const els = [itemEl, ...lists.flatMap((l) => [l.el, ...l.items.map((s) => s.el)])];
    for (const el of els) el.style.transition = "none";
    for (const el of els) {
      el.style.transform = "";
      el.style.opacity = "";
      el.style.paddingBottom = "";
      el.style.marginBottom = "";
    }
    ghost?.remove();
    ghost = null;
    requestAnimationFrame(() => els.forEach((el) => (el.style.transition = "")));
  };

  const cancel = () => {
    cleanup();
    if (!started) return;
    reset();
  };

  const up = (ev: PointerEvent) => {
    cleanup();
    if (!started) return;
    dy = ev.clientY - y0;
    layout();
    // Swallow the click the release would send to whatever is under the pointer.
    const swallow = (c: MouseEvent) => {
      c.stopPropagation();
      c.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 60);
    if (!moved) {
      // Held and let go in place: put the row down, and let the caller treat it as a long-press.
      reset();
      opts.onHoldTap?.();
      return;
    }

    const others = target.items.filter((s) => s !== self);
    const unchanged = target === source && others.filter((s) => s.full < self.full).length === index;
    const beforeId = others[index]?.id ?? null;

    // Fly the copy into the gap, then commit the new order in one render.
    let slotTop: number;
    if (index > 0) {
      const prev = others[index - 1];
      slotTop = prev.bottom + gap - (target === source && prev.full > self.full ? step : 0);
    } else slotTop = target === source ? source.items[0].top : target.top;
    slotTop -= scrolled();
    const land = () => {
      if (!unchanged) {
        const key = target.key;
        onDrop({ id, kind, beforeId, ...(key.startsWith("g:") ? { groupId: key.slice(2) } : { parentId: key.slice(2) }) });
      }
      reset();
    };
    if (ghost && motion) {
      ghost.style.transition = `translate ${LAND_MS}ms ${EASE}, transform ${LAND_MS}ms ${EASE}, box-shadow ${LAND_MS}ms ${EASE}`;
      ghost.style.translate = `0 ${slotTop - rowRect.top}px`;
      ghost.style.transform = "scale(1)";
      ghost.style.boxShadow = "0 1px 2px rgb(0 0 0 / .06)";
      window.setTimeout(land, LAND_MS);
    } else land();
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  if (hold) holdTimer = window.setTimeout(begin, hold);
}
