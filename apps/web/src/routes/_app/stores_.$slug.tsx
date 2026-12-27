import type { StoreResponse } from "@openrift/shared/types/api/store";
import { createFileRoute, redirect } from "@tanstack/react-router";

import { NotFoundFallback } from "@/components/error-message";
import { RoutePending } from "@/components/route-pending";
import { storeQueryOptions } from "@/features/stores/lib/store-queries";
import { initQueryOptions } from "@/lib/init-queries";
import { seoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";
import { getSiteUrl } from "@/lib/site-config";

interface StoreHeadData {
  store: Pick<StoreResponse, "name" | "city">;
  listsEvents: boolean;
}

export const Route = createFileRoute("/_app/stores_/$slug")({
  head: ({ loaderData, params }) => {
    const siteUrl = getSiteUrl();
    const path = `/stores/${params.slug}`;
    const data = loaderData as StoreHeadData | undefined;
    if (!data) {
      return seoHead({ siteUrl, title: "Store", path, unlisted: true });
    }
    const { name, city } = data.store;
    const place = city === null || name.includes(city) ? name : `${name}, ${city}`;
    return seoHead({
      siteUrl,
      title: place,
      description: `Riftbound events at ${place}: upcoming events, past results and a calendar to subscribe to.`,
      path,
      unlisted: !data.listsEvents,
    });
  },
  // Returns only what head reads: loader data is dehydrated beside the query cache.
  loader: async ({ context, params }): Promise<StoreHeadData> => {
    const [, detail] = await notFoundOnSentinel(
      Promise.all([
        context.queryClient.query({ ...initQueryOptions, staleTime: "static" }),
        context.queryClient.query({ ...storeQueryOptions(params.slug), staleTime: "static" }),
      ]),
    );
    const { slug, name, city } = detail.store;
    if (slug !== params.slug) {
      throw redirect({ to: "/stores/$slug", params: { slug }, replace: true, statusCode: 301 });
    }
    return { store: { name, city }, listsEvents: detail.upcoming.length + detail.past.total > 0 };
  },
  pendingComponent: StorePending,
  notFoundComponent: NotFoundFallback,
});

function StorePending() {
  return <RoutePending className="py-4" bodyClassName="h-96" />;
}
