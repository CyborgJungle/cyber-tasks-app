import { cookies } from "next/headers";
import { signOut } from "@/auth";
import { AppShell } from "@/components/AppShell";
import { listBoards, requireUser } from "@/lib/data";
import { BOARD_SORT_COOKIE, parseBoardSort, sortBoards } from "@/lib/boardSort";
import { SIDEBAR_COOKIE } from "@/lib/theme";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const jar = await cookies();
  const boardSort = parseBoardSort(jar.get(BOARD_SORT_COOKIE)?.value);
  const boards = sortBoards(await listBoards(user.id), boardSort);
  const sidebarMode = jar.get(SIDEBAR_COOKIE)?.value === "pinned" ? "pinned" : "auto";

  async function doSignOut() {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <AppShell
      user={{ id: user.id, name: user.name ?? null, email: user.email ?? "", image: user.image ?? null }}
      boards={boards}
      signOut={doSignOut}
      sidebarMode={sidebarMode}
      boardSort={boardSort}
    >
      {children}
    </AppShell>
  );
}
