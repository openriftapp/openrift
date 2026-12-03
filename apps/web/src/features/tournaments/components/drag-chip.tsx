import { EllipsisVerticalIcon, GripVerticalIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function DragGrip() {
  return <GripVerticalIcon className="text-muted-foreground size-3.5 shrink-0" />;
}

export function DragChip({
  overlay,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { overlay?: boolean }) {
  return (
    <span
      {...props}
      className={cn(
        "bg-background flex items-center gap-1.5 rounded-md border px-2 py-1",
        overlay && "shadow-lg",
        className,
      )}
    >
      <DragGrip />
      {children}
    </span>
  );
}

export interface SeatAction {
  key: string;
  label: ReactNode;
  onSelect: () => void;
}

/** The keyboard path beside a drag chip. `refocus` returns focus to the trigger after the chip remounts in a new spot. */
export function SeatActionMenu({
  triggerLabel,
  heading,
  actions,
  refocus,
  onRefocused,
  className,
}: {
  triggerLabel: string;
  heading: string;
  actions: readonly SeatAction[];
  refocus: boolean;
  onRefocused: () => void;
  className?: string;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (refocus) {
      triggerRef.current?.focus();
      onRefocused();
    }
  }, [refocus, onRefocused]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={triggerRef}
        aria-label={triggerLabel}
        render={
          <Button
            variant="ghost-muted"
            size="icon-xs"
            className={cn("pointer-coarse:size-9", className)}
          >
            <EllipsisVerticalIcon />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{heading}</DropdownMenuLabel>
          {actions.map((action) => (
            <DropdownMenuItem key={action.key} onClick={() => action.onSelect()}>
              {action.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
