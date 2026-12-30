import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod/mini";

import { NotFoundFallback } from "@/components/error-message";
import { PagePending } from "@/components/page-pending";
import { catalogQueryOptions, ensureCatalogComplete } from "@/features/cards/lib/catalog-queries";
import { loadCollection } from "@/features/collections/lib/collection-load";
import { sessionQueryOptions } from "@/lib/auth-session";
import { requireFeature } from "@/lib/feature-flags";
import { lenient } from "@/lib/lenient-param";
import { privateSeoHead, seoHead } from "@/lib/seo";
import { notFoundOnSentinel } from "@/lib/server-fns/api-error";
import { getSiteUrl } from "@/lib/site-config";

const scanSearchSchema = z.object({
  /** The store whose sell list the cards go to. */
  store: lenient(z.string().check(z.minLength(1), z.maxLength(100))),
});

interface ScanLoaderData {
  served: true;
}

export const Route = createFileRoute("/_app/scan")({
  // false: the camera stream and the collection live queries exist only in the browser.
  ssr: false,
  staticData: { hideFooter: true },
  validateSearch: scanSearchSchema,
  loaderDeps: ({ search }) => ({ store: search.store }),
  beforeLoad: ({ context }) => requireFeature(context.queryClient, "scanner"),
  loader: async ({ context, deps }): Promise<ScanLoaderData> => {
    const loadStore = async (userId: string, slug: string) => {
      const { storeCardsQueryOptions } = await import("@/features/stores/lib/store-cards-queries");
      const { storePro } = await notFoundOnSentinel(
        context.queryClient.query({ ...storeCardsQueryOptions(userId, slug), staleTime: 0 }),
      );
      if (storePro.status === "free") {
        throw redirect({ to: "/stores/$slug/cards/edit", params: { slug } });
      }
    };
    const preloadCollections = async () => {
      const session = await context.queryClient.query({
        ...sessionQueryOptions(),
        staleTime: "static",
      });
      if (!session?.user) {
        return;
      }
      if (deps.store !== undefined) {
        await loadStore(session.user.id, deps.store);
      }
      const { getCollectionsCollection } =
        await import("@/features/collections/lib/collections-collection");
      await loadCollection(getCollectionsCollection(context.queryClient, session.user.id));
    };
    await Promise.all([
      context.queryClient.query({ ...catalogQueryOptions, staleTime: "static" }),
      preloadCollections(),
    ]);
    // The catalog's client fetch covers the user's languages first; the scanner
    // must match printings of ANY language, so pull the remaining ones now
    // (no-op when complete) without blocking the route transition on them.
    void ensureCatalogComplete(context.queryClient);
    return { served: true };
  },
  head: ({ loaderData }) =>
    (loaderData as ScanLoaderData | undefined)?.served
      ? seoHead({
          siteUrl: getSiteUrl(),
          title: "Scan cards",
          description:
            "Scan Riftbound cards with your phone or webcam. Cards are recognised on your device, and you can add them to a collection once you sign in.",
          path: "/scan",
          noIndex: true,
        })
      : privateSeoHead("Scan cards"),
  pendingComponent: () => (
    // Hidden where useScanLayout goes immersive, which drops the top bar.
    <PagePending
      width="capped"
      className="max-md:hidden [@media(orientation:landscape)_and_(max-height:600px)]:hidden"
    />
  ),
  notFoundComponent: NotFoundFallback,
});
