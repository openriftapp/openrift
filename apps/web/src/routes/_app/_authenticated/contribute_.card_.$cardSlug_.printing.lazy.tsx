import { createLazyFileRoute } from "@tanstack/react-router";

import { ContributeNewVersionPage } from "@/features/contribute/components/contribute-new-version-page";

export const Route = createLazyFileRoute(
  "/_app/_authenticated/contribute_/card_/$cardSlug_/printing",
)({
  component: ContributeNewVersionPage,
});
