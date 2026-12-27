import type { Kysely } from "kysely";

import type { Database } from "../../db/tables.js";
import { storePagesRepo } from "./repositories/store-pages.js";
import { storesRepo } from "./repositories/stores.js";

export interface StoresRepos {
  stores: ReturnType<typeof storesRepo>;
  storePages: ReturnType<typeof storePagesRepo>;
}

export function createStoresRepos(db: Kysely<Database>): StoresRepos {
  return { stores: storesRepo(db), storePages: storePagesRepo(db) };
}
