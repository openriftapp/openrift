import { createFileRoute } from "@tanstack/react-router";

import { seoHead } from "@/lib/seo";
import { getSiteUrl } from "@/lib/site-config";

export const Route = createFileRoute("/_app/stores")({
  head: () =>
    seoHead({
      siteUrl: getSiteUrl(),
      title: "Stores",
      description:
        "Find a store that runs Riftbound events, with its address, upcoming events and past results.",
      path: "/stores",
    }),
});
