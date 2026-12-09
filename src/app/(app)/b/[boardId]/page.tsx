import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Board } from "@/components/board/Board";
import { maybeRunScheduled } from "@/lib/automation/engine";
import { UUID_RE } from "@/lib/constants";
import { getRole, loadBoard, requireUser } from "@/lib/data";

type Props = { params: Promise<{ boardId: string }>; searchParams: Promise<{ item?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  if (!UUID_RE.test(boardId)) return {};
  const user = await requireUser();
  const data = await loadBoard(boardId, user.id);
  return { title: data?.board.name ?? "Board" };
}

export default async function BoardPage({ params, searchParams }: Props) {
  const { boardId } = await params;
  const { item } = await searchParams;
  if (!UUID_RE.test(boardId)) notFound();
  const user = await requireUser();
  // Date and schedule automations catch up whenever someone opens the board.
  if (await getRole(boardId, user.id)) await maybeRunScheduled(boardId);
  const data = await loadBoard(boardId, user.id);
  if (!data) notFound();
  const openId = item && data.items.some((i) => i.id === item) ? item : null;
  return <Board key={boardId} initial={data} me={user.id} initialOpenId={openId} />;
}
