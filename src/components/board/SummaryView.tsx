"use client";

import { AlertTriangle, CheckCircle2, ListTodo, OctagonX } from "lucide-react";
import type { Item } from "@/lib/types";
import { Avatar } from "../Avatar";
import { formatDate, todayISO } from "./cells";
import { battery, firstOf, isDone } from "./helpers";
import type { BoardStore } from "./useBoard";

export function SummaryView({ store, items, openItem }: { store: BoardStore; items: Item[]; openItem: (id: string) => void }) {
  const { columns, groups, members } = store.data;
  const status = firstOf(columns, "status");
  const date = firstOf(columns, "date");
  const person = firstOf(columns, "person");
  const today = todayISO();

  const done = items.filter((i) => isDone(i, columns)).length;
  const stuck = status ? items.filter((i) => i.values[status.id] === "stuck").length : 0;
  const dueOf = (i: Item) => (date ? (i.values[date.id] as string | null) : null);
  const overdue = items.filter((i) => {
    const d = dueOf(i);
    return d && d < today && !isDone(i, columns);
  });
  const in7 = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const upcoming = items
    .filter((i) => {
      const d = dueOf(i);
      return d && d >= today && d <= in7 && !isDone(i, columns);
    })
    .sort((a, b) => String(dueOf(a)).localeCompare(String(dueOf(b))));

  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const workload = person
    ? members
        .map((m) => ({ m, open: items.filter((i) => i.values[person.id] === m.id && !isDone(i, columns)).length }))
        .sort((a, b) => b.open - a.open)
    : [];
  const maxLoad = Math.max(1, ...workload.map((w) => w.open));

  return (
    <div className="space-y-4 px-3 pb-6 md:px-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<ListTodo size={17} />} label="Tasks" value={items.length} tone="#9b82f7" />
        <Stat icon={<CheckCircle2 size={17} />} label="Done" value={`${pct}%`} sub={`${done} of ${items.length}`} tone="#22a06b" />
        <Stat icon={<AlertTriangle size={17} />} label="Overdue" value={overdue.length} tone="#ef4444" />
        <Stat icon={<OctagonX size={17} />} label="Stuck" value={stuck} tone="#f59e0b" />
      </div>

      {status && (
        <Card title="Status by group">
          <div className="space-y-3">
            {groups.map((g) => {
              const gi = items.filter((i) => i.groupId === g.id);
              const { total, segs } = battery(gi, status);
              return (
                <div key={g.id}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 truncate">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: g.color }} />
                      {g.title}
                    </span>
                    <span className="text-xs text-ink-3">{total}</span>
                  </div>
                  <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2">
                    {segs.map((s) => (
                      <div key={s.key} title={`${s.label}: ${s.count}`} style={{ width: `${(s.count / Math.max(1, total)) * 100}%`, background: s.color }} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <Legend items={battery(items, status).segs} />
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {person && (
          <Card title="Open tasks per person">
            {workload.length === 0 && <p className="text-sm text-ink-3">No members yet.</p>}
            <div className="space-y-2.5">
              {workload.map(({ m, open }) => (
                <div key={m.id} className="flex items-center gap-3">
                  <Avatar name={m.name} email={m.email} image={m.image} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{m.name ?? m.email}</p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${(open / maxLoad) * 100}%` }} />
                    </div>
                  </div>
                  <span className="w-6 text-right text-sm text-ink-2">{open}</span>
                </div>
              ))}
            </div>
          </Card>
        )}
        {date && (
          <Card title="Due soon & overdue">
            {overdue.length + upcoming.length === 0 && <p className="text-sm text-ink-3">Nothing due in the next 7 days.</p>}
            <ul className="divide-y divide-line">
              {[...overdue, ...upcoming].slice(0, 10).map((i) => {
                const d = dueOf(i)!;
                const late = d < today;
                return (
                  <li key={i.id}>
                    <button onClick={() => openItem(i.id)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left hover:text-accent">
                      <span className="min-w-0 flex-1 truncate text-sm">{i.name}</span>
                      <span className={`shrink-0 text-xs ${late ? "text-danger" : "text-ink-2"}`}>
                        {late ? "overdue · " : ""}
                        {formatDate(d)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

function Stat({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-2.5">
        <span style={{ ["--c" as string]: tone }} className="tint grid h-8 w-8 place-items-center rounded-lg">
          {icon}
        </span>
        <span className="text-[13px] font-medium text-ink-2">{label}</span>
      </div>
      <p className="mt-3 text-[26px] font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
      {sub && <p className="text-[11px] text-ink-3">{sub}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <h3 className="mb-4 text-[15px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Legend({ items }: { items: { key: string; label: string; color: string; count: number }[] }) {
  return (
    <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
      {items.map((s) => (
        <span key={s.key} className="flex items-center gap-1.5 text-xs text-ink-2">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.label} <span className="text-ink-3">{s.count}</span>
        </span>
      ))}
    </div>
  );
}
