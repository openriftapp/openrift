import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { ChipRemoveButton } from "@/components/ui/chip-remove-button";
import { Field, FieldLabel } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { SegmentedControlOption } from "@/components/ui/segmented-control";
import type { ReleaseFields } from "@/features/admin/lib/printing-desk-status";
import { DESK_STATUS_LABELS, deskPrintingStatus } from "@/features/admin/lib/printing-desk-status";

export function DeskStatusBadge({ row }: { row: ReleaseFields }) {
  const status = deskPrintingStatus(row);
  if (status === null) {
    return null;
  }
  return (
    <Badge variant={status === "released" ? "success" : "warning"}>
      {DESK_STATUS_LABELS[status]}
    </Badge>
  );
}

export function DeskSegmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className,
  disabled,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedControlOption<T>[];
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <SegmentedControl
      aria-label={ariaLabel}
      value={value}
      onValueChange={onChange}
      options={options}
      className={className}
      disabled={disabled}
    />
  );
}

export interface DeskChip {
  value: string;
  label: ReactNode;
  removeLabel: string;
}

export function DeskChipPickerField({
  id,
  label,
  chips,
  onRemove,
  browser,
  footer,
  children,
}: {
  id: string;
  label: string;
  chips: readonly DeskChip[];
  onRemove: (value: string) => void;
  browser: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chips.map((chip) => (
            <Badge key={chip.value} variant="secondary">
              {chip.label}
              <ChipRemoveButton
                aria-label={chip.removeLabel}
                onClick={() => onRemove(chip.value)}
              />
            </Badge>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        {children}
        {browser}
      </div>
      {footer}
    </Field>
  );
}
