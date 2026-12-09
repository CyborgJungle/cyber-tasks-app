"use client";

import { Children, Fragment, isValidElement, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, X } from "lucide-react";

const MOBILE_QUERY = "(max-width: 767px)";

export function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(MOBILE_QUERY);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

// Esc closes only the topmost layer (a dropdown inside a panel closes before the panel).
const escStack: { current: () => void }[] = [];
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !escStack.length) return;
    escStack[escStack.length - 1].current();
  });
}
function useEscape(onClose: () => void) {
  const ref = useRef(onClose);
  useLayoutEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    const entry = { current: () => ref.current() };
    escStack.push(entry);
    return () => {
      const i = escStack.indexOf(entry);
      if (i >= 0) escStack.splice(i, 1);
    };
  }, []);
}

function useBodyLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
}

/**
 * Anchored popover on desktop, bottom sheet on mobile.
 */
export function Popover({
  anchor,
  onClose,
  title,
  width = 240,
  children,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  title?: string;
  width?: number;
  children: React.ReactNode;
}) {
  const mobile = useIsMobile();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEscape(onClose);
  useBodyLock(mobile);

  useLayoutEffect(() => {
    if (mobile || !anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const h = ref.current?.offsetHeight ?? 200;
      let top = r.bottom + 6;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
      const left = Math.min(Math.max(8, r.left + r.width / 2 - width / 2), window.innerWidth - width - 8);
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, mobile, width]);

  if (typeof document === "undefined") return null;

  if (mobile) {
    return createPortal(
      <div className="fixed inset-0 z-[60]">
        <button aria-label="Close" className="animate-fade-in absolute inset-0 bg-black/40" onClick={onClose} />
        <div className="animate-sheet-up absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface pb-safe shadow-pop">
          <div className="sticky top-0 z-10 flex items-center justify-between bg-surface px-4 pb-2 pt-3">
            <div className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-line-2" />
            <span className="pt-2 text-[15px] font-semibold text-ink">{title}</span>
            <button aria-label="Close" onClick={onClose} className="mt-1 grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-ink-2">
              <X size={18} />
            </button>
          </div>
          <div className="px-3 pb-4">{children}</div>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[60]" onMouseDown={onClose}>
      <div
        ref={ref}
        onMouseDown={(e) => e.stopPropagation()}
        style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width }}
        className="animate-pop-in fixed max-h-[60vh] overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
      >
        {title && <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-ink-3">{title}</p>}
        {children}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Modal panel: full-height bottom sheet on mobile; right-side panel or centered dialog on desktop.
 */
export function Sheet({
  onClose,
  side = false,
  label,
  children,
}: {
  onClose: () => void;
  side?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  const mobile = useIsMobile();
  useEscape(onClose);
  useBodyLock(true);
  if (typeof document === "undefined") return null;

  // Side panels are full-height slide-overs with square edges: from the right on desktop, full screen on phones.
  const panel = mobile
    ? side
      ? "animate-slide-in-right absolute inset-0 pt-safe"
      : "animate-sheet-up absolute inset-x-0 bottom-0 top-[max(env(safe-area-inset-top),2.5rem)] rounded-t-3xl border-t border-line"
    : side
      ? "animate-slide-in-right absolute inset-y-0 right-0 w-full max-w-xl border-l border-line"
      : "animate-pop-in absolute left-1/2 top-[10vh] max-h-[80vh] w-full max-w-md -translate-x-1/2 rounded-2xl border border-line";

  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal aria-label={label}>
      <button aria-label="Close" className="animate-fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div className={`${panel} flex flex-col overflow-hidden bg-surface shadow-pop`}>{children}</div>
    </div>,
    document.body,
  );
}

export function MenuButton({
  onClick,
  children,
  danger = false,
  active = false,
}: {
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
  active?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 text-left text-sm md:min-h-9 ${
        danger ? "text-danger hover:bg-danger/10" : active ? "bg-accent/10 text-accent" : "text-ink hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

/** Text that turns into an input when clicked; commits on blur / Enter. */
export function InlineEdit({
  value,
  onSave,
  className = "",
  inputClassName = "",
  placeholder,
  ariaLabel,
}: {
  value: string;
  onSave: (v: string) => void;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  ariaLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  if (!editing) {
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setEditing(true)}
        className={`min-w-0 truncate rounded-md text-left hover:bg-surface-2 ${value ? "" : "text-ink-3"} ${className}`}
      >
        {value || placeholder}
      </button>
    );
  }
  const commit = () => {
    setEditing(false);
    if (draft.trim() !== value) onSave(draft.trim());
  };
  return (
    <input
      autoFocus
      aria-label={ariaLabel}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
      className={`min-w-0 rounded-md border border-accent/60 bg-surface px-1.5 outline-none ring-4 ring-accent/10 ${className} ${inputClassName}`}
    />
  );
}

/* ------------------------------------------------------------------ Select */

type Opt = { value: string; label: React.ReactNode; group?: string };

const textOf = (n: React.ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : "";

/** Reads native-style <option> / <optgroup> children into a flat option list. */
function collectOptions(children: React.ReactNode, group?: string, out: Opt[] = []): Opt[] {
  Children.forEach(children, (ch) => {
    if (!isValidElement(ch)) return;
    const p = ch.props as { value?: unknown; label?: string; children?: React.ReactNode };
    if (ch.type === "option") out.push({ value: String(p.value ?? textOf(p.children)), label: p.children, group });
    else if (ch.type === "optgroup") collectOptions(p.children, p.label, out);
    else if (ch.type === Fragment) collectOptions(p.children, group, out);
  });
  return out;
}

/**
 * Branded drop-in for a native <select>: same <option>/<optgroup> children and
 * `onChange={(e) => e.target.value}` shape, rendered as an app-styled listbox.
 */
export function Select({
  value,
  onChange,
  children,
  className = "",
  placeholder,
  disabled,
  "aria-label": ariaLabel,
}: {
  value: string | number | null | undefined;
  onChange: (e: { target: { value: string } }) => void;
  children: React.ReactNode;
  className?: string;
  placeholder?: React.ReactNode;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const opts = collectOptions(children);
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const v = String(value ?? "");
  const cur = opts.find((o) => o.value === v) ?? (placeholder ? null : opts[0]);

  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`inline-flex items-center gap-2 text-left disabled:opacity-50 ${open ? "border-accent/60 ring-4 ring-accent/10" : ""} ${className}`}
      >
        <span className="min-w-0 flex-1 truncate">{cur ? cur.label : placeholder}</span>
        <ChevronDown size={15} className={`shrink-0 opacity-60 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title={ariaLabel} width={Math.max(220, ref.current?.offsetWidth ?? 0)}>
          <Listbox
            opts={opts}
            value={cur?.value}
            onPick={(nv) => {
              setOpen(false);
              ref.current?.focus();
              if (nv !== v) onChange({ target: { value: nv } });
            }}
          />
        </Popover>
      )}
    </>
  );
}

function Listbox({ opts, value, onPick }: { opts: Opt[]; value: string | undefined; onPick: (v: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? ref.current?.querySelector<HTMLElement>('[role="option"]');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  }, []);
  const move = (d: number) => {
    const all = [...(ref.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[Math.min(all.length - 1, Math.max(0, i + d))]?.focus();
  };
  let last: string | undefined = "\0";
  return (
    <div
      ref={ref}
      role="listbox"
      onKeyDown={(e) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        move(e.key === "ArrowDown" ? 1 : -1);
      }}
    >
      {opts.map((o) => {
        const header = o.group !== last && o.group ? o.group : null;
        last = o.group;
        const on = o.value === value;
        return (
          <Fragment key={`${o.group ?? ""}:${o.value}`}>
            {header && <p className="px-2.5 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3 first:pt-1">{header}</p>}
            <button
              type="button"
              role="option"
              aria-selected={on}
              onClick={() => onPick(o.value)}
              className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 text-left text-sm outline-none transition md:min-h-9 ${
                on ? "bg-accent/10 font-medium text-accent" : "text-ink hover:bg-surface-2 focus:bg-surface-2"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {on && <Check size={15} className="shrink-0" />}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
