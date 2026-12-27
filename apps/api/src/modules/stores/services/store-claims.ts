import type { Repos, Transact } from "../../../deps.js";
import { badRequest, conflict, forbidden, notFound } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { storeSlug } from "../lib/store-plan.js";
import type { StoreClaim } from "../repositories/store-claims.js";

export const MAX_PENDING_CLAIMS = 10;

export interface StoreProposal {
  name: string;
  address: string;
  country: string;
  website: string | null;
}

export type ClaimResult = "created" | "too_many";

/** `target` names a store, or describes one that no platform lists. */
export async function submitStoreClaim(
  transact: Transact,
  args: { userId: string; message: string; target: { storeId: string } | StoreProposal },
): Promise<ClaimResult> {
  return await transact(async ({ storeClaims, userPreferences }) => {
    const account = await userPreferences.getEmailNotificationContext(args.userId);
    if (account?.emailVerified !== true) {
      throw forbidden("Confirm your email address first");
    }
    await storeClaims.lockUser(args.userId);
    const pending = await storeClaims.pendingByUser(args.userId);
    const { target } = args;
    if ("storeId" in target && pending.some((claim) => claim.storeId === target.storeId)) {
      throw conflict("You already claimed this store");
    }
    if (pending.length >= MAX_PENDING_CLAIMS) {
      return "too_many";
    }
    if ("storeId" in target && !(await storeClaims.holdStore(target.storeId))) {
      throw notFound("Store not found");
    }
    await storeClaims.insert({
      userId: args.userId,
      message: args.message,
      ...("storeId" in target
        ? { storeId: target.storeId }
        : {
            proposedName: target.name,
            proposedAddress: target.address,
            proposedCountry: target.country,
            proposedWebsite: target.website,
          }),
    });
    return "created";
  });
}

export interface ResolvedClaim {
  userId: string;
  storeName: string;
  storeSlug: string | null;
}

/** Gives the store to the claimant's organization, creating whichever of the two is missing. */
export async function approveStoreClaim(
  transact: Transact,
  claimId: string,
  adminId: string,
): Promise<ResolvedClaim & { leftoverLogoUrl: string | null }> {
  return await transact(async (repos) => {
    // Matching must not merge the store away meanwhile; it also picks slugs from the same pool.
    await repos.stores.lockMatching();
    // Before the claim, in the order in which deleting an account locks the two.
    await repos.storeClaims.holdClaimant(claimId);
    const claim = await repos.storeClaims.lockPending(claimId);
    assertFound(claim, "Claim not found");
    await repos.storeClaims.lockUser(claim.userId);
    const store = await claimedStore(repos, claim);
    const orgId =
      (await repos.organizations.oldestOwnedBy(claim.userId)) ??
      (await createOrganization(repos, store, claim.userId));
    const leftover = await repos.storeProfiles.setOwner(store.id, orgId);
    if (leftover === null) {
      throw conflict("Someone else already manages this store");
    }
    await repos.storeClaims.resolve(
      claim.id,
      { status: "approved", rejectNote: null, storeId: store.id },
      adminId,
    );
    return {
      userId: claim.userId,
      storeName: store.name,
      storeSlug: store.slug,
      leftoverLogoUrl: leftover.logoUrl,
    };
  });
}

interface StoreIdentity {
  id: string;
  slug: string;
  name: string;
}

async function claimedStore(repos: Repos, claim: StoreClaim): Promise<StoreIdentity> {
  if (claim.storeId !== null) {
    const store = await repos.storePages.getById(claim.storeId);
    assertFound(store, "Store not found");
    return store;
  }
  if (claim.proposedName === null) {
    throw badRequest("The claim names no store");
  }
  const facts = {
    name: claim.proposedName,
    address: claim.proposedAddress,
    city: null,
    country: claim.proposedCountry,
    latitude: null,
    longitude: null,
    website: claim.proposedWebsite,
  };
  const [stores, redirected] = await Promise.all([
    repos.stores.listStores(),
    repos.stores.redirectedSlugs(),
  ]);
  const slug = storeSlug(facts, new Set([...stores.map((store) => store.slug), ...redirected]));
  const created = await repos.stores.createStores([{ ...facts, slug }]);
  const id = created.get(slug);
  if (id === undefined) {
    throw new Error(`The new store "${slug}" was not returned`);
  }
  return { id, slug, name: facts.name };
}

/** `chk_organizations_slug` wants 3 to 50 characters. */
const ORG_SLUG_BASE_MAX = 45;

async function createOrganization(
  repos: Repos,
  store: StoreIdentity,
  ownerUserId: string,
): Promise<string> {
  const base = store.slug.slice(0, ORG_SLUG_BASE_MAX).replace(/-$/u, "").padEnd(3, "0");
  let slug = base;
  for (let number = 2; (await repos.organizations.getBySlug(slug)) !== undefined; number++) {
    slug = `${base}-${number}`;
  }
  const org = await repos.organizations.create({
    slug,
    name: store.name.slice(0, 120),
    ownerUserId,
  });
  return org.id;
}

export async function rejectStoreClaim(
  transact: Transact,
  claimId: string,
  note: string | null,
  adminId: string,
): Promise<ResolvedClaim> {
  return await transact(async (repos) => {
    const claim = await repos.storeClaims.lockPending(claimId);
    assertFound(claim, "Claim not found");
    const store =
      claim.storeId === null ? undefined : await repos.storePages.getById(claim.storeId);
    await repos.storeClaims.resolve(
      claim.id,
      { status: "rejected", rejectNote: note, storeId: claim.storeId },
      adminId,
    );
    return {
      userId: claim.userId,
      storeName: store?.name ?? claim.proposedName ?? "",
      storeSlug: store?.slug ?? null,
    };
  });
}
