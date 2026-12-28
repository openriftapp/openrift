import { createFileRoute } from "@tanstack/react-router";

import { AdminPending } from "@/features/admin/components/admin-route-components";
import { adminStoreClaimsQueryOptions } from "@/features/stores/lib/store-management-queries";
import { adminSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/_authenticated/admin/store-claims")({
  head: () => adminSeoHead("Store claims"),
  loader: ({ context }) =>
    context.queryClient.query({ ...adminStoreClaimsQueryOptions, staleTime: "static" }),
  pendingComponent: AdminPending,
});
