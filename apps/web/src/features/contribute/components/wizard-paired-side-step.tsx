import { legendDisplayName } from "@openrift/shared/card-name";
import { enumLabel } from "@openrift/shared/enum-label";
import { matchesTextQuery } from "@openrift/shared/search-fold";
import { WellKnown } from "@openrift/shared/well-known";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import { RadioOptionRow } from "@/components/ui/radio-option-row";
import { useCatalogOnDemand } from "@/features/cards/hooks/use-cards";
import type { EnrichedCardDetail } from "@/features/cards/lib/card-detail-queries";
import { FieldFocusProvider } from "@/features/contribute/components/contribute-field-focus";
import {
  ContributeFormFields,
  useFieldReveal,
} from "@/features/contribute/components/contribute-form";
import {
  WizardInvalidNotice,
  WizardNav,
  WizardQuestion,
} from "@/features/contribute/components/wizard-parts";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import type { PairableSide } from "@/features/contribute/lib/contribute-paired-side";
import { pairableSides, sharesCode } from "@/features/contribute/lib/contribute-paired-side";
import { useEnumOrders } from "@/hooks/use-enums";
import { useHydrated } from "@/hooks/use-hydrated";
import { m } from "@/paraglide/messages.js";

const FILTER_FROM = 12;
const NEW_SIDE = "new";

export function WizardPairedSideStep({
  wizard,
  detail,
}: {
  wizard: ContributeWizardApi;
  detail?: EnrichedCardDetail;
}) {
  const { own, paired, pairedSide } = wizard;
  const { labels } = useEnumOrders();
  const hydrated = useHydrated();
  const { catalog } = useCatalogOnDemand(hydrated);
  const [query, setQuery] = useState("");
  const [tried, setTried] = useState(false);
  const [another, setAnother] = useState(
    pairedSide?.kind === "existing" || pairedSide?.kind === "new",
  );
  const side = own.form.printings[0];
  const name = legendDisplayName(own.form.card);
  const isToken = own.form.card.superTypes.includes(WellKnown.superType.TOKEN);
  const options =
    catalog === undefined || side === undefined
      ? []
      : pairableSides(catalog.allPrintings, catalog.cardsById, {
          setSlug: side.setId,
          language: side.language,
          publicCode: side.publicCode,
          tokensOnly: isToken,
        });
  const shown = options.filter(
    (option) =>
      query.trim() === "" || matchesTextQuery(query, [option.cardName, option.publicCode]),
  );
  const sharedCodes = new Set(
    [...Map.groupBy(options, (option) => option.publicCode)]
      .filter(([, sameCode]) => sameCode.length > 1)
      .map(([code]) => code),
  );
  const knownPairedFaceId =
    pairedSide?.kind === "existing"
      ? pairedSide.faceId
      : pairedSide?.kind === "none" && !another
        ? null
        : undefined;
  const pairedPrinting =
    knownPairedFaceId !== undefined && wizard.matchedFaceId !== null
      ? detail?.printings.find(
          (printing) =>
            printing.faceId === wizard.matchedFaceId &&
            (printing.pairedSide?.faceId ?? null) === knownPairedFaceId,
        )
      : undefined;

  function optionLabel(option: PairableSide): string {
    return sharedCodes.has(option.publicCode)
      ? m.contribute_other_side_option_finish({
          name: option.cardName,
          code: option.publicCode,
          finish: enumLabel(labels.finishes, option.finish),
        })
      : m.contribute_other_side_option({ name: option.cardName, code: option.publicCode });
  }

  const codeClash =
    pairedSide?.kind === "new" &&
    sharesCode(side?.publicCode ?? null, paired.form.printings[0]?.publicCode ?? null);

  function next() {
    setTried(true);
    if (pairedSide?.kind === "new" && (!paired.validate() || codeClash)) {
      return;
    }
    wizard.goNext();
  }

  return (
    <div className="flex flex-col gap-6">
      <WizardQuestion
        title={m.contribute_wizard_other_side_title()}
        lead={m.contribute_wizard_other_side_lead({ name })}
      />
      <RadioGroup
        aria-label={m.contribute_wizard_other_side_title()}
        value={another ? "another" : pairedSide?.kind === "none" ? "none" : ""}
        onValueChange={(value) => {
          if (value === "none") {
            setAnother(false);
            wizard.choosePairedSide({ kind: "none" });
          } else {
            setAnother(true);
          }
        }}
        className="flex flex-col gap-1"
      >
        <RadioOptionRow
          value="none"
          title={m.contribute_wizard_other_side_none()}
          description={m.contribute_wizard_other_side_none_detail()}
        />
        <RadioOptionRow
          value="another"
          title={m.contribute_wizard_other_side_another()}
          description={m.contribute_wizard_other_side_another_detail()}
        />
      </RadioGroup>

      {another && (
        <div className="flex flex-col gap-3">
          {options.length > FILTER_FROM && (
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={m.contribute_wizard_other_side_filter()}
              aria-label={m.contribute_wizard_other_side_filter()}
            />
          )}
          <RadioGroup
            aria-label={m.contribute_wizard_other_side_another()}
            value={
              pairedSide?.kind === "existing"
                ? pairedSide.faceId
                : pairedSide?.kind === "new"
                  ? NEW_SIDE
                  : ""
            }
            onValueChange={(value) => {
              const option = options.find((entry) => entry.faceId === value);
              if (option === undefined) {
                wizard.choosePairedSide({ kind: "new" });
                return;
              }
              wizard.choosePairedSide({
                kind: "existing",
                faceId: option.faceId,
                cardName: option.cardName,
                publicCode: option.publicCode,
                hasImage:
                  catalog?.allPrintings.some(
                    (printing) => printing.faceId === option.faceId && printing.images.length > 0,
                  ) ?? false,
              });
            }}
            className="grid gap-1 sm:grid-cols-2"
          >
            {shown.map((option) => (
              <RadioOptionRow
                key={option.faceId}
                value={option.faceId}
                title={optionLabel(option)}
              />
            ))}
            <RadioOptionRow
              value={NEW_SIDE}
              title={m.contribute_wizard_other_side_new()}
              description={m.contribute_wizard_other_side_new_detail()}
            />
          </RadioGroup>
        </div>
      )}

      {pairedPrinting !== undefined && detail !== undefined && (
        <Alert>
          <AlertDescription>
            {m.contribute_wizard_other_side_known()}{" "}
            <Link
              to="/contribute/card/$cardSlug/printing/$printingId"
              params={{ cardSlug: detail.card.slug, printingId: pairedPrinting.printingId }}
            >
              {m.contribute_wizard_other_side_known_link()}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {pairedSide?.kind === "new" && <DescribePairedSide wizard={wizard} />}
      {tried && codeClash && <FieldError>{m.contribute_wizard_other_side_same_code()}</FieldError>}

      <WizardNav
        onBack={() => wizard.goBack()}
        onNext={next}
        nextDisabled={
          pairedSide === null ||
          (another && pairedSide.kind === "none") ||
          pairedPrinting !== undefined
        }
      />
    </div>
  );
}

function DescribePairedSide({ wizard }: { wizard: ContributeWizardApi }) {
  const { paired } = wizard;
  const reveal = useFieldReveal(paired);
  // A card the catalog has fills in only the card; the side keeps what it shares with the submission's side.
  const contribute = {
    ...paired,
    prefillFromExisting: (state: { slug: string; card: typeof paired.form.card }) =>
      paired.prefillFromExisting({ ...paired.form, slug: state.slug, card: state.card }),
  };
  return (
    <FieldFocusProvider value={reveal.focus}>
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground text-sm">
          {m.contribute_wizard_other_side_inherits({
            name: legendDisplayName(wizard.own.form.card),
          })}
        </p>
        <ContributeFormFields contribute={contribute} reveal={reveal} scope="paired-side" />
        <WizardInvalidNotice show={paired.submitted && paired.errors.length > 0} />
      </div>
    </FieldFocusProvider>
  );
}
