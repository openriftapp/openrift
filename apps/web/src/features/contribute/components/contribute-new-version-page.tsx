import { legendDisplayName } from "@openrift/shared/card-name";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, useNavigate } from "@tanstack/react-router";

import { cardDetailQueryOptions } from "@/features/cards/lib/card-detail-queries";
import {
  ContributeBackToCard,
  ContributeFormFrame,
} from "@/features/contribute/components/contribute-form-frame";
import { ContributeWizard } from "@/features/contribute/components/contribute-wizard";
import { useContributeWizard } from "@/features/contribute/hooks/use-contribute-wizard";
import { prefillForNewPrinting } from "@/features/contribute/lib/contribute-json";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/_authenticated/contribute_/card_/$cardSlug_/printing");

export function ContributeNewVersionPage() {
  const { cardSlug } = routeApi.useParams();
  const { step } = routeApi.useSearch();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(cardDetailQueryOptions(cardSlug));
  const setSlugById = new Map(data.sets.map((set) => [set.id, set.slug]));
  const setNameById = new Map(data.sets.map((set) => [set.id, set.name]));
  const wizard = useContributeWizard({
    mode: "new-version",
    initial: prefillForNewPrinting(data.card, setSlugById, setNameById),
    lockedSlug: cardSlug,
    step,
    onStep: (next, options) =>
      void navigate({
        to: "/contribute/card/$cardSlug/printing",
        params: { cardSlug },
        search: { step: next },
        replace: options?.replace,
      }),
  });

  return (
    <ContributeFormFrame
      title={m.contribute_wizard_new_version_title({ name: legendDisplayName(data.card) })}
      back={<ContributeBackToCard cardSlug={cardSlug} />}
    >
      <ContributeWizard wizard={wizard} detail={data} />
    </ContributeFormFrame>
  );
}
