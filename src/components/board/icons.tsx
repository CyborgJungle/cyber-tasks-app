import {
  CalendarDays,
  CalendarRange,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Flag,
  Hash,
  LoaderCircle,
  OctagonAlert,
  Star,
  Tags,
  Type,
  UserRound,
} from "lucide-react";
import type { ColumnType } from "@/db/schema";

type IconCmp = React.ComponentType<{ size?: number; className?: string; strokeWidth?: number }>;

export const STATUS_ICON: Record<string, IconCmp> = {
  working: LoaderCircle,
  stuck: OctagonAlert,
  review: CircleAlert,
  done: CircleCheck,
  "": Circle,
};

export const TYPE_ICON: Record<ColumnType, IconCmp> = {
  status: CircleDot,
  priority: Flag,
  person: UserRound,
  date: CalendarDays,
  timeline: CalendarRange,
  text: Type,
  number: Hash,
  multiselect: Tags,
  rating: Star,
};

export function LabelIcon({ type, labelKey, done, size = 14 }: { type: ColumnType; labelKey: string; done?: boolean; size?: number }) {
  const Icon = type === "priority" ? Flag : done ? CircleCheck : (STATUS_ICON[labelKey] ?? CircleDot);
  return <Icon size={size} strokeWidth={2.2} className="shrink-0" />;
}
