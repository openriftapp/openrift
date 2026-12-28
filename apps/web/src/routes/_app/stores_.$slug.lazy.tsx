import { createLazyFileRoute } from "@tanstack/react-router";

import { StorePage } from "@/features/stores/components/store-page";

export const Route = createLazyFileRoute("/_app/stores_/$slug")({
  component: StoreRoute,
});

function StoreRoute() {
  const { slug } = Route.useParams();
  return <StorePage slug={slug} />;
}
