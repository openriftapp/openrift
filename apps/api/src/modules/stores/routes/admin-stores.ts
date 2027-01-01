import { randomBytes } from "node:crypto";

import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import { DAY_MS, formatDay } from "@openrift/shared/format-date";
import type {
  AdminStoreDetailResponse,
  AdminStoreDuplicatesResponse,
  AdminStoreListResponse,
} from "@openrift/shared/types/api/admin-store";
import type { AdminStoreClaimsResponse } from "@openrift/shared/types/api/store-management";
import { implement } from "@orpc/server";

import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { recordAdminEvent } from "../../system/services/record-admin-event.js";
import {
  fromAdminFacts,
  toAdminStoreBrief,
  toAdminStoreDetail,
} from "../lib/store-admin-presenters.js";
import { toAdminStoreClaim } from "../lib/store-claim-presenters.js";
import { loadStorePro } from "../lib/store-pro.js";
import {
  purgeStoreEverywhere,
  purgeStorePage,
  restoreArchivedAddresses,
} from "../services/purge-store-page.js";
import {
  createStore,
  markStoresDifferent,
  mergeTwoStores,
  splitStore,
  updateStoreFacts,
} from "../services/store-admin.js";
import { approveStoreClaim, rejectStoreClaim } from "../services/store-claims.js";
import { deleteStoreLogo } from "../services/store-logos.js";

const os = implement(adminStoresContract).$context<ApiContext>().use(requireAuthedUser);

const USAGE_DAYS = 30;

export const adminStoresRouter = {
  list: os.list.handler(async ({ input, context }): Promise<AdminStoreListResponse> => {
    const rows = await context.repos.storeAdmin.list(input.q ?? "", input.filter);
    return { items: rows.map((row) => toAdminStoreBrief(row)) };
  }),

  duplicates: os.duplicates.handler(async ({ context }): Promise<AdminStoreDuplicatesResponse> => {
    const pairs = await context.repos.storeAdmin.duplicatePairs();
    const byId = await context.repos.storeAdmin.byIds([
      ...new Set(pairs.flatMap((pair) => [pair.storeId, pair.otherId])),
    ]);
    return {
      items: pairs.flatMap(({ storeId, otherId, meters }) => {
        const [a, b] = [byId.get(storeId), byId.get(otherId)];
        return a === undefined || b === undefined
          ? []
          : [{ a: toAdminStoreBrief(a), b: toAdminStoreBrief(b), meters }];
      }),
    };
  }),

  detail: os.detail.handler(
    async ({ input, context, errors }): Promise<AdminStoreDetailResponse> => {
      const { organizations, storeAdmin, storePages } = context.repos;
      const store = await storePages.getBySlug(input.slug);
      if (store === undefined) {
        throw errors.NOT_FOUND();
      }
      const [briefs, records, organization, usage] = await Promise.all([
        storeAdmin.byIds([store.id]),
        context.repos.stores.sourceRecords(store.id),
        store.orgId === null ? undefined : organizations.getById(store.orgId),
        context.repos.storeUsage.since(
          store.id,
          formatDay(new Date(Date.now() - USAGE_DAYS * DAY_MS)),
        ),
      ]);
      const brief = briefs.get(store.id);
      assertFound(brief, "Store not found");
      const storePro = store.orgId === null ? null : await loadStorePro(context.repos, store);
      return toAdminStoreDetail(brief, store, records, organization?.name ?? null, storePro, usage);
    },
  ),

  create: os.create.handler(async ({ input, context }): Promise<{ slug: string }> => {
    const slug = await createStore(context.transact, fromAdminFacts(input));
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.create",
      entityType: "store",
      entityId: slug,
      newValues: input,
    });
    return { slug };
  }),

  updateFacts: os.updateFacts.handler(async ({ input, context }): Promise<void> => {
    const { slug, ...facts } = input;
    await updateStoreFacts(context.transact, slug, fromAdminFacts(facts));
    await purgeStoreEverywhere(context, slug);
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.update",
      entityType: "store",
      entityId: slug,
      newValues: facts,
    });
  }),

  merge: os.merge.handler(async ({ input, context }): Promise<{ slug: string }> => {
    const { kept, gone, leftoverLogos, goneFacts } = await mergeTwoStores(
      context.transact,
      input.slug,
      input.intoSlug,
    );
    for (const logo of leftoverLogos) {
      await deleteStoreLogo(context.io, logo);
    }
    await purgeStoreEverywhere(context, kept);
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.merge",
      entityType: "store",
      entityId: kept,
      oldValues: goneFacts,
      newValues: { merged: gone },
    });
    return { slug: kept };
  }),

  split: os.split.handler(async ({ input, context }): Promise<{ slug: string }> => {
    const { slug, ...target } = input;
    const result = await splitStore(context.transact, slug, target, context.userId);
    await purgeStoreEverywhere(context, result.slug);
    await purgeStoreEverywhere(context, result.newSlug);
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.split",
      entityType: "store",
      entityId: result.slug,
      newValues: { ...target, newSlug: result.newSlug },
    });
    return { slug: result.newSlug };
  }),

  markDifferent: os.markDifferent.handler(async ({ input, context }): Promise<void> => {
    await markStoresDifferent(context.transact, input.slug, input.otherSlug, context.userId);
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.mark-different",
      entityType: "store",
      entityId: input.slug,
      newValues: { other: input.otherSlug },
    });
  }),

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

  setProPaidUntil: os.setProPaidUntil.handler(async ({ input, context }): Promise<void> => {
    const { slug, paidUntil } = input;
    const updated = await context.repos.storePages.setProPaidUntil(slug, paidUntil);
    assertExisted(updated, "Nobody manages this store");
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.pro",
      entityType: "store",
      entityId: slug,
      newValues: { paidUntil },
    });
  }),

  updateVisibility: os.updateVisibility.handler(async ({ input, context }): Promise<void> => {
    const { slug, ...patch } = input;
    if (Object.values(patch).every((value) => value === undefined)) {
      return;
    }
    const updated = await context.transact(async (repos) => {
      // A split copies these flags to the new store, so the two must not overlap.
      await repos.stores.lockMatching();
      return await repos.storePages.updateVisibility(slug, patch);
    });
    assertExisted(updated, "Store not found");
    await purgeStoreEverywhere(context, slug);
    if (patch.isHidden === false || patch.isAddressHidden === false) {
      void restoreArchivedAddresses(context, slug);
    }
    await recordAdminEvent(context.repos, context.userId, {
      action: "store.visibility",
      entityType: "store",
      entityId: slug,
      newValues: patch,
    });
  }),
};
