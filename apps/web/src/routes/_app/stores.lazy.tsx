import { createLazyFileRoute } from "@tanstack/react-router";

import { StoresIndexPage } from "@/features/stores/components/stores-index-page";

export const Route = createLazyFileRoute("/_app/stores")({
  component: StoresIndexPage,
});
