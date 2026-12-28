import type { Repos } from "../../../deps.js";
import { notFound } from "../../../errors.js";
import { hasOrgRole } from "../../tournaments/lib/org-access.js";
import type { StorePageRow } from "../repositories/store-pages.js";

/** 404 for everyone who does not manage the store. */
export async function loadManagedStore(
  { repos, userId }: { repos: Repos; userId: string },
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
