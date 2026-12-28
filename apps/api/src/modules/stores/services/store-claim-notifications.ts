import type { DisplayLocale } from "@openrift/shared/types/api/preferences";

import type { Repos } from "../../../deps.js";
import { sendChannelEmail } from "../../../email.js";
import type { EmailDeps } from "../../../email.js";
import {
  buildGroupOfferEmail,
  buildStoreClaimAlertEmail,
  buildStoreClaimOutcomeEmail,
  buildStoreConfirmationEmail,
} from "../../../emails/store-claim-emails.js";
import type { ResolvedClaim } from "./store-claims.js";

const LOCALE_BY_COUNTRY: ReadonlyMap<string, DisplayLocale> = new Map([
  ["DE", "de"],
  ["AT", "de"],
  ["FR", "fr"],
  ["KR", "ko"],
  ["CN", "zh-Hans"],
  ["TW", "zh-Hant"],
  ["HK", "zh-Hant"],
  ["MO", "zh-Hant"],
]);

export async function notifyAdminsOfStoreClaim(
  repos: Repos,
  claim: { userId: string; storeName: string; isNewStore: boolean; message: string },
  deps?: EmailDeps,
): Promise<void> {
  if (deps === undefined) {
    return;
  }
  try {
    const recipients = await repos.userPreferences.listStoreClaimRecipients();
    if (recipients.length === 0) {
      return;
    }
    const claimant = await repos.users.getById(claim.userId);
    for (const recipient of recipients) {
      await sendChannelEmail(deps, recipient, "storeClaims", ({ unsubscribeUrl }) =>
        buildStoreClaimAlertEmail({
          recipientName: recipient.name,
          claimantName: claimant?.name ?? null,
          claimantEmail: claimant?.email ?? claim.userId,
          storeName: claim.storeName,
          isNewStore: claim.isNewStore,
          message: claim.message,
          reviewUrl: `${deps.appBaseUrl}/admin/store-claims`,
          unsubscribeUrl,
        }),
      );
    }
  } catch (error) {
    deps.log.error({ err: error, userId: claim.userId }, "Failed to notify admins of a claim");
  }
}

/** False when no email went out. */
export async function sendStoreConfirmation(
  message: {
    to: string;
    token: string;
    storeName: string;
    country: string | null;
    claimantName: string | null;
    claimantMessage: string;
  },
  deps?: EmailDeps,
): Promise<boolean> {
  if (deps === undefined) {
    return false;
  }
  const { subject, html } = buildStoreConfirmationEmail({
    locale: LOCALE_BY_COUNTRY.get(message.country ?? "") ?? "en",
    storeName: message.storeName,
    claimantName: message.claimantName,
    claimantMessage: message.claimantMessage,
    confirmUrl: `${deps.appBaseUrl}/store-claims/${message.token}`,
  });
  try {
    await deps.sendEmail({ to: message.to, subject, html });
    return true;
  } catch (error) {
    deps.log.error({ err: error }, "Failed to send a store confirmation");
    return false;
  }
}

/** Never throws. The answer to the user's own request, so no preference turns it off. */
export async function sendStoreClaimOutcome(
  repos: Repos,
  outcome: { claim: ResolvedClaim; isApproved: boolean; note: string | null },
  deps?: EmailDeps,
): Promise<void> {
  if (deps === undefined) {
    return;
  }
  const { claim } = outcome;
  try {
    const account = await repos.userPreferences.getEmailNotificationContext(claim.userId);
    if (account?.emailVerified !== true) {
      return;
    }
    const { subject, html } = buildStoreClaimOutcomeEmail({
      locale: account.displayLocale,
      recipientName: account.name,
      storeName: claim.storeName,
      isApproved: outcome.isApproved,
      note: outcome.note,
      url:
        outcome.isApproved && claim.storeSlug !== null
          ? `${deps.appBaseUrl}/stores/${claim.storeSlug}/edit`
          : `${deps.appBaseUrl}/stores`,
    });
    await deps.sendEmail({ to: account.email, subject, html });
  } catch (error) {
    deps.log.error({ err: error, userId: claim.userId }, "Failed to send a claim outcome");
  }
}

/** Never throws. The offer waits for the owners' answer, so no preference turns it off. */
export async function notifyStoreOfGroupOffer(
  repos: Repos,
  offer: {
    orgId: string;
    storeSlug: string;
    storeName: string;
    groupName: string;
    offeredByUserId: string;
  },
  deps?: EmailDeps,
): Promise<void> {
  if (deps === undefined) {
    return;
  }
  try {
    const owners = await repos.storeGroups.ownersOfOrganization(offer.orgId);
    const sender = await repos.users.getById(offer.offeredByUserId);
    for (const userId of owners.filter((id) => id !== offer.offeredByUserId)) {
      const account = await repos.userPreferences.getEmailNotificationContext(userId);
      if (account?.emailVerified !== true) {
        continue;
      }
      const { subject, html } = buildGroupOfferEmail({
        locale: account.displayLocale,
        recipientName: account.name,
        offeredBy: sender?.name ?? null,
        groupName: offer.groupName,
        storeName: offer.storeName,
        url: `${deps.appBaseUrl}/stores/${offer.storeSlug}/groups`,
      });
      await deps.sendEmail({ to: account.email, subject, html });
    }
  } catch (error) {
    deps.log.error({ err: error, orgId: offer.orgId }, "Failed to announce a group offer");
  }
}
