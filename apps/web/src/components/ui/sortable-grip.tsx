import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { ChevronDownIcon, ChevronUpIcon, GripVerticalIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Hand-authored primitive (not shadcn-scaffolded).

/** Drag handle for a sortable row; hidden from assistive tech, so pair it with MoveUpDownButtons. */
function SortableGrip({
  setActivatorNodeRef,
  listeners,
  title,
  className,
  style,
}: {
  setActivatorNodeRef: (element: HTMLElement | null) => void;
  listeners: DraggableSyntheticListeners;
  title: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      ref={setActivatorNodeRef}
      {...listeners}
      aria-hidden
      title={title}
      data-slot="sortable-grip"
      // touch-none: dnd-kit's PointerSensor needs pointer events; touch scrolling would cancel the drag.
      className={cn(
        "text-muted-foreground hover:text-foreground flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md active:cursor-grabbing",
        className,
      )}
      style={style}
    >
      <GripVerticalIcon className="size-4" />
    </span>
  );
}

function MoveUpDownButtons({
  upLabel,
  downLabel,
  onMoveUp,
  onMoveDown,
  upDisabled = false,
  downDisabled = false,
}: {
  upLabel: string;
  downLabel: string;
  onMoveUp: () => void;
  onMoveDown: () => void;
  upDisabled?: boolean;
  downDisabled?: boolean;
}) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={upLabel}
        disabled={upDisabled}
        onClick={onMoveUp}
      >
        <ChevronUpIcon className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={downLabel}
        disabled={downDisabled}
        onClick={onMoveDown}
      >
        <ChevronDownIcon className="size-4" />
      </Button>
    </>
  );
}

export { MoveUpDownButtons, SortableGrip };
