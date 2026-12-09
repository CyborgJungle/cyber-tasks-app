/* eslint-disable @next/next/no-img-element */
const PALETTE = ["#9b82f7", "#ec4899", "#3b82f6", "#10b981", "#f59e0b", "#06b6d4", "#ef4444"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function initials(name?: string | null, email?: string | null) {
  const src = (name || email || "?").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function Avatar({
  name,
  email,
  image,
  size = 28,
  ring = false,
}: {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  size?: number;
  ring?: boolean;
}) {
  const color = PALETTE[hash(email || name || "x") % PALETTE.length];
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.38) };
  const ringCls = ring ? "ring-2 ring-surface" : "";
  if (image) {
    return (
      <img
        src={image}
        alt={name ?? email ?? ""}
        referrerPolicy="no-referrer"
        style={style}
        className={`shrink-0 rounded-full object-cover ${ringCls}`}
      />
    );
  }
  return (
    <span
      title={name ?? email ?? ""}
      style={{ ...style, ["--c" as string]: color }}
      className={`tint inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${ringCls}`}
    >
      {initials(name, email)}
    </span>
  );
}
