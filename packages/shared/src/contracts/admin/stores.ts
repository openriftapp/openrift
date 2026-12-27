import { z } from "zod";

import { authedRoute } from "../_base.js";

/** Organizers can be private individuals, who may ask for their page or address to go. */
export const adminStoresContract = {
  updateVisibility: authedRoute
    .route({
      method: "PATCH",
      path: "/api/admin/v1/stores/{slug}",
      tags: ["Admin - Stores"],
      successStatus: 204,
    })
    .input(
      z.object({
        slug: z.string().min(1).max(100),
        isHidden: z.boolean().optional(),
        isAddressHidden: z.boolean().optional(),
      }),
    )
    .errors({ NOT_FOUND: { message: "Store not found" } }),
};
