import type { ReactNode } from "react";

import { InlineCountStepper } from "@/components/ui/inline-count-stepper";

export const QUICK_ADD_SELECTED_ROW_CLASS =
  "bg-primary/10 text-foreground ring-1 ring-primary/60 ring-inset";

interface QuickAddStepperProps {
  count: number;
  selected: boolean;
  changed: boolean;
  incrementIcon: ReactNode;
  incrementLabel: string;
  decrementLabel: string;
  onIncrement: () => void;
  onDecrement: () => void;
  incrementDisabled?: boolean;
  decrementDisabled?: boolean;
  onMouseDown: (event: React.MouseEvent) => void;
}

export function QuickAddStepper({
  count,
  selected,
  changed,
  incrementIcon,
  incrementLabel,
  decrementLabel,
  onIncrement,
  onDecrement,
  incrementDisabled,
  decrementDisabled,
  onMouseDown,
}: QuickAddStepperProps) {
  return (
    <InlineCountStepper
      size="xs"
      className="mr-1.5 ml-1"
      count={count}
      decrementLabel={decrementLabel}
      incrementLabel={incrementLabel}
      onDecrement={onDecrement}
      onIncrement={onIncrement}
      decrementDisabled={decrementDisabled}
      incrementDisabled={incrementDisabled}
      incrementVariant={selected ? "default" : "outline"}
      incrementIcon={incrementIcon}
      buttonProps={{ tabIndex: -1, onMouseDown }}
      // `group-not-data` avoids relying on Tailwind class-order specificity here.
      countClassName={
        changed
          ? "group-data-[selected=true]:text-foreground group-not-data-[selected=true]:text-success"
          : "text-muted-foreground group-data-[selected=true]:text-foreground/80"
      }
    />
  );
}
