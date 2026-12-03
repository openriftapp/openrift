import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { Switch } from "@/components/ui/switch";

export interface AdminFilterOption<T extends string = string> {
  value: T;
  label: string;
}

/**
 * `label` is required: the trigger shows the selection alone, so without it
 * the trigger reaches a screen reader as an unnamed combobox.
 */
export function AdminFilterSelect<T extends string = string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly AdminFilterOption<T>[];
  label: string;
  className?: string;
}) {
  return (
    <SimpleSelect
      items={options}
      value={value}
      onChange={onChange}
      label={label}
      className={className}
    />
  );
}

/**
 * A boolean filter in an admin toolbar's filter row. The label is clickable, so
 * `id` has to be unique on the page.
 */
export function AdminFilterSwitch({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: string;
}) {
  return (
    <Field orientation="horizontal" className="w-auto">
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
      <FieldLabel htmlFor={id}>{children}</FieldLabel>
    </Field>
  );
}

export function AdminDateRangeFilter({
  dateFrom,
  dateTo,
  onChange,
}: {
  dateFrom?: string;
  dateTo?: string;
  onChange: (patch: { dateFrom?: string; dateTo?: string }) => void;
}) {
  return (
    <>
      <DatePicker
        value={dateFrom ?? ""}
        onValueChange={(value) => onChange({ dateFrom: value })}
        onClear={() => onChange({ dateFrom: undefined })}
        placeholder="From"
        aria-label="From date"
        className="w-40"
      />
      <DatePicker
        value={dateTo ?? ""}
        onValueChange={(value) => onChange({ dateTo: value })}
        onClear={() => onChange({ dateTo: undefined })}
        placeholder="To"
        aria-label="To date"
        className="w-40"
      />
    </>
  );
}
