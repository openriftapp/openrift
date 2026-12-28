import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { AdminPending } from "@/features/admin/components/admin-route-components";
import { ADMIN_STORE_FILTERS } from "@/features/admin/lib/admin-search-values";
import { lenient } from "@/lib/lenient-param";
import { adminSeoHead } from "@/lib/seo";

const searchSchema = z.object({
  q: lenient(z.string()),
  filter: lenient(z.enum(ADMIN_STORE_FILTERS)),
});

export const Route = createFileRoute("/_app/_authenticated/admin/stores")({
  validateSearch: searchSchema,
  head: () => adminSeoHead("Stores"),
  pendingComponent: AdminPending,
});
