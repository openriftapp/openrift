import { createLazyFileRoute } from "@tanstack/react-router";

import { StoreGroupsPage } from "@/features/stores/components/store-groups-page";

export const Route = createLazyFileRoute("/_app/_authenticated/stores_/$slug_/groups")({
  component: StoreGroupsRoute,
});

function StoreGroupsRoute() {
  const { slug } = Route.useParams();
  return <StoreGroupsPage key={slug} slug={slug} />;
}
