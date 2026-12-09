"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { addDays, fromISO, startOfWeek, toISO, type Range } from "@/lib/dates";

export { toISO, fromISO };

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function useMonth(initial: string | null) {
  const today = useMemo(() => new Date(), []);
  const [month, setMonth] = useState(() => {
    const base = initial ? fromISO(initial) : today;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  return { today, month, setMonth };
}

/** Month grid shared by the single-date and range calendars. */
function MonthGrid({
  month,
  setMonth,
  dayClass,
  onDay,
  onHover,
}: {
  month: Date;
  setMonth: (fn: (m: Date) => Date) => void;
  dayClass: (iso: string, inMonth: boolean) => string;
  onDay: (iso: string) => void;
  onHover?: (iso: string | null) => void;
}) {
  const days = useMemo(() => {
    const start = addDays(month, -((month.getDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const title = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <>
      <div className="mb-2 flex items-center justify-between pl-2">
        <span className="text-[15px] font-semibold capitalize tracking-[-0.01em]">{title}</span>
        <div className="flex items-center gap-0.5">
          <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="grid h-9 w-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink">
            <ChevronLeft size={18} />
          </button>
          <button type="button" aria-label="Next month" onClick={() => shift(1)} className="grid h-9 w-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 hover:text-ink">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11.5px] font-medium text-ink-3">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1.5">
            {d}
          </span>
        ))}
      </div>
      <div role="grid" aria-label={title} className="grid grid-cols-7 gap-y-0.5" onMouseLeave={() => onHover?.(null)}>
        {days.map((d) => {
          const iso = toISO(d);
          return (
            <button
              key={iso}
              type="button"
              aria-label={d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              onClick={() => onDay(iso)}
              onMouseEnter={() => onHover?.(iso)}
              className={`relative grid h-10 place-items-center text-[13.5px] tabular-nums transition md:h-9 ${dayClass(iso, d.getMonth() === month.getMonth())}`}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </>
  );
}

const quickBtn = "h-8 rounded-lg bg-surface-2 px-2.5 text-[12.5px] font-medium text-ink-2 hover:bg-surface-3 hover:text-ink";
const clearBtn = "ml-auto flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] font-medium text-ink-3 hover:bg-surface-2 hover:text-danger";

/** Month calendar in the app's style: Monday-first, quick picks, clear. */
export function Calendar({ value, onPick, onClear }: { value: string | null; onPick: (iso: string) => void; onClear?: () => void }) {
  const { today, month, setMonth } = useMonth(value);
  const todayIso = toISO(today);
  const quick = [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "Next week", date: addDays(today, 7) },
  ];

  return (
    <div className="select-none p-1.5">
      <MonthGrid
        month={month}
        setMonth={setMonth}
        onDay={onPick}
        dayClass={(iso, inMonth) =>
          `rounded-xl ${
            iso === value
              ? "bg-accent font-semibold text-on-accent"
              : iso === todayIso
                ? "font-semibold text-accent ring-1 ring-inset ring-accent/40 hover:bg-accent/10"
                : inMonth
                  ? "text-ink hover:bg-surface-2"
                  : "text-ink-3/60 hover:bg-surface-2"
          }`
        }
      />
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
        {quick.map((q) => (
          <button key={q.label} type="button" onClick={() => onPick(toISO(q.date))} className={quickBtn}>
            {q.label}
          </button>
        ))}
        {value && onClear && (
          <button type="button" onClick={onClear} className={clearBtn}>
            <X size={14} /> Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** Pick a start and an end day: first click sets the start, second click the end. */
export function RangeCalendar({ value, onPick, onClear }: { value: Range | null; onPick: (r: Range) => void; onClear?: () => void }) {
  const { today, month, setMonth } = useMonth(value?.start ?? null);
  const todayIso = toISO(today);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  // While choosing the end day, preview the range under the cursor.
  const lo = anchor ? (hover && hover < anchor ? hover : anchor) : value?.start;
  const hi = anchor ? (hover && hover > anchor ? hover : anchor) : value?.end;

  const pickDay = (iso: string) => {
    if (!anchor) return setAnchor(iso);
    const r = iso < anchor ? { start: iso, end: anchor } : { start: anchor, end: iso };
    setAnchor(null);
    onPick(r);
  };

  const mon = startOfWeek(today);
  const quick = [
    { label: "This week", r: { start: toISO(mon), end: toISO(addDays(mon, 4)) } },
    { label: "Next week", r: { start: toISO(addDays(mon, 7)), end: toISO(addDays(mon, 11)) } },
    { label: "Next 2 weeks", r: { start: todayIso, end: toISO(addDays(today, 13)) } },
  ];

  return (
    <div className="select-none p-1.5">
      <MonthGrid
        month={month}
        setMonth={setMonth}
        onDay={pickDay}
        onHover={setHover}
        dayClass={(iso, inMonth) => {
          const edge = iso === lo || iso === hi;
          const inside = lo && hi && iso > lo && iso < hi;
          if (edge)
            return `bg-accent font-semibold text-on-accent ${iso === lo ? "rounded-l-xl" : ""} ${iso === hi ? "rounded-r-xl" : ""}`;
          if (inside) return "bg-accent/12 text-ink";
          return `rounded-xl ${
            iso === todayIso ? "font-semibold text-accent ring-1 ring-inset ring-accent/40" : inMonth ? "text-ink hover:bg-surface-2" : "text-ink-3/60 hover:bg-surface-2"
          }`;
        }}
      />
      <p className="mt-2 px-1 text-xs text-ink-3">{anchor ? "Now pick the end day" : "Click a start day, then an end day"}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
        {quick.map((q) => (
          <button key={q.label} type="button" onClick={() => onPick(q.r)} className={quickBtn}>
            {q.label}
          </button>
        ))}
        {value && onClear && (
          <button type="button" onClick={onClear} className={clearBtn}>
            <X size={14} /> Clear
          </button>
        )}
      </div>
    </div>
  );
}
