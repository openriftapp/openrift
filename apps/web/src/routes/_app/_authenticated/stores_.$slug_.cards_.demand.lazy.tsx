import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreDemandPage } from "@/features/stores/components/store-demand-page";

export const Route = createLazyFileRoute("/_app/_authenticated/stores_/$slug_/cards_/demand")({
  component: StoreDemandRoute,
});

function StoreDemandRoute() {
  const { slug } = Route.useParams();
  return <StoreDemandPage key={slug} slug={slug} />;
}
