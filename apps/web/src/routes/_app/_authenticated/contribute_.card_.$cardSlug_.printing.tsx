import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { NotFoundFallback } from "@/components/error-message";
import { loadContributeCardName } from "@/features/contribute/lib/contribute-card-head";
import { WIZARD_STEPS } from "@/features/contribute/lib/contribute-wizard-steps";
import { lenient } from "@/lib/lenient-param";
import { privateSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/_authenticated/contribute_/card_/$cardSlug_/printing")({
  validateSearch: z.object({ step: lenient(z.enum(WIZARD_STEPS)) }),
  loader: ({ context, params }) => loadContributeCardName(context.queryClient, params.cardSlug),
  head: ({ loaderData }) =>
    privateSeoHead(loaderData ? `Add a version of ${loaderData.cardName}` : "Add a version"),
  component: () => null,
  notFoundComponent: NotFoundFallback,
});
