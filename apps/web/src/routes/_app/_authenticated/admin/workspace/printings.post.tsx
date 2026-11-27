import { createFileRoute } from "@tanstack/react-router";

import { AdminPending } from "@/features/admin/components/admin-route-components";
import { adminDistributionChannelsQueryOptions } from "@/features/admin/lib/distribution-channels-queries";
import { adminMarkersQueryOptions } from "@/features/admin/lib/markers-queries";
import { deskPrintingQueryOptions } from "@/features/admin/lib/printing-desk-queries";
import { validatePostComposerSearch } from "@/features/admin/lib/printing-post-search";
import { decodePostSlides } from "@/features/admin/lib/printing-post-slides";
import { initQueryOptions } from "@/lib/init-queries";
import { adminSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/_authenticated/admin/workspace/printings/post")({
  head: () => adminSeoHead("Make a post"),
  validateSearch: validatePostComposerSearch,
  loaderDeps: ({ search }) => ({ slides: search.slides }),
  loader: async ({ context, deps }) => {
    const printingIds = [
      ...new Set(decodePostSlides(deps.slides).map((slide) => slide.printingId)),
    ];
    await Promise.all([
      ...printingIds.map((printingId) =>
        context.queryClient.query({
          ...deskPrintingQueryOptions(printingId),
          staleTime: "static",
        }),
      ),
      context.queryClient.query({
        ...adminDistributionChannelsQueryOptions,
        staleTime: "static",
      }),
      context.queryClient.query({ ...adminMarkersQueryOptions, staleTime: "static" }),
      context.queryClient.query({ ...initQueryOptions, staleTime: "static" }),
    ]);
  },
  pendingComponent: AdminPending,
});
