import type { PrintingPairedSide } from "@openrift/shared/types/catalog";
import { RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import type { MouseEvent, ReactElement, ReactNode, TransitionEvent } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { pairedSideName } from "@/features/cards/lib/card-meta";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

interface PillProps {
  className: string;
  onClick: (event: MouseEvent) => void;
  "aria-label": string;
  children: ReactNode;
}

const PILL_CLASS = "absolute right-3 bottom-0 z-10 translate-y-1/2 pr-3.5 pl-3";
const COMPACT_PILL_CLASS = "absolute right-1 bottom-0 z-10 translate-y-1/2 rounded-full";

/**
 * `back` is the face the card turns to, and `onFlip` runs once the turn finishes.
 * `renderLink` makes the pill a link that keeps modified clicks.
 * `compact` drops the name from the pill for thumbnails too narrow to hold it.
 */
export function DoubleSidedFlip({
  pairedSide,
  back,
  onFlip,
  renderLink,
  compact,
  children,
}: {
  pairedSide: PrintingPairedSide;
  back?: ReactNode;
  onFlip: () => void;
  renderLink?: (pill: PillProps) => ReactElement;
  compact?: boolean;
  children: ReactNode;
}) {
  const [flipped, setFlipped] = useState(false);
  const reducedMotion = useReducedMotion();
  const pillLabel = m.cards_flip_to_other_side({ name: pairedSideName(pairedSide) });
  const pillContent = (
    <>
      <RefreshCwIcon aria-hidden="true" />
      {!compact && pairedSideName(pairedSide)}
    </>
  );
  const pillSize = compact ? "icon-sm" : "default";
  const pillClass = compact ? COMPACT_PILL_CLASS : PILL_CLASS;

  function handleClick(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (flipped) {
      return;
    }
    if (reducedMotion || !back) {
      onFlip();
      return;
    }
    setFlipped(true);
  }

  function handleTransitionEnd(event: TransitionEvent) {
    if (flipped && event.target === event.currentTarget && event.propertyName === "transform") {
      onFlip();
    }
  }

  return (
    <div className="pb-5">
      <div className="relative perspective-distant">
        <div
          data-testid="double-sided-flipper"
          onTransitionEnd={handleTransitionEnd}
          className={cn(
            "relative transition-transform duration-700 ease-[cubic-bezier(0.3,0.7,0.2,1)] transform-3d motion-reduce:transition-none",
            flipped && "rotate-y-180",
          )}
        >
          <div className="backface-hidden">{children}</div>
          {back && (
            <div inert className="absolute inset-0 rotate-y-180 backface-hidden">
              {back}
            </div>
          )}
        </div>
        {renderLink ? (
          renderLink({
            className: buttonVariants({
              variant: "glass-pill",
              size: pillSize,
              className: pillClass,
            }),
            onClick: handleClick,
            "aria-label": pillLabel,
            children: pillContent,
          })
        ) : (
          <Button
            variant="glass-pill"
            size={pillSize}
            onClick={handleClick}
            aria-label={pillLabel}
            className={pillClass}
          >
            {pillContent}
          </Button>
        )}
      </div>
    </div>
  );
}
