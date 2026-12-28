import { storeManagementContract } from "@openrift/shared/contracts/store-management";
import { ERROR_CODES } from "@openrift/shared/error-codes";
import type {
  GroupStorePagesResponse,
  MyStoresResponse,
  StoreEditResponse,
} from "@openrift/shared/types/api/store-management";
import { implement } from "@orpc/server";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { conflict, notFound } from "../../../errors.js";
import { assertExisted, assertFound } from "../../../lib/assertions.js";
import { mountPerUserHourlyLimit } from "../../../middleware/user-rate-limit.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { orpcErrorResponse } from "../../../orpc/error-body.js";
import type { Variables } from "../../../types.js";
import { loadGroupForMember, requireRole } from "../../groups/lib/group-access.js";
import { requestToJoinGroup } from "../../groups/services/join-request.js";
import { hasOrgRole } from "../../tournaments/lib/org-access.js";
import { STORE_LOGO_MAX_BYTES } from "../lib/store-logo.js";
import type { StorePageRow } from "../repositories/store-pages.js";
import { purgeStorePage } from "../services/purge-store-page.js";
import { submitStoreClaim } from "../services/store-claims.js";
import { deleteStoreLogo, saveStoreLogo } from "../services/store-logos.js";

const os = implement(storeManagementContract).$context<ApiContext>().use(requireAuthedUser);

/** 404 for everyone who does not manage the store. */
async function loadManagedStore(
  { repos, userId }: { repos: ApiContext["repos"]; userId: string },
  slug: string,
): Promise<StorePageRow & { orgId: string }> {
  const store = await repos.storePages.getBySlug(slug);
  const orgId = store?.orgId;
  if (store === undefined || typeof orgId !== "string") {
    throw notFound("Store not found");
  }
  const membership = await repos.organizations.getMembership(orgId, userId);
  if (membership === undefined || !hasOrgRole(membership.role, "manager")) {
    throw notFound("Store not found");
  }
  return { ...store, orgId };
}

export const storeManagementRouter = {
  mine: os.mine.handler(async ({ context }): Promise<MyStoresResponse> => {
    const { storeClaims, storeProfiles } = context.repos;
    const [stores, claims] = await Promise.all([
      storeProfiles.listManaged(context.userId),
      storeClaims.listForUser(context.userId),
    ]);
    return {
      stores,
      claims: claims.map((claim) => ({
        id: claim.id,
        status: claim.status,
        storeSlug: claim.storeSlug,
        storeName: claim.storeName ?? claim.proposedName ?? "",
        rejectNote: claim.rejectNote,
        createdAt: claim.createdAt.toISOString(),
      })),
    };
  }),

  claim: os.claim.handler(async ({ input, context, errors }): Promise<void> => {
    const store = await context.repos.storePages.getBySlug(input.storeSlug);
    if (store === undefined || store.isHidden) {
      throw errors.NOT_FOUND();
    }
    if (store.orgId !== null) {
      throw conflict("Someone else already manages this store");
    }
    const result = await submitStoreClaim(context.transact, {
      userId: context.userId,
      message: input.message,
      target: { storeId: store.id },
    });
    if (result === "too_many") {
      throw errors.TOO_MANY_REQUESTS();
    }
    void context.services.notifyAdminsOfStoreClaim(context.repos, {
      userId: context.userId,
      storeName: store.name,
      isNewStore: false,
      message: input.message,
    });
  }),

  propose: os.propose.handler(async ({ input, context, errors }): Promise<void> => {
    const { message, ...target } = input;
    const result = await submitStoreClaim(context.transact, {
      userId: context.userId,
      message,
      target,
    });
    if (result === "too_many") {
      throw errors.TOO_MANY_REQUESTS();
    }
    void context.services.notifyAdminsOfStoreClaim(context.repos, {
      userId: context.userId,
      storeName: input.name,
      isNewStore: true,
      message,
    });
  }),

  withdraw: os.withdraw.handler(async ({ input, context }): Promise<void> => {
    const deleted = await context.repos.storeClaims.deletePending(input.id, context.userId);
    assertExisted(deleted, "Claim not found");
  }),

  edit: os.edit.handler(async ({ input, context }): Promise<StoreEditResponse> => {
    const store = await loadManagedStore(context, input.slug);
    const { friendGroups, storePages, storeProfiles } = context.repos;
    const [profile, groups, own, isOnPlatform, stores] = await Promise.all([
      storeProfiles.get(store.id),
      storeProfiles.listGroups(store.id),
      friendGroups.listGroupsForUser(context.userId),
      storePages.isOnPlatform(store.id),
      storeProfiles.namesOfOrganization(store.orgId),
    ]);
    const linked = new Set(groups.map((group) => group.id));
    const joined = new Set(own.map((group) => group.id));
    return {
      slug: store.slug,
      name: store.name,
      isOnPlatform,
      organizationId: store.orgId,
      otherStores: stores.filter((other) => other.id !== store.id).map((other) => other.name),
      listedWebsite: store.website,
      logoUrl: profile?.logoUrl ?? null,
      profile: {
        description: profile?.description ?? null,
        website: profile?.website ?? null,
        openingHours: profile?.openingHours ?? null,
        hoursNote: profile?.hoursNote ?? null,
        links: profile?.links ?? [],
      },
      // Until its owner agrees, only members of a group may know that it exists.
      groups: groups
        .filter((group) => group.isConfirmed || joined.has(group.id))
        .map(({ id, name, isConfirmed }) => ({ id, name, isConfirmed })),
      availableGroups: own
        .filter((group) => !linked.has(group.id))
        .map((group) => ({
          id: group.id,
          name: group.name,
          isOwned: group.viewerRole === "owner",
        })),
    };
  }),

  updateProfile: os.updateProfile.handler(async ({ input, context }): Promise<void> => {
    const { slug, ...values } = input;
    const store = await loadManagedStore(context, slug);
    await context.repos.storeProfiles.save(store.id, {
      ...values,
      description: values.description || null,
      hoursNote: values.hoursNote || null,
    });
    await purgeStorePage(context, store.slug);
  }),

  uploadLogo: os.uploadLogo.handler(
    async ({ input, context, errors }): Promise<{ logoUrl: string }> => {
      if (input.file.size > STORE_LOGO_MAX_BYTES) {
        throw errors.PAYLOAD_TOO_LARGE();
      }
      const store = await loadManagedStore(context, input.slug);
      const result = await saveStoreLogo(context.io, {
        userId: context.userId,
        buffer: Buffer.from(await input.file.arrayBuffer()),
        now: new Date(),
      });
      if (result.status === "rate_limited" || result.status === "volume_limited") {
        throw errors.TOO_MANY_REQUESTS();
      }
      if (result.status === "disk_low") {
        throw errors.SERVICE_UNAVAILABLE();
      }
      if (result.status === "not_an_image") {
        throw errors.BAD_REQUEST();
      }
      const previous = await context.repos.storeProfiles.get(store.id);
      await context.repos.storeProfiles.setLogo(store.id, result.url);
      await deleteStoreLogo(context.io, previous?.logoUrl ?? null);
      await purgeStorePage(context, store.slug);
      return { logoUrl: result.url };
    },
  ),

  removeLogo: os.removeLogo.handler(async ({ input, context }): Promise<void> => {
    const store = await loadManagedStore(context, input.slug);
    const previous = await context.repos.storeProfiles.get(store.id);
    await context.repos.storeProfiles.setLogo(store.id, null);
    await deleteStoreLogo(context.io, previous?.logoUrl ?? null);
    await purgeStorePage(context, store.slug);
  }),

  addGroup: os.addGroup.handler(async ({ input, context }): Promise<void> => {
    const store = await loadManagedStore(context, input.slug);
    const membership = await context.repos.friendGroups.getMembership(
      input.groupId,
      context.userId,
    );
    assertFound(membership, "Group not found");
    await context.repos.storeProfiles.addGroup(
      store.id,
      input.groupId,
      membership.role === "owner",
    );
    await purgeStorePage(context, store.slug);
  }),

  removeGroup: os.removeGroup.handler(async ({ input, context }): Promise<void> => {
    const store = await loadManagedStore(context, input.slug);
    const removed = await context.repos.storeProfiles.removeGroup(store.id, input.groupId);
    assertExisted(removed, "Group not found");
    await purgeStorePage(context, store.slug);
  }),

  joinGroup: os.joinGroup.handler(async ({ input, context }): Promise<void> => {
    const { friendGroups, storePages, storeProfiles } = context.repos;
    const store = await storePages.getBySlug(input.slug);
    if (store === undefined || store.isHidden || store.orgId === null) {
      throw notFound("Store not found");
    }
    const groups = await storeProfiles.listGroups(store.id);
    const isShown = groups.some((group) => group.id === input.groupId && group.isConfirmed);
    const group = isShown ? await friendGroups.getById(input.groupId) : undefined;
    assertFound(group, "Group not found");
    await requestToJoinGroup(context, group);
  }),

  groupPages: os.groupPages.handler(
    async ({ input, context }): Promise<GroupStorePagesResponse> => {
      const { group } = await loadGroupForMember(context.repos, input.slug, context.userId);
      return { items: await context.repos.storeProfiles.listGroupPages(group.id) };
    },
  ),

  confirmGroupPage: os.confirmGroupPage.handler(async ({ input, context }): Promise<void> => {
    const { group, membership } = await loadGroupForMember(
      context.repos,
      input.slug,
      context.userId,
    );
    requireRole(membership, "owner");
    const confirmed = await context.repos.storeProfiles.confirmGroup(input.storeId, group.id);
    assertExisted(confirmed, "Store not found");
    await purgeById(context, input.storeId);
  }),

  removeGroupPage: os.removeGroupPage.handler(async ({ input, context }): Promise<void> => {
    const { group, membership } = await loadGroupForMember(
      context.repos,
      input.slug,
      context.userId,
    );
    requireRole(membership, "owner");
    const removed = await context.repos.storeProfiles.removeGroup(input.storeId, group.id);
    assertExisted(removed, "Store not found");
    await purgeById(context, input.storeId);
  }),
};

async function purgeById(context: ApiContext, storeId: string): Promise<void> {
  const store = await context.repos.storePages.getById(storeId);
  if (store !== undefined) {
    await purgeStorePage(context, store.slug);
  }
}

const CLAIMS_PER_HOUR = 10;

export function mountStoreClaimsMiddleware(app: Hono<{ Variables: Variables }>): void {
  const message = "You sent several claims already. Please try again in an hour.";
  mountPerUserHourlyLimit(app, "/api/v1/store-claims", CLAIMS_PER_HOUR, message);
  mountPerUserHourlyLimit(app, "/api/v1/store-claims/new", CLAIMS_PER_HOUR, message);
}

/** Hono matches a `use` path exactly, so the upload path needs its own body limit. */
export function mountStoreLogoMiddleware(app: Hono<{ Variables: Variables }>): void {
  app.use(
    "/api/v1/stores/:slug/logo",
    bodyLimit({
      maxSize: STORE_LOGO_MAX_BYTES,
      onError: (c) => orpcErrorResponse(c, ERROR_CODES.PAYLOAD_TOO_LARGE, "File exceeds 10 MB"),
    }),
  );
}
