import { createFileRoute } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { storeQueryOptions } from "@/features/stores/lib/store-queries";
import { initQueryOptions } from "@/lib/init-queries";
import { seoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";
import { getSiteUrl } from "@/lib/site-config";

/** The lists themselves load in the browser: this page may be cached for everyone. */
export const Route = createFileRoute("/_app/stores_/$slug_/cards")({
  head: ({ params }) =>
    seoHead({
      siteUrl: getSiteUrl(),
      title: "Buying and selling",
      path: `/stores/${params.slug}/cards`,
      unlisted: true,
    }),
  loader: async ({ context, params }) => {
    await notFoundOnSentinel(
      Promise.all([
        context.queryClient.query({ ...initQueryOptions, staleTime: "static" }),
        context.queryClient.query({ ...storeQueryOptions(params.slug), staleTime: "static" }),
      ]),
    );
  },
  notFoundComponent: NotFoundFallback,
});
