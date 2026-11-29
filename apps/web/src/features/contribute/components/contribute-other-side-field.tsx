import type { LabelMap } from "@openrift/shared/enum-label";
import { enumLabel } from "@openrift/shared/enum-label";

import { SimpleSelect } from "@/components/ui/simple-select";
import { useCatalogOnDemand } from "@/features/cards/hooks/use-cards";
import type { LabelledControlProps } from "@/features/contribute/components/form-fields";
import { FieldRow } from "@/features/contribute/components/form-fields";
import { otherSideOptions } from "@/features/contribute/lib/contribute-other-side";
import { useHydrated } from "@/hooks/use-hydrated";
import { m } from "@/paraglide/messages.js";

const SINGLE_SIDED = "single";

interface OtherSideFieldProps {
  value: string | null;
  setSlug: string | null;
  language: string | null;
  publicCode: string | null;
  tokensOnly: boolean;
  finishLabels: LabelMap;
  onChange: (faceId: string | null) => void;
}

export function OtherSideField(props: OtherSideFieldProps) {
  return (
    <FieldRow
      label={m.contribute_field_other_side()}
      hint={
        props.tokensOnly ? m.contribute_hint_other_side_token() : m.contribute_hint_other_side()
      }
    >
      <OtherSideSelect {...props} />
    </FieldRow>
  );
}

function OtherSideSelect({
  value,
  setSlug,
  language,
  publicCode,
  tokensOnly,
  finishLabels,
  onChange,
  id,
  "aria-labelledby": ariaLabelledBy,
}: OtherSideFieldProps & LabelledControlProps) {
  const hydrated = useHydrated();
  const { catalog } = useCatalogOnDemand(hydrated);
  const options =
    catalog === undefined
      ? []
      : otherSideOptions(catalog.allPrintings, catalog.cardsById, {
          setSlug,
          language,
          publicCode,
          tokensOnly,
        });
  const sharedCodes = new Set(
    [...Map.groupBy(options, (option) => option.publicCode)]
      .filter(([, sameCode]) => sameCode.length > 1)
      .map(([code]) => code),
  );
  const items = [
    { value: SINGLE_SIDED, label: m.contribute_other_side_none() },
    ...options.map((option) => ({
      value: option.faceId,
      label: sharedCodes.has(option.publicCode)
        ? m.contribute_other_side_option_finish({
            name: option.cardName,
            code: option.publicCode,
            finish: enumLabel(finishLabels, option.finish),
          })
        : m.contribute_other_side_option({ name: option.cardName, code: option.publicCode }),
    })),
  ];
  const known = value === null || options.some((option) => option.faceId === value);

  return (
    <SimpleSelect
      items={items}
      value={known ? (value ?? SINGLE_SIDED) : SINGLE_SIDED}
      onChange={(next) => onChange(next === SINGLE_SIDED ? null : next)}
      disabled={catalog === undefined || setSlug === null}
      id={id}
      aria-labelledby={ariaLabelledBy}
      className="w-full"
    />
  );
}
