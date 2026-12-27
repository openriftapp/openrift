import type { Kysely } from "kysely";

import type { Database } from "../../db/tables.js";
import { storesRepo } from "./repositories/stores.js";

export interface StoresRepos {
  stores: ReturnType<typeof storesRepo>;
}

export function createStoresRepos(db: Kysely<Database>): StoresRepos {
  return { stores: storesRepo(db) };
}
