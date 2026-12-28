import type { Kysely } from "kysely";

import type { Database } from "../../db/tables.js";
import { bindEmailDeps } from "../../email.js";
import type { EmailDeps } from "../../email.js";
import { storeAccountsRepo } from "./repositories/store-accounts.js";
import { storeAdminRepo } from "./repositories/store-admin.js";
import { storeClaimsRepo } from "./repositories/store-claims.js";
import { storePagesRepo } from "./repositories/store-pages.js";
import { storeProfilesRepo } from "./repositories/store-profiles.js";
import { storesRepo } from "./repositories/stores.js";
import {
  notifyAdminsOfStoreClaim,
  sendStoreClaimOutcome,
  sendStoreConfirmation,
} from "./services/store-claim-notifications.js";

export interface StoresRepos {
  stores: ReturnType<typeof storesRepo>;
  storeAccounts: ReturnType<typeof storeAccountsRepo>;
  storeAdmin: ReturnType<typeof storeAdminRepo>;
  storeClaims: ReturnType<typeof storeClaimsRepo>;
  storePages: ReturnType<typeof storePagesRepo>;
  storeProfiles: ReturnType<typeof storeProfilesRepo>;
}

export interface StoresServices {
  notifyAdminsOfStoreClaim: typeof notifyAdminsOfStoreClaim;
  sendStoreClaimOutcome: typeof sendStoreClaimOutcome;
  sendStoreConfirmation: typeof sendStoreConfirmation;
}

export function createStoresRepos(db: Kysely<Database>): StoresRepos {
  return {
    stores: storesRepo(db),
    storeAccounts: storeAccountsRepo(db),
    storeAdmin: storeAdminRepo(db),
    storeClaims: storeClaimsRepo(db),
    storePages: storePagesRepo(db),
    storeProfiles: storeProfilesRepo(db),
  };
}

export function createStoresServices(emailDeps?: EmailDeps): StoresServices {
  return {
    notifyAdminsOfStoreClaim: bindEmailDeps(notifyAdminsOfStoreClaim, emailDeps),
    sendStoreClaimOutcome: bindEmailDeps(sendStoreClaimOutcome, emailDeps),
    sendStoreConfirmation: (message) => sendStoreConfirmation(message, emailDeps),
  };
}
