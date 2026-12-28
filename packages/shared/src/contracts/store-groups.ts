import { z } from "zod";

import { authedRoute } from "./_base.js";
import { nameField } from "./fields.js";

const TAG = "Store management";
const BASE = "/api/v1/stores/{slug}";

const slugParam = z.object({ slug: z.string().min(1).max(100) });
const groupParam = slugParam.extend({ groupId: z.uuid() });
const NOT_FOUND = { NOT_FOUND: { message: "Store or group not found" } };

export const storeGroupsResponseSchema = z.object({
  storeName: z.string(),
  /** Only owners decide about offered groups and open a group to everyone. */
  isOwner: z.boolean(),
  groups: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      memberCount: z.number().int(),
      isOpen: z.boolean(),
      pendingRequestCount: z.number().int(),
    }),
  ),
  offers: z.array(
    z.object({
      groupId: z.string(),
      name: z.string(),
      memberCount: z.number().int(),
      offeredBy: z.string().nullable(),
    }),
  ),
});

const groupSlugResponseSchema = z.object({ groupSlug: z.string() });

export const storeGroupsContract = {
  list: authedRoute
    .route({ method: "GET", path: `${BASE}/groups`, tags: [TAG] })
    .errors(NOT_FOUND)
    .input(slugParam)
    .output(storeGroupsResponseSchema),

  create: authedRoute
    .route({ method: "POST", path: `${BASE}/groups`, tags: [TAG] })
    .errors({
      ...NOT_FOUND,
      FORBIDDEN: { message: "Only an owner of the store can open a group to everyone" },
    })
    .input(slugParam.extend({ name: nameField(60), isOpen: z.boolean() }))
    .output(groupSlugResponseSchema),

  acceptOffer: authedRoute
    .route({ method: "POST", path: `${BASE}/group-offers/{groupId}`, tags: [TAG] })
    .errors({ ...NOT_FOUND, FORBIDDEN: { message: "Only an owner of the store can accept" } })
    .input(groupParam)
    .output(groupSlugResponseSchema),

  declineOffer: authedRoute
    .route({
      method: "DELETE",
      path: `${BASE}/group-offers/{groupId}`,
      tags: [TAG],
      successStatus: 204,
    })
    .errors({ ...NOT_FOUND, FORBIDDEN: { message: "Only an owner of the store can decline" } })
    .input(groupParam),

  /** Joins an open group at once, and sends a request to any other. */
  join: authedRoute
    .route({ method: "POST", path: `${BASE}/groups/{groupId}/join`, tags: [TAG] })
    .errors({ ...NOT_FOUND, CONFLICT: { message: "You are already a member of that group" } })
    .input(groupParam)
    .output(z.object({ hasJoined: z.boolean() })),
};
