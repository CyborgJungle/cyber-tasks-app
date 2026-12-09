"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

const MINE = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";

/** Shows a reload prompt when a newer version has been deployed since this tab loaded. */
export function UpdatePrompt() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (MINE === "dev") return;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { build } = (await r.json()) as { build?: string };
        if (build && build !== "dev" && build !== MINE) setStale(true);
      } catch {
        /* offline */
      }
    };
    check();
    const t = window.setInterval(check, 5 * 60_000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!stale) return null;
  return (
    <div role="status" className="animate-pop-in fixed left-1/2 top-[calc(0.75rem+env(safe-area-inset-top))] z-[90] flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-line bg-surface py-2 pl-4 pr-2 text-sm shadow-pop">
      <span className="text-ink-2">A new version of Cyber Tasks is ready.</span>
      <button
        onClick={() => window.location.reload()}
        className="flex h-8 items-center gap-1.5 rounded-xl bg-accent px-3 font-medium text-on-accent hover:bg-accent-hover"
      >
        <RefreshCw size={14} /> Reload
      </button>
    </div>
  );
}
