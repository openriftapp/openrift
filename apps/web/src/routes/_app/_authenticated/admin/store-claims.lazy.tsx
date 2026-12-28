import { createLazyFileRoute } from "@tanstack/react-router";

import { AdminStoreClaimsPage } from "@/features/admin/components/admin-store-claims-page";

export const Route = createLazyFileRoute("/_app/_authenticated/admin/store-claims")({
  component: AdminStoreClaimsPage,
});
