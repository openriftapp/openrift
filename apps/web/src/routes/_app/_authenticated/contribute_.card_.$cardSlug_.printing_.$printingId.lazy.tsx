import { createLazyFileRoute } from "@tanstack/react-router";

import { ContributeVersionPage } from "@/features/contribute/components/contribute-version-page";

export const Route = createLazyFileRoute(
  "/_app/_authenticated/contribute_/card_/$cardSlug_/printing_/$printingId",
)({
  component: ContributeVersionPage,
});
