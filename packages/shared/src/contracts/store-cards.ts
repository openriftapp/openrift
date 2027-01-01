import { oc } from "@orpc/contract";
import { z } from "zod";

import { authedRoute } from "./_base.js";

const TAG = "Store management";
const BASE = "/api/v1/stores/{slug}/cards";

export const STORE_CARD_QUANTITY_MAX = 99;
/** Copies for sale of one printing. */
export const STORE_CARD_STOCK_MAX = 500;
/** Lines of one upload, and copies they may add up to. */
export const STORE_IMPORT_LINES_MAX = 3000;
export const STORE_IMPORT_COPIES_MAX = 10_000;
export const STORE_CARD_PRICE_MAX_CENTS = 10_000_000;

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const quantitySchema = z.number().int().min(1).max(STORE_CARD_QUANTITY_MAX);
const priceSchema = z.number().int().min(1).max(STORE_CARD_PRICE_MAX_CENTS).nullable();
const copyIdsSchema = z.array(z.uuid()).min(1).max(STORE_CARD_STOCK_MAX);
const NOT_FOUND = { NOT_FOUND: { message: "Store or card not found" } };

const buyTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("card"), cardId: z.uuid() }),
  z.object({ kind: z.literal("printing"), printingId: z.uuid() }),
]);

/** `replace` leaves the list with exactly the uploaded lines. */
const importModeSchema = z.enum(["add", "replace"]);

const importResultSchema = z.object({
  added: z.number().int(),
  changed: z.number().int(),
  removed: z.number().int(),
});

const importErrors = {
  ...NOT_FOUND,
  BAD_REQUEST: { message: "Unknown condition, or too many copies" },
  FORBIDDEN: { message: "Uploading files is part of Store Pro" },
  CONFLICT: { message: "The list changed since the preview" },
};

export const storeCurrencySchema = z.enum(["EUR", "USD"]);

/** `groups`: the members of every group the store runs. */
export const storeListVisibilitySchema = z.enum(["private", "groups", "public"]);

export const storeSellingSchema = z.object({
  printingId: z.string(),
  condition: z.string().nullable(),
  priceCents: z.number().int().nullable(),
  copyIds: z.array(z.string()),
  /** ISO timestamp of the copy listed longest. */
  listedAt: z.string(),
});

export const storeBuyingSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  /** Null when any version will do. */
  printingId: z.string().nullable(),
  quantity: z.number().int(),
  priceCents: z.number().int().nullable(),
  listedAt: z.string(),
});

const storeProSchema = z.object({
  status: z.enum(["not-started", "trial", "paid", "free"]),
  lastDay: z.string().nullable(),
});

export const storeCardsResponseSchema = z.object({
  storeName: z.string(),
  storePro: storeProSchema,
  currency: storeCurrencySchema,
  sellingVisibility: storeListVisibilitySchema,
  buyingVisibility: storeListVisibilitySchema,
  /** True for the store's owners. */
  canManageApiKeys: z.boolean().default(false),
  selling: z.array(storeSellingSchema),
  buying: z.array(storeBuyingSchema),
});

const shownCardSchema = z.object({
  quantity: z.number().int(),
  priceCents: z.number().int().nullable(),
  /** On one of the viewer's own wishlists or tradelists, shared or not. Only the viewer sees this. */
  isMatch: z.boolean(),
});

const viewerRequestSchema = z
  .object({ status: z.enum(["pending", "reserved"]), quantity: z.number().int() })
  .nullable();

const shownSellingSchema = shownCardSchema.extend({
  printingId: z.string(),
  condition: z.string().nullable(),
  request: viewerRequestSchema,
});

const shownBuyingSchema = shownCardSchema.extend({
  cardId: z.string(),
  printingId: z.string().nullable(),
  request: viewerRequestSchema,
  offerable: z.array(z.object({ printingId: z.string(), quantity: z.number().int() })),
});

export const storeCardListsResponseSchema = z.object({
  storeName: z.string(),
  currency: storeCurrencySchema,
  requestGroup: z.object({ slug: z.string(), name: z.string() }).nullable(),
  accountUserId: z.string().nullable(),
  /** Null when the viewer may not see the list. */
  selling: z.array(shownSellingSchema).nullable(),
  buying: z.array(shownBuyingSchema).nullable(),
});

export const storeOnListsSchema = z.object({
  slug: z.string(),
  name: z.string(),
  currency: storeCurrencySchema,
  groupName: z.string(),
  accountUserId: z.string(),
  selling: z.array(shownSellingSchema),
  buying: z.array(shownBuyingSchema),
});

export const storesOnListsResponseSchema = z.object({ stores: z.array(storeOnListsSchema) });

/** Not cached: what it returns depends on the viewer. */
export const publicStoreCardsContract = {
  lists: oc
    .route({ method: "GET", path: "/api/v1/stores/{slug}/card-lists", tags: ["Stores"] })
    .meta({ auth: "public" })
    .errors({ NOT_FOUND: { message: "Store not found" } })
    .input(slugParam)
    .output(storeCardListsResponseSchema),
};

export type StoreImportMode = z.infer<typeof importModeSchema>;
export type StoreImportResult = z.infer<typeof importResultSchema>;
export type StoreBuyTarget = z.infer<typeof buyTargetSchema>;

export const storesOnListsContract = {
  get: authedRoute
    .route({ method: "GET", path: "/api/v1/me/stores-on-lists", tags: ["Stores"] })
    .output(storesOnListsResponseSchema),
};

export const storeCardsContract = {
  get: authedRoute
    .route({ method: "GET", path: BASE, tags: [TAG] })
    .errors(NOT_FOUND)
    .input(slugParam)
    .output(storeCardsResponseSchema),

  setCurrency: authedRoute
    .route({ method: "PUT", path: `${BASE}/currency`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
    .input(slugParam.extend({ currency: storeCurrencySchema })),

  setVisibility: authedRoute
    .route({ method: "PUT", path: `${BASE}/visibility`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
    .input(
      slugParam.extend({
        list: z.enum(["selling", "buying"]),
        visibility: storeListVisibilitySchema,
      }),
    ),

  sell: authedRoute
    .route({ method: "POST", path: `${BASE}/selling`, tags: [TAG], successStatus: 204 })
    .errors({
      ...NOT_FOUND,
      BAD_REQUEST: { message: "Unknown condition, or too many copies of one printing" },
    })
    .input(
      slugParam.extend({
        printingId: z.uuid(),
        quantity: quantitySchema,
        condition: z.string().max(50).nullable(),
        priceCents: priceSchema,
      }),
    ),

  importSelling: authedRoute
    .route({ method: "POST", path: `${BASE}/selling/import`, tags: [TAG] })
    .errors(importErrors)
    .input(
      slugParam.extend({
        mode: importModeSchema,
        /** What the preview promised; the upload is refused when it no longer holds. */
        expected: importResultSchema.optional(),
        /** Sent again after a lost answer, it adds nothing twice. Only with the mode `add`. */
        batchId: z.uuid().optional(),
        lines: z
          .array(
            z.object({
              printingId: z.uuid(),
              quantity: z.number().int().min(1).max(STORE_CARD_STOCK_MAX),
              condition: z.string().max(50).nullable(),
              priceCents: priceSchema,
            }),
          )
          .min(1)
          .max(STORE_IMPORT_LINES_MAX),
      }),
    )
    .output(importResultSchema),

  importBuying: authedRoute
    .route({ method: "POST", path: `${BASE}/buying/import`, tags: [TAG] })
    .errors(importErrors)
    .input(
      slugParam.extend({
        mode: importModeSchema,
        /** What the preview promised; the upload is refused when it no longer holds. */
        expected: importResultSchema.optional(),
        lines: z
          .array(
            z.object({
              target: buyTargetSchema,
              quantity: quantitySchema,
              priceCents: priceSchema,
            }),
          )
          .min(1)
          .max(STORE_IMPORT_LINES_MAX),
      }),
    )
    .output(importResultSchema),

  setSellingPrice: authedRoute
    .route({ method: "POST", path: `${BASE}/selling/price`, tags: [TAG], successStatus: 204 })
    .errors({ ...NOT_FOUND, CONFLICT: { message: "A player has an open request at this price" } })
    .input(slugParam.extend({ copyIds: copyIdsSchema, priceCents: priceSchema })),

  stopSelling: authedRoute
    .route({ method: "POST", path: `${BASE}/selling/remove`, tags: [TAG], successStatus: 204 })
    .errors({ ...NOT_FOUND, CONFLICT: { message: "A copy is reserved in a trade" } })
    .input(slugParam.extend({ copyIds: copyIdsSchema })),

  /** For a card the store buys already, the quantity is added and a null price changes nothing. */
  buy: authedRoute
    .route({ method: "POST", path: `${BASE}/buying`, tags: [TAG], successStatus: 204 })
    .errors({ ...NOT_FOUND, BAD_REQUEST: { message: "The list is full" } })
    .input(
      slugParam.extend({
        target: buyTargetSchema,
        quantity: quantitySchema,
        priceCents: priceSchema,
      }),
    ),

  updateBuying: authedRoute
    .route({ method: "PATCH", path: `${BASE}/buying/{id}`, tags: [TAG], successStatus: 204 })
    .errors({ ...NOT_FOUND, BAD_REQUEST: { message: "The list is full" } })
    .input(
      slugParam
        .extend({
          id: z.uuid(),
          quantity: quantitySchema.optional(),
          priceCents: priceSchema.optional(),
        })
        .refine((value) => value.quantity !== undefined || value.priceCents !== undefined, {
          message: "Send a quantity or a price",
        }),
    ),

  stopBuying: authedRoute
    .route({ method: "DELETE", path: `${BASE}/buying/{id}`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
    .input(slugParam.extend({ id: z.uuid() })),
};
