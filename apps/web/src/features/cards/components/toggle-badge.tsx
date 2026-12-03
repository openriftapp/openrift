import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Pressable } from "@/components/ui/pressable";
import { cn } from "@/lib/utils";

export function ToggleBadge({
  pressed,
  filled = pressed,
  excluded = false,
  struck = false,
  faded = false,
  onClick,
  className,
  children,
}: {
  pressed: boolean;
  filled?: boolean;
  excluded?: boolean;
  struck?: boolean;
  faded?: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Badge
      variant={filled ? "default" : "outline"}
      className={cn(
        excluded && "border-destructive/40 text-destructive",
        struck && "line-through",
        faded && !pressed && !excluded && "opacity-40",
        className,
      )}
      render={<Pressable aria-pressed={pressed} onClick={onClick} />}
    >
      {children}
    </Badge>
  );
}
