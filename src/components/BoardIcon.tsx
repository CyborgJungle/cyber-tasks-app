"use client";

import { useRef, useState } from "react";
import {
  BookOpen, Briefcase, Bug, Calendar, Camera, ChartColumn, Code, Coffee, Cpu, Database, Dumbbell, Film, Flag, Flame,
  Gift, Globe, GraduationCap, Heart, House, Leaf, Lightbulb, Megaphone, Music, Palette, PenLine, Plane, Puzzle, Rocket,
  Server, Shield, ShoppingCart, Sparkles, SquareKanban, Star, Target, Trophy, Users, Wallet, Wrench, Zap,
  type LucideIcon,
} from "lucide-react";
import { BOARD_ICON_KEYS, type BoardIconKey, isBoardIcon } from "@/lib/boardIcons";
import { Popover } from "./board/ui";

const ICONS: Record<BoardIconKey, LucideIcon> = {
  kanban: SquareKanban, rocket: Rocket, target: Target, flag: Flag, calendar: Calendar, briefcase: Briefcase,
  megaphone: Megaphone, lightbulb: Lightbulb, code: Code, bug: Bug, shield: Shield, server: Server,
  database: Database, cpu: Cpu, globe: Globe, palette: Palette, pen: PenLine, camera: Camera, music: Music,
  film: Film, book: BookOpen, graduation: GraduationCap, heart: Heart, star: Star, zap: Zap, flame: Flame,
  leaf: Leaf, coffee: Coffee, home: House, users: Users, cart: ShoppingCart, wallet: Wallet, chart: ChartColumn,
  trophy: Trophy, gift: Gift, plane: Plane, dumbbell: Dumbbell, puzzle: Puzzle, wrench: Wrench, sparkles: Sparkles,
};

export function BoardIcon({ icon, size = 18, className }: { icon?: string | null; size?: number; className?: string }) {
  const Icon = ICONS[isBoardIcon(icon) ? icon : "kanban"];
  return <Icon size={size} className={className} />;
}

/** The board's icon tile; click it to pick another icon. */
export function BoardIconPicker({ icon, onPick, className = "" }: { icon: string; onPick: (k: BoardIconKey) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} aria-label="Change board icon" title="Change icon" onClick={() => setOpen(true)} className={className}>
        <BoardIcon icon={icon} size={19} />
      </button>
      {open && (
        <Popover anchor={ref.current} onClose={() => setOpen(false)} title="Board icon" width={312}>
          <div className="grid grid-cols-8 gap-1 p-1">
            {BOARD_ICON_KEYS.map((k) => {
              const Icon = ICONS[k];
              const on = k === icon;
              return (
                <button
                  key={k}
                  aria-label={k}
                  aria-pressed={on}
                  onClick={() => {
                    onPick(k);
                    setOpen(false);
                  }}
                  className={`grid aspect-square place-items-center rounded-lg transition ${on ? "bg-accent text-on-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
                >
                  <Icon size={17} />
                </button>
              );
            })}
          </div>
        </Popover>
      )}
    </>
  );
}
