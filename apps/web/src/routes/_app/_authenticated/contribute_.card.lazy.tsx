import { createLazyFileRoute } from "@tanstack/react-router";

import { ContributeNewCardPage } from "@/features/contribute/components/contribute-new-card-page";

export const Route = createLazyFileRoute("/_app/_authenticated/contribute_/card")({
  component: ContributeNewCardPage,
});
