import type { ColumnScope, ColumnSettings, ColumnType, ItemValues } from "@/db/schema";

/** position: the user's own sidebar order (null until they drag boards around). */
export type BoardSummary = { id: string; name: string; icon: string; role: "owner" | "member"; position: number | null };

export type Column = { id: string; title: string; type: ColumnType; position: number; settings: ColumnSettings; scope: ColumnScope };
export type Group = { id: string; title: string; color: string; position: number };
export type Item = {
  id: string;
  groupId: string;
  /** Set for subtasks. */
  parentId: string | null;
  name: string;
  position: number;
  values: ItemValues;
  createdAt: string;
  updates: number;
};
export type Member = { id: string; name: string | null; email: string; image: string | null; role: "owner" | "member" };

export type BoardData = {
  board: { id: string; name: string; description: string; icon: string; ownerId: string };
  role: "owner" | "member";
  /** Task columns. */
  columns: Column[];
  /** The separate column set shown on subtasks. */
  subColumns: Column[];
  groups: Group[];
  items: Item[];
  members: Member[];
  /** Enabled automations on this board. */
  automationCount: number;
};

export type ArchivedItem = { id: string; name: string; groupTitle: string; archivedAt: string };

export type AppNotification = { id: string; body: string; boardId: string; itemId: string | null; boardName: string; read: boolean; createdAt: string };

export type ItemUpdate = {
  id: string;
  body: string;
  createdAt: string;
  user: { id: string; name: string | null; image: string | null };
  /** Name of the automation that posted this update, if any. */
  automation: string | null;
};

/** A task or subtask on any of the user's boards (Open tasks page). */
export type OpenTask = {
  id: string;
  boardId: string;
  boardName: string;
  groupTitle: string;
  groupColor: string;
  parentName: string | null;
  name: string;
  boardIcon: string;
  /** YYYY-MM-DD (date column, or a timeline's end); null when it has none. */
  due: string | null;
  dueColumn: string;
  statusColumn: Column | null;
  status: string | null;
  done: boolean;
  priorityColumn: Column | null;
  priority: string | null;
  createdAt: string;
  owner: { id: string; name: string | null; email: string; image: string | null } | null;
};
