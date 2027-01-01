import type { Kysely } from "kysely";

import type { Database } from "../../db/tables.js";
import { bindEmailDeps } from "../../email.js";
import type { EmailDeps } from "../../email.js";
import { storeAccountsRepo } from "./repositories/store-accounts.js";
import { storeAdminRepo } from "./repositories/store-admin.js";
import { storeClaimsRepo } from "./repositories/store-claims.js";
import { storeGroupsRepo } from "./repositories/store-groups.js";
import { storeListSyncRepo } from "./repositories/store-list-sync.js";
import { storePagesRepo } from "./repositories/store-pages.js";
import { storeProfilesRepo } from "./repositories/store-profiles.js";
import { storeRequestsRepo } from "./repositories/store-requests.js";
import { storeUsageRepo } from "./repositories/store-usage.js";
import { storesRepo } from "./repositories/stores.js";
import {
  notifyAdminsOfStoreClaim,
  notifyStoreOfGroupOffer,
  sendStoreClaimOutcome,
  sendStoreConfirmation,
} from "./services/store-claim-notifications.js";
import { sendStoreRequest } from "./services/store-requests.js";

export interface StoresRepos {
  stores: ReturnType<typeof storesRepo>;
  storeAccounts: ReturnType<typeof storeAccountsRepo>;
  storeListSync: ReturnType<typeof storeListSyncRepo>;
  storeAdmin: ReturnType<typeof storeAdminRepo>;
  storeClaims: ReturnType<typeof storeClaimsRepo>;
  storeGroups: ReturnType<typeof storeGroupsRepo>;
  storePages: ReturnType<typeof storePagesRepo>;
  storeProfiles: ReturnType<typeof storeProfilesRepo>;
  storeRequests: ReturnType<typeof storeRequestsRepo>;
  storeUsage: ReturnType<typeof storeUsageRepo>;
}

export interface StoresServices {
  notifyAdminsOfStoreClaim: typeof notifyAdminsOfStoreClaim;
  notifyStoreOfGroupOffer: typeof notifyStoreOfGroupOffer;
  sendStoreClaimOutcome: typeof sendStoreClaimOutcome;
  sendStoreConfirmation: typeof sendStoreConfirmation;
  sendStoreRequest: typeof sendStoreRequest;
}

export function createStoresRepos(db: Kysely<Database>): StoresRepos {
  return {
    stores: storesRepo(db),
    storeAccounts: storeAccountsRepo(db),
    storeListSync: storeListSyncRepo(db),
    storeAdmin: storeAdminRepo(db),
    storeClaims: storeClaimsRepo(db),
    storeGroups: storeGroupsRepo(db),
    storePages: storePagesRepo(db),
    storeProfiles: storeProfilesRepo(db),
    storeRequests: storeRequestsRepo(db),
    storeUsage: storeUsageRepo(db),
  };
}

export function createStoresServices(emailDeps?: EmailDeps): StoresServices {
  return {
    notifyAdminsOfStoreClaim: bindEmailDeps(notifyAdminsOfStoreClaim, emailDeps),
    notifyStoreOfGroupOffer: bindEmailDeps(notifyStoreOfGroupOffer, emailDeps),
    sendStoreClaimOutcome: bindEmailDeps(sendStoreClaimOutcome, emailDeps),
    sendStoreConfirmation: (message) => sendStoreConfirmation(message, emailDeps),
    sendStoreRequest,
  };
}
