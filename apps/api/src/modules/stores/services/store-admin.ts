import type { StoreSource } from "@openrift/shared/types/api/admin-store";

import type { Repos, Transact } from "../../../deps.js";
import { badRequest, conflict } from "../../../errors.js";
import { assertFound } from "../../../lib/assertions.js";
import { storeFacts, storeSlug } from "../lib/store-plan.js";
import type { StorePageRow } from "../repositories/store-pages.js";
import type { StoreFacts, StoreSourceRow } from "../repositories/stores.js";

async function loadStore(repos: Repos, slug: string): Promise<StorePageRow> {
  const store = await repos.storePages.getBySlug(slug);
  assertFound(store, "Store not found");
  return store;
}

/** Call with the matching lock held: matching picks slugs from the same pool. */
export async function createStoreWithSlug(
  repos: Repos,
  facts: StoreFacts,
): Promise<{ id: string; slug: string }> {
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
  return { id, slug };
}

export async function createStore(transact: Transact, facts: StoreFacts): Promise<string> {
  return await transact(async (repos) => {
    await repos.stores.lockMatching();
    const { slug } = await createStoreWithSlug(repos, facts);
    return slug;
  });
}

export async function updateStoreFacts(
  transact: Transact,
  slug: string,
  facts: StoreFacts,
): Promise<void> {
  await transact(async (repos) => {
    await repos.stores.lockMatching();
    const store = await loadStore(repos, slug);
    // An old slug leads to the store this one was merged into, which is not the one being edited.
    if (store.slug !== slug) {
      throw conflict("This store was merged into another one");
    }
    if (await repos.storePages.isOnPlatform(store.id)) {
      throw conflict("This store takes its facts from an event platform");
    }
    await repos.stores.updateFacts(store.id, facts);
  });
}

export interface MergeResult {
  kept: string;
  gone: string;
  /** The entered facts of the store that is gone. */
  goneFacts: StoreFacts;
  leftoverLogos: string[];
}

export async function mergeTwoStores(
  transact: Transact,
  slug: string,
  intoSlug: string,
): Promise<MergeResult> {
  return await transact(async (repos) => {
    await repos.stores.lockMatching();
    const [from, into] = await Promise.all([loadStore(repos, slug), loadStore(repos, intoSlug)]);
    if (from.id === into.id) {
      throw badRequest("A store cannot be merged into itself");
    }
    if (from.orgId !== null && into.orgId !== null) {
      throw conflict("Both stores have an owner");
    }
    const [kept, gone] = from.orgId === null ? [into, from] : [from, into];
    const leftoverLogos = await repos.stores.mergeStores(kept.id, [gone.id]);
    const records = await repos.stores.sourceRecords(kept.id);
    if (records.length > 0) {
      await repos.stores.updateFacts(kept.id, storeFacts(records));
    }
    const { name, address, city, country, latitude, longitude, website } = gone;
    return {
      kept: kept.slug,
      gone: gone.slug,
      goneFacts: { name, address, city, country, latitude, longitude, website },
      leftoverLogos,
    };
  });
}

export async function splitStore(
  transact: Transact,
  slug: string,
  target: { source: StoreSource; sourceId: string },
  adminId: string,
): Promise<{ slug: string; newSlug: string }> {
  return await transact(async (repos) => {
    await repos.stores.lockMatching();
    const store = await loadStore(repos, slug);
    const records = await repos.stores.sourceRecords(store.id);
    const isTarget = (record: StoreSourceRow) =>
      record.source === target.source && record.sourceId === target.sourceId;
    const moved = records.find((record) => isTarget(record));
    assertFound(moved, "Record not found");
    const rest = records.filter((record) => !isTarget(record));
    // One with an owner can stand on its own, so a wrong merge into it can be undone.
    if (rest.length === 0 && store.orgId === null) {
      throw conflict("A store without an owner keeps at least one record");
    }
    const created = await createStoreWithSlug(repos, storeFacts([moved]));
    await repos.stores.assignRecords(moved.source, [
      { sourceId: moved.sourceId, storeId: created.id },
    ]);
    await repos.stores.addDistinction(store.id, created.id, adminId);
    if (rest.length > 0) {
      await repos.stores.updateFacts(store.id, storeFacts(rest));
    }
    // Its address may be the reason it was hidden, and that address may be on the record that moved.
    if (store.isHidden || store.isAddressHidden) {
      await repos.storePages.updateVisibility(created.slug, {
        isHidden: store.isHidden,
        isAddressHidden: store.isAddressHidden,
      });
    }
    return { slug: store.slug, newSlug: created.slug };
  });
}

export async function markStoresDifferent(
  transact: Transact,
  slug: string,
  otherSlug: string,
  adminId: string,
): Promise<void> {
  await transact(async (repos) => {
    await repos.stores.lockMatching();
    const [store, other] = await Promise.all([loadStore(repos, slug), loadStore(repos, otherSlug)]);
    if (store.id === other.id) {
      throw badRequest("Name two stores");
    }
    await repos.stores.addDistinction(store.id, other.id, adminId);
  });
}
