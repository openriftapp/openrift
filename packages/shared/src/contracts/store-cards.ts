import { z } from "zod";

import { authedRoute } from "./_base.js";

const TAG = "Store management";
const BASE = "/api/v1/stores/{slug}/cards";

export const STORE_CARD_QUANTITY_MAX = 99;
/** Copies for sale of one printing. */
export const STORE_CARD_STOCK_MAX = 500;
export const STORE_CARD_PRICE_MAX_CENTS = 10_000_000;

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const quantitySchema = z.number().int().min(1).max(STORE_CARD_QUANTITY_MAX);
const priceSchema = z.number().int().min(1).max(STORE_CARD_PRICE_MAX_CENTS).nullable();
const copyIdsSchema = z.array(z.uuid()).min(1).max(STORE_CARD_STOCK_MAX);
const NOT_FOUND = { NOT_FOUND: { message: "Store or card not found" } };

export const storeCurrencySchema = z.enum(["EUR", "USD"]);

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

export const storeCardsResponseSchema = z.object({
  storeName: z.string(),
  currency: storeCurrencySchema,
  selling: z.array(storeSellingSchema),
  buying: z.array(storeBuyingSchema),
});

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

  setSellingPrice: authedRoute
    .route({ method: "POST", path: `${BASE}/selling/price`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
    .input(slugParam.extend({ copyIds: copyIdsSchema, priceCents: priceSchema })),

  stopSelling: authedRoute
    .route({ method: "POST", path: `${BASE}/selling/remove`, tags: [TAG], successStatus: 204 })
    .errors({ ...NOT_FOUND, CONFLICT: { message: "A copy is reserved in a trade" } })
    .input(slugParam.extend({ copyIds: copyIdsSchema })),

  /** For a card the store buys already, the quantity is added and a null price changes nothing. */
  buy: authedRoute
    .route({ method: "POST", path: `${BASE}/buying`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
    .input(
      slugParam.extend({
        target: z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("card"), cardId: z.uuid() }),
          z.object({ kind: z.literal("printing"), printingId: z.uuid() }),
        ]),
        quantity: quantitySchema,
        priceCents: priceSchema,
      }),
    ),

  updateBuying: authedRoute
    .route({ method: "PATCH", path: `${BASE}/buying/{id}`, tags: [TAG], successStatus: 204 })
    .errors(NOT_FOUND)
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
