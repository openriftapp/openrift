import { Field, FieldLabel } from "@/components/ui/field";
import { SELECT_NONE, SimpleSelect } from "@/components/ui/simple-select";
import { useConditionList } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

export function StoreConditionField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (condition: string | null) => void;
}) {
  const conditions = useConditionList();
  return (
    <Field>
      <FieldLabel htmlFor="store-card-condition">{m.stores_cards_condition()}</FieldLabel>
      <SimpleSelect
        id="store-card-condition"
        items={[
          { value: SELECT_NONE, label: m.stores_cards_condition_none() },
          ...conditions.map(({ slug, label }) => ({ value: slug, label })),
        ]}
        value={value ?? SELECT_NONE}
        onChange={(next) => onChange(next === SELECT_NONE ? null : next)}
        className="w-full"
      />
    </Field>
  );
}
