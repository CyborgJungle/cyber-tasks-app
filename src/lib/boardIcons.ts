/** Keys of the icons a board can use (rendered by components/BoardIcon). */
export const BOARD_ICON_KEYS = [
  "kanban", "rocket", "target", "flag", "calendar", "briefcase", "megaphone", "lightbulb",
  "code", "bug", "shield", "server", "database", "cpu", "globe", "palette",
  "pen", "camera", "music", "film", "book", "graduation", "heart", "star",
  "zap", "flame", "leaf", "coffee", "home", "users", "cart", "wallet",
  "chart", "trophy", "gift", "plane", "dumbbell", "puzzle", "wrench", "sparkles",
] as const;
export type BoardIconKey = (typeof BOARD_ICON_KEYS)[number];
export const isBoardIcon = (v: unknown): v is BoardIconKey => typeof v === "string" && (BOARD_ICON_KEYS as readonly string[]).includes(v);
