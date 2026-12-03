import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

// Hand-authored primitive (not shadcn-scaffolded).

interface SegmentedControlOption<Value extends string> {
  value: Value;
  label: ReactNode;
  icon?: LucideIcon;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

function SegmentedControl<Value extends string>({
  "aria-label": ariaLabel,
  options,
  value,
  onValueChange,
  size = "default",
  variant = "outline",
  spacing = 0,
  className,
  disabled,
}: {
  "aria-label": string;
  options: readonly SegmentedControlOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  size?: "sm" | "default";
  variant?: "outline" | "control";
  spacing?: 0 | 1 | 2;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <ToggleGroup
      aria-label={ariaLabel}
      variant={variant}
      size={size}
      spacing={spacing}
      className={className}
      disabled={disabled}
      value={[value]}
      onValueChange={(next) => {
        const picked = next.at(0);
        const option = options.find((candidate) => candidate.value === picked);
        if (option) {
          onValueChange(option.value);
        }
      }}
    >
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            title={option.title}
            aria-label={option.ariaLabel}
            className={option.className}
          >
            {Icon ? <Icon /> : null}
            {option.label}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

export { SegmentedControl };
export type { SegmentedControlOption };
