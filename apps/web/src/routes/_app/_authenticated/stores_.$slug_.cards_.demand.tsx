import { createFileRoute } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { storeCardsQueryOptions } from "@/features/stores/lib/store-cards-queries";
import { initQueryOptions } from "@/lib/init-queries";
import { privateSeoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";

export const Route = createFileRoute("/_app/_authenticated/stores_/$slug_/cards_/demand")({
  ssr: "data-only",
  head: () => privateSeoHead("Wanted and offered"),
  loader: async ({ context, params }) => {
    await notFoundOnSentinel(
      Promise.all([
        context.queryClient.query({ ...initQueryOptions, staleTime: "static" }),
        context.queryClient.query({
          ...storeCardsQueryOptions(context.userId, params.slug),
          staleTime: 0,
        }),
      ]),
    );
  },
  notFoundComponent: NotFoundFallback,
});
