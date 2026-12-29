import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreCardsEditPage } from "@/features/stores/components/store-cards-edit-page";

export const Route = createLazyFileRoute("/_app/_authenticated/stores_/$slug_/cards_/edit")({
  component: StoreCardsRoute,
});

function StoreCardsRoute() {
  const { slug } = Route.useParams();
  return <StoreCardsEditPage key={slug} slug={slug} />;
}
