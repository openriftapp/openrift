import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreEditPage } from "@/features/stores/components/store-edit-page";

export const Route = createLazyFileRoute("/_app/_authenticated/stores_/$slug_/edit")({
  component: StoreEditRoute,
});

function StoreEditRoute() {
  const { slug } = Route.useParams();
  return <StoreEditPage key={slug} slug={slug} />;
}
