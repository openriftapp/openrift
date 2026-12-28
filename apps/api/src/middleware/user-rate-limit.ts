import { HOUR_MS } from "@openrift/shared/format-date";
import type { Context, Hono, MiddlewareHandler } from "hono";
import { rateLimiter } from "hono-rate-limiter";

import { orpcErrorResponse } from "../orpc/error-body.js";
import type { Variables } from "../types.js";
import { resolveSession } from "./load-session.js";

type Ctx = Context<{ Variables: Variables }>;

/**
 * In-memory, per API process. Must be registered before the oRPC catch-all. Hono matches
 * a path exactly while oRPC ignores a trailing slash, so both forms share the limiter.
 */
export function mountPerUserHourlyLimit(
  app: Hono<{ Variables: Variables }>,
  path: string,
  limit: number,
  message: string,
): void {
  const limiter = perUserHourlyLimit(limit, message);
  app.use(path, limiter);
  app.use(`${path}/`, limiter);
}

function perUserHourlyLimit(
  limit: number,
  message: string,
): MiddlewareHandler<{ Variables: Variables }> {
  return rateLimiter<{ Variables: Variables }>({
    windowMs: HOUR_MS,
    limit,
    standardHeaders: "draft-6",
    // Signed-out requests pass through so the router answers them with its own 401.
    skip: async (c: Ctx) => {
      if (c.req.method !== "POST") {
        return true;
      }
      await resolveSession(c);
      return !c.get("user");
    },
    keyGenerator: (c: Ctx) => c.get("user")?.id ?? "anonymous",
    handler: (c: Ctx) => orpcErrorResponse(c, "TOO_MANY_REQUESTS", message),
  });
}
