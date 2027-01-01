import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreRequestsPage } from "@/features/stores/components/store-requests-page";

export const Route = createLazyFileRoute("/_app/_authenticated/stores_/$slug_/cards_/requests")({
  component: StoreRequestsRoute,
});

function StoreRequestsRoute() {
  const { slug } = Route.useParams();
  return <StoreRequestsPage key={slug} slug={slug} />;
}
