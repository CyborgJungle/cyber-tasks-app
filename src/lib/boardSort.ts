/** How board lists are ordered in the sidebar and on the boards page. */
export type BoardSort = "created" | "az" | "custom";
export const BOARD_SORT_COOKIE = "ct-board-sort";

export const parseBoardSort = (v: string | undefined): BoardSort => (v === "az" || v === "custom" ? v : "created");

export function sortBoards<T extends { name: string; position?: number | null }>(boards: T[], sort: BoardSort): T[] {
  if (sort === "az") return [...boards].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
  // Custom: the user's dragged order; boards they haven't placed yet follow, oldest first.
  if (sort === "custom") return [...boards].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || 0);
  return boards; // already oldest first from the database
}
