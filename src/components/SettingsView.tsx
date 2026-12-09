"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, PanelLeft, PanelLeftClose, Sun } from "lucide-react";
import { SIDEBAR_EVENT, THEME_BG, THEME_KEY, type SidebarMode } from "@/lib/theme";

type ThemePref = "system" | "light" | "dark";

function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === "system") delete root.dataset.theme;
  else root.dataset.theme = pref;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    if (pref === "system") m.setAttribute("content", (m.getAttribute("media") ?? "").includes("dark") ? THEME_BG.dark : THEME_BG.light);
    else m.setAttribute("content", THEME_BG[pref]);
  });
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {}
}

function Card({ on, onClick, icon, title, sub }: { on: boolean; onClick: () => void; icon: React.ReactNode; title: string; sub: string }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${on ? "border-accent bg-accent/8 shadow-[inset_0_0_0_1px_var(--accent)]" : "border-line bg-surface hover:border-line-2"}`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${on ? "bg-accent text-on-accent" : "bg-surface-2 text-ink-2"}`}>{icon}</span>
      <span>
        <span className="block text-[14.5px] font-semibold">{title}</span>
        <span className="block text-[12.5px] text-ink-3">{sub}</span>
      </span>
    </button>
  );
}

function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="mt-0.5 text-[13px] text-ink-3">{sub}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const SHORTCUTS: [string, string][] = [
  ["⌘K", "Search tasks on a board"],
  ["/", "Search boards in the sidebar"],
  ["[", "Pin or auto-hide the sidebar"],
  ["Esc", "Close a panel or menu"],
];

export function SettingsView({ sidebar, user, signOut }: { sidebar: SidebarMode; user: { name: string | null; email: string }; signOut: () => Promise<void> }) {
  const [theme, setTheme] = useState<ThemePref>("system");
  const [mode, setMode] = useState<SidebarMode>(sidebar);

  useEffect(() => {
    try {
      const v = localStorage.getItem(THEME_KEY);
      if (v === "light" || v === "dark") setTheme(v);
    } catch {}
  }, []);

  const pickTheme = (p: ThemePref) => {
    setTheme(p);
    applyTheme(p);
  };
  const pickMode = (m: SidebarMode) => {
    setMode(m);
    window.dispatchEvent(new CustomEvent(SIDEBAR_EVENT, { detail: m }));
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-24 pt-2 sm:px-6">
      <Section title="Appearance" sub="Choose a theme, or follow your device.">
        <div role="radiogroup" aria-label="Theme" className="grid gap-2.5 sm:grid-cols-3">
          <Card on={theme === "system"} onClick={() => pickTheme("system")} icon={<Monitor size={17} />} title="Match system" sub="Light or dark, automatically" />
          <Card on={theme === "light"} onClick={() => pickTheme("light")} icon={<Sun size={17} />} title="Light" sub="Always light" />
          <Card on={theme === "dark"} onClick={() => pickTheme("dark")} icon={<Moon size={17} />} title="Dark" sub="Always dark" />
        </div>
      </Section>

      <Section title="Sidebar" sub="On desktop, auto-hide keeps more room for your boards. Press [ to switch.">
        <div role="radiogroup" aria-label="Sidebar" className="grid gap-2.5 sm:grid-cols-2">
          <Card on={mode === "auto"} onClick={() => pickMode("auto")} icon={<PanelLeftClose size={17} />} title="Auto-hide" sub="Slim icon rail, opens on hover" />
          <Card on={mode === "pinned"} onClick={() => pickMode("pinned")} icon={<PanelLeft size={17} />} title="Always open" sub="Full sidebar stays visible" />
        </div>
      </Section>

      <Section title="Keyboard shortcuts" sub="Work faster without the mouse.">
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {SHORTCUTS.map(([k, d]) => (
            <li key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13.5px]">
              <span className="text-ink-2">{d}</span>
              <kbd className="rounded-md border border-line bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-ink-2">{k}</kbd>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Account" sub="You sign in with Google.">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
          <div className="min-w-0">
            <p className="truncate text-[14.5px] font-medium">{user.name ?? user.email}</p>
            <p className="truncate text-[12.5px] text-ink-3">{user.email}</p>
          </div>
          <form action={signOut}>
            <button className="h-9 rounded-xl border border-line px-3.5 text-sm font-medium hover:bg-surface-2">Sign out</button>
          </form>
        </div>
      </Section>
    </div>
  );
}
