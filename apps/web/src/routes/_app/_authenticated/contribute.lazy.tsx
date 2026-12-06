import { createLazyFileRoute } from "@tanstack/react-router";

import { ContributeStartPage } from "@/features/contribute/components/contribute-start-page";

export const Route = createLazyFileRoute("/_app/_authenticated/contribute")({
  component: ContributeStartPage,
});
