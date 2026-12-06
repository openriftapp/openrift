import { legendDisplayName } from "@openrift/shared/card-name";
import { labelMap } from "@openrift/shared/enum-label";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import { publicSetListQueryOptions } from "@/features/cards/lib/public-sets-queries";
import { CardTextInput } from "@/features/contribute/components/card-text-input";
import {
  FieldRow,
  MultiSelectDropdown,
  SingleSelect,
} from "@/features/contribute/components/form-fields";
import {
  WizardInvalidNotice,
  WizardNav,
  WizardQuestion,
} from "@/features/contribute/components/wizard-parts";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import type { ContributeFormPrinting } from "@/features/contribute/lib/contribute-json";
import { resolveSetFromPublicCode } from "@/features/contribute/lib/contribute-set-code";
import type { WizardDifference } from "@/features/contribute/lib/contribute-wizard";
import { differencesFrom, WIZARD_DIFFERENCES } from "@/features/contribute/lib/contribute-wizard";
import { useEnumOrders, useLanguageList, useMarkerList } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

function differenceLabel(difference: WizardDifference): string {
  switch (difference) {
    case "language": {
      return m.contribute_wizard_diff_language();
    }
    case "finish": {
      return m.contribute_wizard_diff_finish();
    }
    case "artwork": {
      return m.contribute_wizard_diff_artwork();
    }
    case "markers": {
      return m.contribute_wizard_diff_markers();
    }
    case "signed": {
      return m.contribute_wizard_diff_signed();
    }
    case "text": {
      return m.contribute_wizard_diff_text();
    }
    case "code": {
      return m.contribute_wizard_diff_code();
    }
  }
}

export function WizardDifferentStep({ wizard }: { wizard: ContributeWizardApi }) {
  const { own, base } = wizard;
  const { orders, labels } = useEnumOrders();
  const languages = useLanguageList();
  const markers = useMarkerList();
  const { data: setList } = useQuery(publicSetListQueryOptions);
  const [ticked, setTicked] = useState<ReadonlySet<WizardDifference>>(() =>
    differencesFrom(base, own.form.printings[0]),
  );
  const [tried, setTried] = useState(false);
  const printing = own.form.printings[0];
  if (printing === undefined) {
    return null;
  }
  const set = <K extends keyof ContributeFormPrinting>(
    key: K,
    value: ContributeFormPrinting[K],
  ) => {
    own.setPrintingField(0, key, value);
  };
  const name = legendDisplayName(own.form.card);
  const changed = differencesFrom(base, printing);
  const showCode = ticked.has("code") || (base !== null && (base.publicCode ?? "") === "");

  function setCode(code: string) {
    set("publicCode", code || null);
    const matched = resolveSetFromPublicCode(
      code,
      (setList?.sets ?? []).map((option) => ({ slug: option.slug, name: option.name })),
    );
    set("setId", matched?.slug ?? null);
    set("setName", matched?.name ?? null);
  }

  function toggle(difference: WizardDifference) {
    const next = new Set(ticked);
    if (next.has(difference)) {
      next.delete(difference);
      if (base !== null) {
        for (const key of WIZARD_DIFFERENCES[difference]) {
          set(key, base[key]);
        }
      }
    } else {
      next.add(difference);
    }
    setTicked(next);
  }

  return (
    <div className="flex flex-col gap-6">
      <WizardQuestion
        title={m.contribute_wizard_different_title({ name })}
        lead={m.contribute_wizard_different_lead()}
      />
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={m.contribute_wizard_step_different()}
      >
        {(Object.keys(WIZARD_DIFFERENCES) as WizardDifference[]).map((difference) => {
          const on = ticked.has(difference);
          return (
            <Toggle
              key={difference}
              variant="outline"
              pressed={on}
              onPressedChange={() => toggle(difference)}
              className="rounded-full px-4"
            >
              {differenceLabel(difference)}
            </Toggle>
          );
        })}
      </div>

      <Card className="gap-4 px-4">
        {ticked.size === 0 && (
          <p className="text-muted-foreground text-sm">{m.contribute_wizard_different_none()}</p>
        )}
        {ticked.has("language") && (
          <>
            <FieldRow
              label={m.contribute_field_language()}
              error={own.errorAt("printings[0].language")}
            >
              <SingleSelect
                value={printing.language}
                onChange={(value) => set("language", value)}
                options={languages.map((language) => language.code)}
                labels={labelMap(
                  languages.map((language) => ({ slug: language.code, label: language.name })),
                )}
                placeholder={m.contribute_placeholder_language()}
              />
            </FieldRow>
            <FieldRow
              label={m.contribute_field_printed_name()}
              hint={m.contribute_hint_printed_name()}
            >
              <Input
                value={printing.printedName}
                onChange={(e) => set("printedName", e.target.value)}
              />
            </FieldRow>
          </>
        )}
        {ticked.has("finish") && (
          <FieldRow label={m.contribute_field_finish()}>
            <SingleSelect
              value={printing.finish}
              onChange={(value) => set("finish", value)}
              options={orders.finishes}
              labels={labels.finishes}
              placeholder={m.contribute_placeholder_finish()}
            />
          </FieldRow>
        )}
        {ticked.has("artwork") && (
          <FieldRow label={m.contribute_field_art_variant()}>
            <SingleSelect
              value={printing.artVariant}
              onChange={(value) => set("artVariant", value)}
              options={orders.artVariants}
              labels={labels.artVariants}
              placeholder={m.contribute_placeholder_art_variant()}
            />
          </FieldRow>
        )}
        {ticked.has("markers") && (
          <FieldRow label={m.contribute_field_markers_labelled()}>
            <MultiSelectDropdown
              value={printing.markerSlugs}
              onChange={(value) => set("markerSlugs", value)}
              options={markers}
              placeholder={m.contribute_none()}
              searchPlaceholder={m.contribute_placeholder_markers_search()}
            />
          </FieldRow>
        )}
        {ticked.has("signed") && (
          <FieldRow label={m.contribute_field_signed()}>
            <Switch
              checked={printing.isSigned}
              onCheckedChange={(value) => set("isSigned", value)}
            />
          </FieldRow>
        )}
        {ticked.has("text") && (
          <>
            <CardTextInput
              label={m.contribute_field_rules_text()}
              value={printing.printedRulesText ?? ""}
              onChange={(value) => set("printedRulesText", value || null)}
              rows={3}
            />
            <CardTextInput
              label={m.contribute_field_effect_text()}
              value={printing.printedEffectText ?? ""}
              onChange={(value) => set("printedEffectText", value || null)}
            />
            <CardTextInput
              label={m.contribute_field_flavor_text()}
              variant="flavor"
              value={printing.flavorText ?? ""}
              onChange={(value) => set("flavorText", value || null)}
            />
          </>
        )}
        {showCode && (
          <FieldRow
            label={m.contribute_field_code()}
            hint={m.contribute_hint_code()}
            error={own.errorAt("printings[0].publicCode")}
          >
            <Input value={printing.publicCode ?? ""} onChange={(e) => setCode(e.target.value)} />
          </FieldRow>
        )}
      </Card>

      <WizardInvalidNotice show={own.submitted && own.errors.length > 0} />
      {tried && ticked.size === 0 && (
        <FieldError>{m.contribute_wizard_different_pick_one()}</FieldError>
      )}
      {tried && ticked.size > 0 && changed.size === 0 && (
        <FieldError>{m.contribute_wizard_different_unchanged()}</FieldError>
      )}
      <WizardNav
        onBack={() => wizard.goBack()}
        onNext={() => {
          setTried(true);
          if (changed.size > 0 && own.validate()) {
            wizard.goNext();
          }
        }}
      />
    </div>
  );
}
