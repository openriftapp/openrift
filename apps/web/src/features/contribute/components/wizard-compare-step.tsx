import { legendDisplayName } from "@openrift/shared/card-name";
import type { Printing } from "@openrift/shared/types/catalog";
import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { EnrichedCardDetail } from "@/features/cards/lib/card-detail-queries";
import { ContributeVersionGrid } from "@/features/contribute/components/contribute-version-grid";
import { WizardQuestion } from "@/features/contribute/components/wizard-parts";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import type { ContributeFormState } from "@/features/contribute/lib/contribute-json";
import { prefillForNewPrinting, prefillFromCard } from "@/features/contribute/lib/contribute-json";
import { m } from "@/paraglide/messages.js";

/** The card's own sides, once each, in catalog order. */
function sidesOfCard(detail: EnrichedCardDetail): Printing[] {
  const seen = new Set<string>();
  return detail.printings.filter((printing) => {
    if (seen.has(printing.faceId)) {
      return false;
    }
    seen.add(printing.faceId);
    return true;
  });
}

function sideForm(detail: EnrichedCardDetail, printing: Printing): ContributeFormState {
  const setSlugById = new Map(detail.sets.map((set) => [set.id, set.slug]));
  const setNameById = new Map(detail.sets.map((set) => [set.id, set.name]));
  const state = prefillFromCard(detail.card, [printing], setSlugById, setNameById);
  // Distribution channels stay with the listed version.
  return {
    ...state,
    printings: state.printings.map((side) => ({
      ...side,
      printingId: null,
      distributionChannelSlugs: [],
    })),
  };
}

export function WizardCompareStep({
  wizard,
  detail,
}: {
  wizard: ContributeWizardApi;
  detail: EnrichedCardDetail;
}) {
  const sides = sidesOfCard(detail);
  const [selected, setSelected] = useState<string | null>(wizard.matchedFaceId);
  const chosen = sides.find((side) => side.faceId === selected);
  const name = legendDisplayName(detail.card);

  function startDifferent() {
    const closest = chosen ?? sides[0];
    if (closest === undefined) {
      const setSlugById = new Map(detail.sets.map((set) => [set.id, set.slug]));
      const setNameById = new Map(detail.sets.map((set) => [set.id, set.name]));
      wizard.startFrom(prefillForNewPrinting(detail.card, setSlugById, setNameById), "", true);
      return;
    }
    wizard.startFrom(sideForm(detail, closest), closest.faceId, true);
  }

  return (
    <div className="flex flex-col gap-6">
      <WizardQuestion
        title={m.contribute_wizard_compare_title({ name })}
        lead={m.contribute_wizard_compare_lead()}
      />
      <ContributeVersionGrid
        printings={sides}
        keyOf={(side) => side.faceId}
        selectedKey={selected}
        onPick={(side) => setSelected(side.faceId)}
        sideOnly
      />
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="outline" onClick={startDifferent}>
          {m.contribute_wizard_compare_different()}
        </Button>
        <Button
          type="button"
          disabled={chosen === undefined}
          onClick={() => {
            if (chosen !== undefined) {
              wizard.startFrom(sideForm(detail, chosen), chosen.faceId, false);
            }
          }}
        >
          <CheckIcon className="size-4" />
          {m.contribute_wizard_compare_match()}
        </Button>
      </div>
    </div>
  );
}
