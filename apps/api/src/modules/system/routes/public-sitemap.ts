import { sitemapContract } from "@openrift/shared/contracts/sitemap";
import type { SitemapDataResponse } from "@openrift/shared/types/api/catalog";
import { implement } from "@orpc/server";

import { requireUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { archiveLegendSlug } from "../../meta/lib/meta-presenters.js";

const os = implement(sitemapContract).$context<ApiContext>().use(requireUser);

export const sitemapRouter = {
  get: os.get.handler(async ({ context }): Promise<SitemapDataResponse> => {
    const { catalog, products, meta, rules, storePages } = context.repos;
    const [cards, sets, productEntries, metaEntries, ruleVersions, stores] = await Promise.all([
      catalog.allCardSitemapEntries(),
      catalog.allSetSitemapEntries(),
      products.allSitemapEntries(),
      meta.sitemapEntries(),
      rules.listAllVersions(),
      storePages.sitemapEntries(),
    ]);
    const latestRules = new Map(
      ruleVersions.map((row) => [`${row.kind} ${row.language}`, row] as const),
    );
    return {
      cards,
      sets,
      products: productEntries,
      metaEvents: metaEntries.events,
      metaDecks: metaEntries.decks,
      // The route key is composed from the card's champion tag, so it cannot be
      // a column the repo selects.
      metaLegends: metaEntries.legends.map((row) => ({
        slug: archiveLegendSlug(row),
        updatedAt: row.updatedAt.toISOString(),
      })),
      metaPlayers: metaEntries.players,
      stores,
      rules: [...latestRules.values()].map((row) => ({
        kind: row.kind,
        language: row.language,
        version: row.version,
        updatedAt: row.importedAt.toISOString(),
      })),
    };
  }),
};
