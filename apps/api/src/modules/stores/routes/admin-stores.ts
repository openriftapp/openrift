import { adminStoresContract } from "@openrift/shared/contracts/admin/stores";
import { createLogger } from "@openrift/shared/logger";
import { implement } from "@orpc/server";

import { assertExisted } from "../../../lib/assertions.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { purgeCloudflarePaths } from "../../system/services/cloudflare-purge.js";
import { recordAdminEvent } from "../../system/services/record-admin-event.js";

const log = createLogger("admin-stores");

const os = implement(adminStoresContract).$context<ApiContext>().use(requireAuthedUser);

/** Best effort: the edge keeps a page for up to an hour, so a failure is only logged. */
async function purgeStorePage(context: ApiContext, slug: string): Promise<void> {
  const { cloudflare, appBaseUrl } = context.config;
  if (!cloudflare || !appBaseUrl) {
    return;
  }
  const paths = [`/stores/${slug}`, `/api/v1/stores/${slug}`, `/api/v1/stores/${slug}.ics`];
  try {
    const failures = await purgeCloudflarePaths(cloudflare, context.io.fetch, appBaseUrl, paths);
    if (failures.length > 0) {
      log.warn({ slug, failures }, "Cloudflare purge of a store page failed");
    }
  } catch (error) {
    log.warn({ slug, err: error }, "Cloudflare purge of a store page failed");
  }
}

export const adminStoresRouter = {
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
