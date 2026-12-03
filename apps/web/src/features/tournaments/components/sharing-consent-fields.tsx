import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { m } from "@/paraglide/messages.js";

export interface SharingConsent {
  allowDeckPublishing: boolean;
  allowNameSharing: boolean;
  allowRiotIdSharing: boolean;
}

export function SharingConsentFields({
  idPrefix,
  value,
  labels,
  onChange,
}: {
  idPrefix: string;
  value: SharingConsent;
  labels: { publish: string; name: string; riotId: string };
  onChange: (patch: Partial<SharingConsent>) => void;
}) {
  const dependents = [
    { key: "allowNameSharing", id: `${idPrefix}-share-name`, label: labels.name },
    { key: "allowRiotIdSharing", id: `${idPrefix}-share-riot-id`, label: labels.riotId },
  ] as const;

  return (
    <FieldSet>
      <FieldLegend variant="label">{m.tournaments_deck_check_public_sharing()}</FieldLegend>
      <FieldGroup data-slot="checkbox-group">
        <Field orientation="horizontal">
          <Checkbox
            id={`${idPrefix}-publish`}
            checked={value.allowDeckPublishing}
            onCheckedChange={(checked) => onChange({ allowDeckPublishing: checked === true })}
          />
          <FieldLabel htmlFor={`${idPrefix}-publish`} className="font-normal">
            {labels.publish}
          </FieldLabel>
        </Field>
        {dependents.map((field) => (
          <Field
            key={field.key}
            orientation="horizontal"
            className="ml-6"
            data-disabled={!value.allowDeckPublishing || undefined}
          >
            <Checkbox
              id={field.id}
              checked={value[field.key]}
              disabled={!value.allowDeckPublishing}
              onCheckedChange={(checked) => onChange({ [field.key]: checked === true })}
            />
            <FieldLabel htmlFor={field.id} className="font-normal">
              {field.label}
            </FieldLabel>
          </Field>
        ))}
      </FieldGroup>
    </FieldSet>
  );
}
