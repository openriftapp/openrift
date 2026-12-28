import { createLazyFileRoute } from "@tanstack/react-router";

import { AdminStorePage } from "@/features/admin/components/admin-store-page";

export const Route = createLazyFileRoute("/_app/_authenticated/admin/stores_/$slug")({
  component: AdminStoreRoute,
});

function AdminStoreRoute() {
  const { slug } = Route.useParams();
  return <AdminStorePage key={slug} slug={slug} />;
}
