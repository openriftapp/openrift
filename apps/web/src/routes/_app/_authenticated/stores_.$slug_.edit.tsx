import { createFileRoute } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { storeEditQueryOptions } from "@/features/stores/lib/store-management-queries";
import { privateSeoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";

export const Route = createFileRoute("/_app/_authenticated/stores_/$slug_/edit")({
  ssr: "data-only",
  head: () => privateSeoHead("Edit store page"),
  // The form starts from these values, so another manager's save must be in them: no
  // hover preload and no cached visit may stand in for the fetch.
  preloadStaleTime: 0,
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ context, params }) => {
      await notFoundOnSentinel(
        context.queryClient.query({
          ...storeEditQueryOptions(context.userId, params.slug),
          staleTime: 0,
        }),
      );
    },
  },
  notFoundComponent: NotFoundFallback,
});
