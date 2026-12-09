import Link from "next/link";
import { BoardIcon } from "@/components/BoardIcon";
import type { Metadata } from "next";
import { LayoutGrid, SquareKanban, Users } from "lucide-react";
import { listBoards, requireUser } from "@/lib/data";
import { NewBoardButton } from "@/components/NewBoardButton";
import { BoardSortToggle } from "@/components/BoardSortToggle";
import { cookies } from "next/headers";
import { BOARD_SORT_COOKIE, parseBoardSort, sortBoards } from "@/lib/boardSort";

export const metadata: Metadata = { title: "Boards" };

export default async function Home() {
  const user = await requireUser();
  const sort = parseBoardSort((await cookies()).get(BOARD_SORT_COOKIE)?.value);
  const boards = sortBoards(await listBoards(user.id), sort);
  const first = (user.name ?? user.email ?? "").split(" ")[0];

  return (
    <div>
      <header className="hidden h-16 items-center gap-2.5 border-b border-line px-6 lg:flex">
        <LayoutGrid size={19} className="text-ink-2" />
        <h1 className="text-[17px] font-semibold">All boards</h1>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        <h2 className="text-[22px] font-semibold tracking-tight sm:text-2xl">Good to see you, {first}</h2>
        <p className="mt-1 text-ink-2">Pick up where you left off, or start something new.</p>

        {boards.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-line-2 bg-surface-2 p-8 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-line bg-surface shadow-card">
              <SquareKanban size={22} className="text-accent" />
            </div>
            <h3 className="mt-4 text-base font-semibold">No boards yet</h3>
            <p className="mx-auto mt-1 max-w-sm text-ink-2">Create your first board to start planning work with your team.</p>
            <div className="mt-5 flex justify-center">
              <NewBoardButton label="Create new board" primary />
            </div>
          </div>
        ) : (
          <>
            <div className="mt-8 flex items-center justify-between">
              <h3 className="text-[13px] font-medium text-ink-3">Your boards · {boards.length}</h3>
              <div className="flex items-center gap-2">
                <BoardSortToggle sort={sort} withLabel className="h-9 border border-line bg-surface px-3" />
                <NewBoardButton label="New board" primary compact />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {boards.map((b) => (
                <Link
                  key={b.id}
                  href={`/b/${b.id}`}
                  className="group rounded-2xl border border-line bg-surface p-4 shadow-card transition hover:border-line-2 hover:shadow-pop"
                >
                  <div className="flex items-start justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface-2 text-ink-2 transition group-hover:text-accent">
                      <BoardIcon icon={b.icon} size={20} />
                    </span>
                    {b.role === "member" && (
                      <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2 py-1 text-xs text-ink-2">
                        <Users size={12} /> Shared
                      </span>
                    )}
                  </div>
                  <p className="mt-3 truncate text-[15px] font-semibold">{b.name}</p>
                  <p className="mt-0.5 text-[13px] text-ink-3">{b.role === "owner" ? "Owned by you" : "Shared with you"}</p>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
