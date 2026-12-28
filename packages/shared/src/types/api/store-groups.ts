import type { z } from "zod";

import type { storeGroupsResponseSchema } from "../../contracts/store-groups.js";

export type StoreGroupsResponse = z.infer<typeof storeGroupsResponseSchema>;
