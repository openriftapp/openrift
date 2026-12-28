import { oc } from "@orpc/contract";
import { z } from "zod";

import { ruleKindSchema, ruleLanguageSchema } from "./rules.js";

export const sitemapEntrySchema = z.object({
  slug: z.string().meta({ examples: ["jinx-rebel"] }),
  updatedAt: z.string().meta({ examples: ["2026-04-01T12:00:00.000Z"] }),
});

export const sitemapDataResponseSchema = z.object({
  cards: z.array(sitemapEntrySchema),
  sets: z.array(sitemapEntrySchema),
  products: z.array(sitemapEntrySchema),
  metaEvents: z.array(sitemapEntrySchema),
  metaDecks: z.array(sitemapEntrySchema),
  metaLegends: z.array(sitemapEntrySchema),
  metaPlayers: z.array(sitemapEntrySchema),
  stores: z.array(sitemapEntrySchema),
  rules: z.array(
    z.object({
      kind: ruleKindSchema,
      language: ruleLanguageSchema,
      version: z.string(),
      updatedAt: z.string(),
    }),
  ),
});

export const sitemapContract = {
  get: oc
    .route({ method: "GET", path: "/api/v1/sitemap-data", tags: ["Sitemap"] })
    .meta({ auth: "public", cache: "sitemap", etag: true })
    .output(sitemapDataResponseSchema),
};

export type SitemapContract = typeof sitemapContract;
