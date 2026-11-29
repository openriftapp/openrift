import { createFileRoute, redirect } from "@tanstack/react-router";

import { AdminPending } from "@/features/admin/components/admin-route-components";
import { reviewCardsQueryOptions } from "@/features/catalog-workspace/lib/review-cards";
import { cardsRouteSearchSchema } from "@/features/catalog-workspace/lib/workspace-search";
import { adminSeoHead } from "@/lib/seo";

const CARDS_PATH = "/admin/workspace/cards";

export const Route = createFileRoute("/_app/_authenticated/admin/workspace/cards")({
  validateSearch: cardsRouteSearchSchema,
  beforeLoad: ({ search, location }) => {
    if (search.queue === "listings" && location.pathname.replace(/\/$/u, "") === CARDS_PATH) {
      throw redirect({
        to: "/admin/workspace/printings",
        search: { q: search.q, queue: "listings" },
      });
    }
  },
  loader: ({ context }) => {
    void Promise.allSettled([
      context.queryClient.query({ ...reviewCardsQueryOptions(), staleTime: "static" }),
    ]);
  },
  head: () => adminSeoHead("Cards"),
  pendingComponent: AdminPending,
});
