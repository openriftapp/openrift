import { createLazyFileRoute } from "@tanstack/react-router";

import { ContributeVersionPickerPage } from "@/features/contribute/components/contribute-version-picker-page";

export const Route = createLazyFileRoute("/_app/_authenticated/contribute_/card_/$cardSlug")({
  component: ContributeVersionPickerPage,
});
