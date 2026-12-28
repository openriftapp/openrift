import { FieldLegend, FieldSet } from "@/components/ui/field";
import { RadioGroup } from "@/components/ui/radio-group";
import { RadioOptionRow } from "@/components/ui/radio-option-row";
import { m } from "@/paraglide/messages.js";

/** Who may join a group that a store runs. */
export function GroupJoiningField({
  isOpen,
  disabled,
  onChange,
}: {
  isOpen: boolean;
  disabled?: boolean;
  onChange: (isOpen: boolean) => void;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">{m.groups_joining_title()}</FieldLegend>
      <RadioGroup
        value={isOpen ? "open" : "approval"}
        disabled={disabled}
        onValueChange={(value) => onChange(value === "open")}
        className="flex flex-col gap-1"
      >
        <RadioOptionRow
          value="open"
          title={m.groups_joining_open()}
          description={m.groups_joining_open_detail()}
        />
        <RadioOptionRow
          value="approval"
          title={m.groups_joining_approval()}
          description={m.groups_joining_approval_detail()}
        />
      </RadioGroup>
    </FieldSet>
  );
}
