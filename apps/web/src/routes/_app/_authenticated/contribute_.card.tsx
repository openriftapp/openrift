import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { WIZARD_STEPS } from "@/features/contribute/lib/contribute-wizard-steps";
import { lenient } from "@/lib/lenient-param";
import { privateSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/_app/_authenticated/contribute_/card")({
  validateSearch: z.object({ step: lenient(z.enum(WIZARD_STEPS)) }),
  head: () => privateSeoHead("Add a card"),
});
