import type { AdminStoreClaim } from "@openrift/shared/types/api/store-management";

import { isoOrNull } from "../../../lib/iso-date.js";
import type { AdminStoreClaimRow } from "../repositories/store-claims.js";

export function toAdminStoreClaim(row: AdminStoreClaimRow): AdminStoreClaim {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    message: row.message,
    claimant: { id: row.userId, name: row.userName, email: row.userEmail },
    store:
      row.slug === null || row.name === null
        ? null
        : {
            slug: row.slug,
            name: row.name,
            address: row.address,
            website: row.website,
            isClaimed: row.orgId !== null,
            emails: row.emails,
            phones: row.phones,
          },
    proposed:
      row.proposedName === null
        ? null
        : {
            name: row.proposedName,
            address: row.proposedAddress,
            country: row.proposedCountry,
            website: row.proposedWebsite,
          },
    confirmation:
      row.confirmationEmail === null || row.confirmationSentAt === null
        ? null
        : {
            email: row.confirmationEmail,
            sentAt: row.confirmationSentAt.toISOString(),
            answer: row.storeAnswer,
            answeredAt: isoOrNull(row.answeredAt),
          },
  };
}
