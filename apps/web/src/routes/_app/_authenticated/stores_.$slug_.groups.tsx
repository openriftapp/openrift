import { createFileRoute } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { storeGroupsQueryOptions } from "@/features/stores/lib/store-groups-queries";
import { privateSeoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";

export const Route = createFileRoute("/_app/_authenticated/stores_/$slug_/groups")({
  ssr: "data-only",
  head: () => privateSeoHead("Store groups"),
  loader: async ({ context, params }) => {
    await notFoundOnSentinel(
      context.queryClient.query({
        ...storeGroupsQueryOptions(context.userId, params.slug),
        staleTime: 0,
      }),
    );
  },
  notFoundComponent: NotFoundFallback,
});
