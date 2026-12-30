import { formatDay } from "@openrift/shared/format-date";
import type { StorePro } from "@openrift/shared/store-pro";
import { STORE_PRO_START_SETTING, storeProOf } from "@openrift/shared/store-pro";

import type { Repos } from "../../../deps.js";
import type { StorePageRow } from "../repositories/store-pages.js";

/** What the store may use today; the day changes at midnight UTC. */
export async function loadStorePro(
  repos: Repos,
  store: Pick<StorePageRow, "managedSince" | "proPaidUntil">,
): Promise<StorePro> {
  const now = new Date();
  return storeProOf({
    startsOn: await repos.siteSettings.getValue(STORE_PRO_START_SETTING),
    managedSince: formatDay(store.managedSince ?? now),
    paidUntil: store.proPaidUntil,
    today: formatDay(now),
  });
}
