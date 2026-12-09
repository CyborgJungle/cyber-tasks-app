"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Plus } from "lucide-react";
import { createBoard } from "@/app/actions";

export function NewBoardButton({
  label,
  withSamples = false,
  primary = false,
  compact = false,
}: {
  label: string;
  withSamples?: boolean;
  primary?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() =>
        start(async () => {
          const id = await createBoard({ name: withSamples ? "Product launch" : "New board", withSamples });
          router.push(`/b/${id}`);
        })
      }
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:opacity-50 ${
        compact ? "h-9 px-3 text-sm" : "h-11 px-5"
      } ${
        primary
          ? "bg-accent text-on-accent shadow-card hover:bg-accent-hover"
          : "border border-line-2 bg-surface text-ink shadow-card hover:bg-surface-2"
      }`}
    >
      <Plus size={compact ? 16 : 18} />
      {pending ? "Creating…" : label}
    </button>
  );
}
