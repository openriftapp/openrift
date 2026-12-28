import { createFileRoute } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { AdminPending } from "@/features/admin/components/admin-route-components";
import { adminStoreDetailQueryOptions } from "@/features/admin/lib/admin-stores-queries";
import { adminSeoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";

export const Route = createFileRoute("/_app/_authenticated/admin/stores_/$slug")({
  head: () => adminSeoHead("Store"),
  loader: async ({ context, params }) => {
    await notFoundOnSentinel(
      context.queryClient.query({
        ...adminStoreDetailQueryOptions(params.slug),
        staleTime: 0,
      }),
    );
  },
  pendingComponent: AdminPending,
  notFoundComponent: NotFoundFallback,
});
