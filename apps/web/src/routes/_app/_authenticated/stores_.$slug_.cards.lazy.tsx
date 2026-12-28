import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreCardsPage } from "@/features/stores/components/store-cards-page";

export const Route = createLazyFileRoute("/_app/_authenticated/stores_/$slug_/cards")({
  component: StoreCardsRoute,
});

function StoreCardsRoute() {
  const { slug } = Route.useParams();
  return <StoreCardsPage key={slug} slug={slug} />;
}
