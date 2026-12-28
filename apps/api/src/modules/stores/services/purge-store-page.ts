import { createLogger } from "@openrift/shared/logger";

import type { ApiContext } from "../../../orpc/context.js";
import { promoteEach } from "../../meta/services/meta-repromote.js";
import { purgeCloudflarePaths } from "../../system/services/cloudflare-purge.js";

const log = createLogger("store-pages");

/** Best effort: the edge keeps a page for up to an hour, so a failure is only logged. */
async function purge(context: ApiContext, slug: string, paths: readonly string[]): Promise<void> {
  const { cloudflare, appBaseUrl } = context.config;
  if (!cloudflare || !appBaseUrl) {
    return;
  }
  try {
    const failures = await purgeCloudflarePaths(cloudflare, context.io.fetch, appBaseUrl, paths);
    if (failures.length > 0) {
      log.warn({ slug, failures }, "Cloudflare purge of a store page failed");
    }
  } catch (error) {
    log.warn({ slug, err: error }, "Cloudflare purge of a store page failed");
  }
}

function pathsOf(slug: string): string[] {
  return [`/stores/${slug}`, `/api/v1/stores/${slug}`, `/api/v1/stores/${slug}.ics`];
}

export async function purgeStorePage(context: ApiContext, slug: string): Promise<void> {
  await purge(context, slug, pathsOf(slug));
}

/** Also under its earlier slugs, and on the pages of its archived events. */
export async function purgeStoreEverywhere(context: ApiContext, slug: string): Promise<void> {
  const { storePages } = context.repos;
  const store = await storePages.getBySlug(slug);
  if (store === undefined) {
    return;
  }
  const [slugs, events] = await Promise.all([
    storePages.slugsOf(store.id),
    storePages.archivedEvents(store.id),
  ]);
  await purge(context, slug, [
    ...slugs.flatMap((own) => pathsOf(own)),
    ...events.map((event) => `/meta/${event.slug}`),
  ]);
}

/** Never throws: runs behind the answer, since a store can have hundreds of events. */
export async function restoreArchivedAddresses(context: ApiContext, slug: string): Promise<void> {
  try {
    const store = await context.repos.storePages.getBySlug(slug);
    if (store === undefined || store.isHidden || store.isAddressHidden) {
      return;
    }
    const events = await context.repos.storePages.archivedEvents(store.id);
    await promoteEach(
      context.repos,
      events.map((event) => event.id),
    );
    await purgeStoreEverywhere(context, slug);
  } catch (error) {
    log.error({ slug, err: error }, "Restoring the addresses of archived events failed");
  }
}
