import { z } from "zod";

import { keyManagementRoute, storeKeyRoute } from "./_base.js";
import {
  STORE_CARD_PRICE_MAX_CENTS,
  STORE_CARD_QUANTITY_MAX,
  STORE_CARD_STOCK_MAX,
  STORE_IMPORT_LINES_MAX,
  storeCurrencySchema,
} from "./store-cards.js";

const TAG = "Store lists";
const BASE = "/api/v1/store-lists";
const KEYS = "/api/v1/stores/{slug}/cards/api-keys";

const cardRefShape = {
  card: z.string().min(1).max(40).optional().describe("Card code as printed, such as `OGN-001`."),
  finish: z.string().min(1).max(40).optional().describe("Such as `normal` or `foil`."),
  language: z.string().min(1).max(10).optional().describe("`EN`, `FR`, `KR`, `SC` or `TC`."),
  artVariant: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe("Needed only where a card has several arts under one code, such as `altart`."),
  promo: z
    .array(z.string().min(1).max(60))
    .max(10)
    .optional()
    .describe("Promo markers of the version. Left out, the version without a marker is meant."),
  id: z
    .uuid()
    .optional()
    .describe("The `OpenRift ID` column of an exported file. Given, it replaces the other fields."),
};

const priceCents = z
  .number()
  .int()
  .min(1)
  .max(STORE_CARD_PRICE_MAX_CENTS)
  .nullable()
  .describe("Price of one copy in cents of the store's currency, or null without a price.");

function hasVersion(line: { id?: string; card?: string; finish?: string; language?: string }) {
  return line.id !== undefined || (line.card !== undefined && line.finish !== undefined);
}

const sellLineSchema = z
  .object({
    ...cardRefShape,
    condition: z.string().min(1).max(50).nullable().describe("Condition, such as `near-mint`."),
    priceCents,
    quantity: z.number().int().min(0).max(STORE_CARD_STOCK_MAX),
  })
  .refine((line) => hasVersion(line) && (line.id !== undefined || line.language !== undefined), {
    message: "Give `id`, or `card` with `finish` and `language`",
  });

const buyLineSchema = z
  .object({
    ...cardRefShape,
    anyVersion: z
      .boolean()
      .optional()
      .describe("True when any version of the card will do. Only `card` or `id` is read then."),
    priceCents,
    quantity: z.number().int().min(0).max(STORE_CARD_QUANTITY_MAX),
  })
  .refine(
    (line) =>
      line.anyVersion === true
        ? line.card !== undefined || line.id !== undefined
        : hasVersion(line) && (line.id !== undefined || line.language !== undefined),
    { message: "Give `id`, `card` with `anyVersion`, or `card` with `finish` and `language`" },
  );

const someLinesOf = <Line extends z.ZodType>(line: Line) =>
  z.object({ lines: z.array(line).min(1).max(STORE_IMPORT_LINES_MAX) });

const allLinesOf = <Line extends z.ZodType>(line: Line) =>
  z
    .object({
      lines: z.array(line).max(STORE_IMPORT_LINES_MAX),
      empty: z
        .boolean()
        .optional()
        .describe("True, with no lines, empties the list. Without it an empty call is refused."),
    })
    .refine((body) => (body.lines.length === 0) === (body.empty === true), {
      message: "Send lines, or `empty: true` with no lines to empty the list",
    });

export const storeListSkipReasonSchema = z.enum([
  "unknown-card",
  "several-versions",
  "unknown-condition",
]);

export const storeListSyncResultSchema = z.object({
  added: z.number().int(),
  changed: z.number().int(),
  removed: z.number().int(),
  held: z
    .number()
    .int()
    .describe("Copies kept for sale because a player's request for them is open or accepted."),
  skipped: z
    .array(
      z.object({
        line: z.number().int().describe("Position in `lines`, counted from 1."),
        reason: storeListSkipReasonSchema,
      }),
    )
    .describe("Lines of a single-line change that were not applied. Every other line was."),
});

const versionSchema = z.object({
  id: z.string(),
  card: z.string(),
  finish: z.string(),
  language: z.string(),
  artVariant: z.string(),
  promo: z.array(z.string()),
});

export const storeListsResponseSchema = z.object({
  store: z.string(),
  currency: storeCurrencySchema,
  selling: z.array(
    versionSchema.extend({
      condition: z.string().nullable(),
      priceCents: z.number().int().nullable(),
      quantity: z.number().int(),
      reserved: z.number().int().describe("Copies of `quantity` held for an accepted request."),
    }),
  ),
  buying: z.array(
    z.object({
      card: z.string(),
      version: versionSchema.omit({ card: true }).nullable().describe("Null for any version."),
      priceCents: z.number().int().nullable(),
      quantity: z.number().int(),
    }),
  ),
});

export const storeApiKeySchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  start: z.string().nullable(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
});

const syncErrors = {
  FORBIDDEN: { message: "Not a store's key, or the store has no Store Pro" },
  BAD_REQUEST: {
    message: "Too many copies, or a replace with a line that could not be placed",
  },
  CONFLICT: { message: "A player's open request needs copies this change would remove" },
};

const HELD_NOTE =
  "Copies that a player has requested stay for sale until the store's team has answered, and " +
  "count as `held`.";
const REPLACE_NOTE =
  "Leaves the list with the sent lines and nothing else. If the card or condition of a line is " +
  "not known, nothing is changed and the error names the lines.";
const SET_NOTE =
  "Lines for a card that is not sent stay as they are. A line whose card or condition is not " +
  "known is listed in `skipped`.";

export const storeListApiContract = {
  get: storeKeyRoute
    .route({
      operationId: "getStoreLists",
      summary: "The store's two lists",
      description:
        "The cards the store sells and the cards it buys, as lines of version, condition, price and quantity.",
      method: "GET",
      path: BASE,
      tags: [TAG],
    })
    .errors({ FORBIDDEN: syncErrors.FORBIDDEN })
    .output(storeListsResponseSchema),

  replaceSelling: storeKeyRoute
    .route({
      operationId: "replaceStoreSelling",
      summary: "Replace the cards for sale",
      description: `${REPLACE_NOTE} ${HELD_NOTE}`,
      method: "PUT",
      path: `${BASE}/selling`,
      tags: [TAG],
    })
    .errors(syncErrors)
    .input(allLinesOf(sellLineSchema))
    .output(storeListSyncResultSchema),

  setSellingLines: storeKeyRoute
    .route({
      operationId: "setStoreSellingLines",
      summary: "Set single lines of the cards for sale",
      description: `The sent lines replace every line of the same version and condition, whatever its price; quantity 0 takes them off the list. ${SET_NOTE} ${HELD_NOTE}`,
      method: "PATCH",
      path: `${BASE}/selling`,
      tags: [TAG],
    })
    .errors(syncErrors)
    .input(someLinesOf(sellLineSchema))
    .output(storeListSyncResultSchema),

  replaceBuying: storeKeyRoute
    .route({
      operationId: "replaceStoreBuying",
      summary: "Replace the cards the store buys",
      description: REPLACE_NOTE,
      method: "PUT",
      path: `${BASE}/buying`,
      tags: [TAG],
    })
    .errors(syncErrors)
    .input(allLinesOf(buyLineSchema))
    .output(storeListSyncResultSchema),

  setBuyingLines: storeKeyRoute
    .route({
      operationId: "setStoreBuyingLines",
      summary: "Set single lines of the cards the store buys",
      description: `Sets quantity and price of each sent line; quantity 0 takes it off the list. ${SET_NOTE}`,
      method: "PATCH",
      path: `${BASE}/buying`,
      tags: [TAG],
    })
    .errors(syncErrors)
    .input(someLinesOf(buyLineSchema))
    .output(storeListSyncResultSchema),
};

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const keyErrors = { NOT_FOUND: { message: "Store or key not found" } };

export const storeApiKeysContract = {
  list: keyManagementRoute
    .route({ method: "GET", path: KEYS, tags: ["Store management"] })
    .errors(keyErrors)
    .input(slugParam)
    .output(z.object({ items: z.array(storeApiKeySchema) })),

  create: keyManagementRoute
    .route({ method: "POST", path: KEYS, tags: ["Store management"], successStatus: 201 })
    .errors({ ...keyErrors, CONFLICT: { message: "Key limit reached" } })
    .input(slugParam.extend({ name: z.string().trim().min(1).max(120) }))
    .output(z.object({ key: storeApiKeySchema, token: z.string() })),

  revoke: keyManagementRoute
    .route({
      method: "DELETE",
      path: `${KEYS}/{keyId}`,
      tags: ["Store management"],
      successStatus: 204,
    })
    .errors(keyErrors)
    .input(slugParam.extend({ keyId: z.string().min(1).max(100) })),
};
