import { collectionShareDescription, collectionShareTitle } from "@openrift/shared/share-titles";
import type { PublicCollectionDetailResponse } from "@openrift/shared/types/api/collection";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";

import { LinkGoneState } from "@/components/link-gone-state";
import { RoutePending } from "@/components/route-pending";
import { buttonVariants } from "@/components/ui/button";
import { cleanedSearchForRedirect, filterSearchSchema } from "@/features/cards/lib/search-schemas";
import { publicCollectionQueryOptions } from "@/features/collections/lib/collections-queries";
import { seoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";
import { collectionShareImageUrl, shareImageVersion } from "@/lib/share-image";
import { getSiteUrl } from "@/lib/site-config";
import { m } from "@/paraglide/messages.js";

interface SharedCollectionHeadData {
  collection: Pick<
    PublicCollectionDetailResponse["collection"],
    "name" | "description" | "updatedAt" | "copyCount"
  >;
  owner: Pick<PublicCollectionDetailResponse["owner"], "displayName">;
}

export const Route = createFileRoute("/_app/collections_/share/$token")({
  validateSearch: filterSearchSchema,
  beforeLoad: ({ search, location, params }) => {
    const cleaned = cleanedSearchForRedirect(filterSearchSchema, search, location.searchStr, {
      legacySearchToQ: true,
    });
    if (cleaned) {
      throw redirect({ to: "/collections/share/$token", params, search: cleaned, replace: true });
    }
  },
  head: ({ loaderData, params }) => {
    const siteUrl = getSiteUrl();
    const path = `/collections/share/${params.token}`;
    const data = loaderData as SharedCollectionHeadData | undefined;
    if (!data) {
      return seoHead({ siteUrl, title: "Shared collection", path, unlisted: true });
    }
    const { collection, owner } = data;
    const title = collectionShareTitle(collection.name);
    const description = collection.description ?? collectionShareDescription(owner.displayName);
    // Copies changing does not bump collections.updatedAt, so fold copyCount
    // into the version to bust the immutably-cached og:image on add/remove.
    const version = `${shareImageVersion(collection.updatedAt)}-${collection.copyCount}`;
    const ogImage = collectionShareImageUrl(siteUrl, params.token, version);
    return seoHead({ siteUrl, title, description, path, ogImage, oembed: true, unlisted: true });
  },
  // Returns only what head reads: loader data is dehydrated beside the query
  // cache, and returning the whole response would ship it twice.
  loader: async ({ context, params }): Promise<SharedCollectionHeadData> => {
    const data = await notFoundOnSentinel(
      context.queryClient.query({
        ...publicCollectionQueryOptions(params.token),
        staleTime: "static",
      }),
    );
    const { name, description, updatedAt, copyCount } = data.collection;
    return {
      collection: { name, description, updatedAt, copyCount },
      owner: { displayName: data.owner.displayName },
    };
  },
  pendingComponent: SharedCollectionPending,
  notFoundComponent: () => (
    <LinkGoneState
      title={m.common_share_gone_title()}
      description={m.collections_share_gone_description()}
      action={
        <Link to="/cards" className={buttonVariants()}>
          {m.common_browse_cards()}
        </Link>
      }
    />
  ),
});

function SharedCollectionPending() {
  return <RoutePending className="py-4" bodyClassName="h-96" />;
}
