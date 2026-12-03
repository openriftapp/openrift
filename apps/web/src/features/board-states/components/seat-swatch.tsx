import type { BoardPlayer } from "@openrift/shared/board-state";
import type { ReactNode } from "react";

import { PLAYER_COLOR } from "@/features/board-states/lib/board-style";
import { cn } from "@/lib/utils";

const SHAPE_CLASS = {
  chip: "rounded-sm px-1.5 font-semibold text-white",
  disc: "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white",
  dot: "size-2 shrink-0 rounded-full",
} as const;

export function SeatSwatch({
  player,
  shape,
  className,
  children,
}: {
  player: BoardPlayer;
  shape: keyof typeof SHAPE_CLASS;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span
      aria-hidden={shape === "dot" ? true : undefined}
      className={cn(SHAPE_CLASS[shape], className)}
      style={{ backgroundColor: PLAYER_COLOR[player] }}
    >
      {children}
    </span>
  );
}
