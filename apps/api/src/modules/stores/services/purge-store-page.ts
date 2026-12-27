import { createLogger } from "@openrift/shared/logger";

import type { ApiContext } from "../../../orpc/context.js";
import { purgeCloudflarePaths } from "../../system/services/cloudflare-purge.js";

const log = createLogger("store-pages");

/** Best effort: the edge keeps a page for up to an hour, so a failure is only logged. */
export async function purgeStorePage(context: ApiContext, slug: string): Promise<void> {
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
