import { randomBytes } from "node:crypto";

import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import type { AdminStoreClaimsResponse } from "@openrift/shared/types/api/store-management";
import { implement } from "@orpc/server";

import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { recordAdminEvent } from "../../system/services/record-admin-event.js";
import { toAdminStoreClaim } from "../lib/store-claim-presenters.js";
import { purgeStorePage } from "../services/purge-store-page.js";
import { approveStoreClaim, rejectStoreClaim } from "../services/store-claims.js";
import { deleteStoreLogo } from "../services/store-logos.js";

const os = implement(adminStoresContract).$context<ApiContext>().use(requireAuthedUser);

export const adminStoresRouter = {
  claims: os.claims.handler(async ({ context }): Promise<AdminStoreClaimsResponse> => {
    const [claims, managed] = await Promise.all([
      context.repos.storeClaims.listPending(),
      context.repos.storeProfiles.listOwned(),
    ]);
    return { items: claims.map((claim) => toAdminStoreClaim(claim)), managed };
  }),

  sendConfirmation: os.sendConfirmation.handler(
    async ({ input, context, errors }): Promise<void> => {
      const claims = await context.repos.storeClaims.listPending();
      const claim = claims.find((row) => row.id === input.id);
      if (claim === undefined) {
        throw errors.NOT_FOUND();
      }
      const token = randomBytes(24).toString("base64url");
      const store =
        claim.storeId === null ? undefined : await context.repos.storePages.getById(claim.storeId);
      const isSent = await context.services.sendStoreConfirmation({
        to: input.email,
        token,
        storeName: claim.name ?? claim.proposedName ?? "",
        country: store?.country ?? claim.proposedCountry,
        claimantName: claim.userName,
        claimantMessage: claim.message,
      });
      if (!isSent) {
        throw errors.SERVICE_UNAVAILABLE();
      }
      await context.repos.storeClaims.setConfirmation(claim.id, token, input.email);
    },
  ),

  approve: os.approve.handler(async ({ input, context }): Promise<void> => {
    const claim = await approveStoreClaim(context.transact, input.id, context.userId);
    await deleteStoreLogo(context.io, claim.leftoverLogoUrl);
    if (claim.storeSlug !== null) {
      await purgeStorePage(context, claim.storeSlug);
    }
    void context.services.sendStoreClaimOutcome(context.repos, {
      claim,
      isApproved: true,
      note: null,
    });
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.claim-approve",
      entityType: "store",
      entityId: claim.storeSlug,
      newValues: { claimId: input.id, userId: claim.userId },
    });
  }),

  reject: os.reject.handler(async ({ input, context }): Promise<void> => {
    const note = input.note || null;
    const claim = await rejectStoreClaim(context.transact, input.id, note, context.userId);
    void context.services.sendStoreClaimOutcome(context.repos, { claim, isApproved: false, note });
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.claim-reject",
      entityType: "store",
      entityId: claim.storeSlug,
      newValues: { claimId: input.id, userId: claim.userId },
    });
  }),

  removeOwner: os.removeOwner.handler(async ({ input, context }): Promise<void> => {
    const removed = await context.repos.storeProfiles.clearOwner(input.slug);
    assertFound(removed, "Store not found");
    await deleteStoreLogo(context.io, removed.logoUrl);
    await purgeStorePage(context, input.slug);
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.owner-remove",
      entityType: "store",
      entityId: input.slug,
    });
  }),

  updateVisibility: os.updateVisibility.handler(async ({ input, context }): Promise<void> => {
    const { slug, ...patch } = input;
    if (Object.values(patch).every((value) => value === undefined)) {
      return;
    }
    const updated = await context.repos.storePages.updateVisibility(slug, patch);
    assertExisted(updated, "Store not found");
    await purgeStorePage(context, slug);
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.visibility",
      entityType: "store",
      entityId: slug,
      newValues: patch,
    });
  }),
};
