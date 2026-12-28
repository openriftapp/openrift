import { createLazyFileRoute } from "@tanstack/react-router";

import { AdminStoresPage } from "@/features/admin/components/admin-stores-page";

export const Route = createLazyFileRoute("/_app/_authenticated/admin/stores")({
  component: AdminStoresPage,
});
