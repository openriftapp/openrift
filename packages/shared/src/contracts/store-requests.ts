import { z } from "zod";

import { authedRoute } from "./_base.js";
import { cardTradeResponseSchema } from "./card-trades.js";
import { STORE_CARD_QUANTITY_MAX } from "./store-cards.js";

const BASE = "/api/v1/stores/{slug}/requests";
const STAFF_TAG = "Store management";

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const quantitySchema = z.number().int().min(1).max(STORE_CARD_QUANTITY_MAX);

const sellingLineSchema = z.object({
  list: z.literal("selling"),
  printingId: z.uuid(),
  condition: z.string().max(50).nullable(),
  priceCents: z.number().int().nullable(),
  quantity: quantitySchema,
});

const buyingLineSchema = z.object({
  list: z.literal("buying"),
  wantedPrintingId: z.uuid().nullable(),
  cardId: z.uuid(),
  printingId: z.uuid(),
  quantity: quantitySchema,
});

export const storeRequestLineSchema = z.discriminatedUnion("list", [
  sellingLineSchema,
  buyingLineSchema,
]);

export const storeRequestSchema = cardTradeResponseSchema.extend({
  staffName: z.string().nullable(),
  condition: z.string().nullable(),
  priceCents: z.number().int().nullable(),
});

export const storeRequestListResponseSchema = z.object({ items: z.array(storeRequestSchema) });

const tradeParam = slugParam.extend({ id: z.uuid() });
const staffErrors = {
  NOT_FOUND: { message: "Store or request not found" },
  CONFLICT: { message: "The request has changed" },
};

export const storeRequestsContract = {
  send: authedRoute
    .route({ method: "POST", path: BASE, tags: ["Stores"], successStatus: 201 })
    .errors({
      NOT_FOUND: { message: "Store or card not found" },
      FORBIDDEN: { message: "Only members of the store's groups can send requests" },
      BAD_REQUEST: { message: "More copies than the list holds" },
      CONFLICT: { message: "The card is gone, or a request for it is open already" },
    })
    .input(slugParam.extend({ line: storeRequestLineSchema }))
    .output(cardTradeResponseSchema),

  list: authedRoute
    .route({ method: "GET", path: BASE, tags: [STAFF_TAG] })
    .errors({ NOT_FOUND: { message: "Store not found" } })
    .input(slugParam)
    .output(storeRequestListResponseSchema),

  accept: authedRoute
    .route({ method: "POST", path: `${BASE}/{id}/accept`, tags: [STAFF_TAG] })
    .errors(staffErrors)
    .input(tradeParam)
    .output(storeRequestSchema),

  decline: authedRoute
    .route({ method: "POST", path: `${BASE}/{id}/decline`, tags: [STAFF_TAG] })
    .errors(staffErrors)
    .input(tradeParam)
    .output(storeRequestSchema),

  cancel: authedRoute
    .route({ method: "POST", path: `${BASE}/{id}/cancel`, tags: [STAFF_TAG] })
    .errors(staffErrors)
    .input(tradeParam)
    .output(storeRequestSchema),

  settle: authedRoute
    .route({ method: "POST", path: `${BASE}/{id}/settle`, tags: [STAFF_TAG] })
    .errors(staffErrors)
    .input(tradeParam)
    .output(storeRequestSchema),
};

export type StoreRequestLine = z.infer<typeof storeRequestLineSchema>;
export type StoreRequest = z.infer<typeof storeRequestSchema>;
export type StoreRequestListResponse = z.infer<typeof storeRequestListResponseSchema>;
