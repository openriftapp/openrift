import { MinusIcon, PlusIcon } from "lucide-react";
import type { MouseEvent, MouseEventHandler, ReactElement, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

// Hand-authored primitive (not shadcn-scaffolded).

type InlineCountStepperSize = "xs" | "sm" | "default";

type InlineCountStepperVariant = "ghost" | "outline" | "default";

const BUTTON_SIZE: Record<InlineCountStepperSize, "icon-xs" | "icon-sm" | "icon"> = {
  xs: "icon-xs",
  sm: "icon-sm",
  default: "icon",
};

const BUTTON_CLASS: Record<InlineCountStepperSize, string | undefined> = {
  xs: "size-5",
  sm: undefined,
  default: undefined,
};

const COUNT_CLASS: Record<InlineCountStepperSize, string> = {
  xs: "min-w-4 text-xs",
  sm: "min-w-5 text-sm",
  default: "min-w-4",
};

const ICON_CLASS: Record<InlineCountStepperSize, string | undefined> = {
  xs: "size-3",
  sm: "size-3.5",
  default: undefined,
};

interface InlineCountStepperProps {
  count: ReactNode;
  decrementLabel: string;
  incrementLabel: string;
  onDecrement?: (event: MouseEvent<HTMLButtonElement>) => void;
  onIncrement?: (event: MouseEvent<HTMLButtonElement>) => void;
  size?: InlineCountStepperSize;
  variant?: "ghost" | "outline";
  decrementVariant?: InlineCountStepperVariant;
  incrementVariant?: InlineCountStepperVariant;
  decrementDisabled?: boolean;
  incrementDisabled?: boolean;
  bulk?: boolean;
  bulkDecrementLabel?: ReactNode;
  bulkIncrementLabel?: ReactNode;
  decrementTooltip?: ReactNode;
  incrementTooltip?: ReactNode;
  className?: string;
  buttonClassName?: string;
  countClassName?: string;
  decrementIcon?: ReactNode;
  incrementIcon?: ReactNode;
  buttonProps?: {
    tabIndex?: number;
    onMouseDown?: MouseEventHandler<HTMLButtonElement>;
  };
}

function WithTooltip({ tooltip, children }: { tooltip?: ReactNode; children: ReactElement }) {
  if (tooltip === undefined) {
    return children;
  }
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}

function InlineCountStepper({
  count,
  decrementLabel,
  incrementLabel,
  onDecrement,
  onIncrement,
  size = "sm",
  variant = "ghost",
  decrementVariant,
  incrementVariant,
  decrementDisabled = false,
  incrementDisabled = false,
  bulk = false,
  bulkDecrementLabel,
  bulkIncrementLabel,
  decrementTooltip,
  incrementTooltip,
  className,
  buttonClassName,
  countClassName,
  decrementIcon,
  incrementIcon,
  buttonProps,
}: InlineCountStepperProps) {
  const bulkDecrement =
    bulk && bulkDecrementLabel !== undefined && onDecrement !== undefined && !decrementDisabled;
  const bulkIncrement =
    bulk && bulkIncrementLabel !== undefined && onIncrement !== undefined && !incrementDisabled;
  const iconClass = ICON_CLASS[size];
  const bulkClass = "w-auto min-w-7 px-1 text-xs font-semibold tabular-nums";

  return (
    <span
      data-slot="inline-count-stepper"
      className={cn("inline-flex shrink-0 items-center gap-1", className)}
    >
      <WithTooltip tooltip={decrementTooltip}>
        <Button
          type="button"
          {...buttonProps}
          variant={bulkDecrement ? "destructive" : (decrementVariant ?? variant)}
          size={BUTTON_SIZE[size]}
          aria-label={decrementLabel}
          disabled={!onDecrement || decrementDisabled}
          className={cn(BUTTON_CLASS[size], bulkDecrement && bulkClass, buttonClassName)}
          onClick={(event) => {
            event.stopPropagation();
            onDecrement?.(event);
          }}
        >
          {bulkDecrement
            ? bulkDecrementLabel
            : (decrementIcon ?? <MinusIcon className={iconClass} />)}
        </Button>
      </WithTooltip>
      <span
        className={cn("text-center font-medium tabular-nums", COUNT_CLASS[size], countClassName)}
      >
        {count}
      </span>
      <WithTooltip tooltip={incrementTooltip}>
        <Button
          type="button"
          {...buttonProps}
          variant={bulkIncrement ? "default" : (incrementVariant ?? variant)}
          size={BUTTON_SIZE[size]}
          aria-label={incrementLabel}
          disabled={!onIncrement || incrementDisabled}
          className={cn(BUTTON_CLASS[size], bulkIncrement && bulkClass, buttonClassName)}
          onClick={(event) => {
            event.stopPropagation();
            onIncrement?.(event);
          }}
        >
          {bulkIncrement
            ? bulkIncrementLabel
            : (incrementIcon ?? <PlusIcon className={iconClass} />)}
        </Button>
      </WithTooltip>
    </span>
  );
}

export { InlineCountStepper };
export type { InlineCountStepperProps };
