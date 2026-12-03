import type { LucideIcon } from "lucide-react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface IconToggleOption<Value extends string> {
  value: Value;
  icon: LucideIcon;
  label: string;
  title?: string;
  ariaLabel?: string;
}

/** A single-choice toggle row: icons with tooltips, or icons with their labels when `compact`. */
export function IconToggleGroup<Value extends string>({
  "aria-label": ariaLabel,
  options,
  value,
  onValueChange,
  compact,
  variant = "control",
  className,
}: {
  "aria-label": string;
  options: readonly IconToggleOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  compact?: boolean;
  variant?: "control" | "outline";
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={ariaLabel}
      className={className}
      variant={variant}
      size={compact ? "sm" : "default"}
      spacing={0}
      value={[value]}
      onValueChange={([next]) => {
        const option = options.find((candidate) => candidate.value === next);
        if (option) {
          onValueChange(option.value);
        }
      }}
    >
      {options.map(({ value: optionValue, icon: Icon, label, title, ariaLabel: itemLabel }) =>
        compact ? (
          <ToggleGroupItem
            key={optionValue}
            value={optionValue}
            className="gap-1.5 text-xs"
            title={title}
            aria-label={itemLabel}
          >
            <Icon />
            {label}
          </ToggleGroupItem>
        ) : (
          <Tooltip key={optionValue}>
            <TooltipTrigger
              render={
                <ToggleGroupItem value={optionValue} aria-label={itemLabel ?? title ?? label} />
              }
            >
              <Icon className="size-4" />
            </TooltipTrigger>
            <TooltipContent>{title ?? label}</TooltipContent>
          </Tooltip>
        ),
      )}
    </ToggleGroup>
  );
}
