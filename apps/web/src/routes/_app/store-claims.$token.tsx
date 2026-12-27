import { createFileRoute } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { claimConfirmationQueryOptions } from "@/features/stores/lib/store-management-queries";
import { privateSeoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";

export const Route = createFileRoute("/_app/store-claims/$token")({
  head: () => privateSeoHead("Store claim"),
  loader: async ({ context, params }) => {
    await notFoundOnSentinel(
      context.queryClient.query({
        ...claimConfirmationQueryOptions(params.token),
        staleTime: "static",
      }),
    );
  },
  notFoundComponent: NotFoundFallback,
});
