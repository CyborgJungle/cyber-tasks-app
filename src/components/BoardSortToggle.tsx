"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownAZ, Clock, Hand } from "lucide-react";
import { BOARD_SORT_COOKIE, type BoardSort } from "@/lib/boardSort";

const NEXT: Record<BoardSort, BoardSort> = { created: "az", az: "custom", custom: "created" };
const LABEL: Record<BoardSort, string> = { created: "Date created", az: "A–Z", custom: "My order" };
const ICON = { created: Clock, az: ArrowDownAZ, custom: Hand };

/** Cycles board lists through creation order, A–Z and your own dragged order; kept in a cookie so server pages agree. */
export function BoardSortToggle({ sort, withLabel = false, className = "" }: { sort: BoardSort; withLabel?: boolean; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const next = NEXT[sort];
  const Icon = ICON[sort];
  return (
    <button
      aria-label={`Boards sorted by ${LABEL[sort]}. Switch to ${LABEL[next]}`}
      title={`Sorted by ${LABEL[sort]} · click for ${LABEL[next]} · drag boards in the sidebar for your own order`}
      disabled={pending}
      onClick={() => {
        document.cookie = `${BOARD_SORT_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        start(() => router.refresh());
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink disabled:opacity-60 ${className}`}
    >
      <Icon size={15} />
      {withLabel && <span className="text-[13px] font-medium">{LABEL[sort]}</span>}
    </button>
  );
}
