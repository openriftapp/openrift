import { getRouteApi, useNavigate } from "@tanstack/react-router";

import { ContributeFormFrame } from "@/features/contribute/components/contribute-form-frame";
import { ContributeWizard } from "@/features/contribute/components/contribute-wizard";
import { useContributeWizard } from "@/features/contribute/hooks/use-contribute-wizard";
import { emptyFormState } from "@/features/contribute/lib/contribute-json";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/_app/_authenticated/contribute_/card");

export function ContributeNewCardPage() {
  const { step } = routeApi.useSearch();
  const navigate = useNavigate();
  const wizard = useContributeWizard({
    mode: "new-card",
    initial: emptyFormState(),
    step,
    onStep: (next, options) =>
      void navigate({ to: "/contribute/card", search: { step: next }, replace: options?.replace }),
  });

  return (
    <ContributeFormFrame title={m.contribute_wizard_new_card_title()}>
      <ContributeWizard wizard={wizard} />
    </ContributeFormFrame>
  );
}
