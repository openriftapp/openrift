import { swaggerUI } from "@hono/swagger-ui";
import { ERROR_CODES } from "@openrift/shared/error-codes";
import { MINUTE_MS } from "@openrift/shared/format-date";
import type { Logger } from "@openrift/shared/logger";
import type { ApiErrorResponse } from "@openrift/shared/types/api/error";
import * as Sentry from "@sentry/bun";
import { isAPIError } from "better-auth/api";
import { Hono } from "hono";
import type { Context } from "hono";
import { rateLimiter } from "hono-rate-limiter";
import { cors } from "hono/cors";
import { etag } from "hono/etag";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { Kysely } from "kysely";
import { z } from "zod";

import { matchOrigin, pathMatcher } from "./cors.js";
import type { Database } from "./db/tables.js";
import type { Services } from "./deps.js";
import { createRepos, createServices, createTransact } from "./deps.js";
import { createEmailDeps } from "./email.js";
import type { SendEmail } from "./email.js";
import { AppError, BusyError, codeForStatus } from "./errors.js";
import { defaultIo } from "./io.js";
import type { Io } from "./io.js";
import { ADMIN_API_PREFIX } from "./lib/admin-api-prefix.js";
import { clientAddress } from "./lib/client-address.js";
import { apiKeyGate } from "./middleware/api-key-gate.js";
import { loadSession } from "./middleware/load-session.js";
import { createMetricsMiddleware } from "./middleware/metrics.js";
import { otelRequestMiddleware } from "./middleware/otel-request.js";
import { requireAdmin, sectionsFromRoute } from "./middleware/require-admin.js";
import { versionHeadersMiddleware } from "./middleware/version-headers.js";
import { mountAdminSubmissionUploadPreview } from "./modules/candidates/routes/admin-submission-upload-preview.js";
import { mountCardSubmissionsMiddleware } from "./modules/candidates/routes/authenticated-card-submissions.js";
import { mountPendingSubmissionPhoto } from "./modules/candidates/routes/pending-submission-photo.js";
import { mountAdminPrintingPostImage } from "./modules/catalog/routes/admin-printing-post-image.js";
import { createPublicChatRoute } from "./modules/chat/routes/public-chat.js";
import { collectionImageRoute } from "./modules/collections/routes/authenticated-collection-image.js";
import { deckImageRoute } from "./modules/decks/routes/authenticated-deck-image.js";
import { mountFriendGroupBannerMiddleware } from "./modules/groups/routes/authenticated-friend-groups-banner.js";
import { mountStoreOffersMiddleware } from "./modules/groups/routes/authenticated-friend-groups-members.js";
import { publicFriendGroupCalendarFeedsRoute } from "./modules/groups/routes/public-friend-group-calendar-feeds.js";
import { listImageRoute } from "./modules/lists/routes/authenticated-list-image.js";
import { mountMetaSubmissionsMiddleware } from "./modules/meta/routes/authenticated-meta-submissions.js";
import { mountScanReportsMiddleware } from "./modules/scan/routes/authenticated-scan-reports.js";
import { mountBoardStatesRateLimit } from "./modules/stage/routes/authenticated-board-states-rate-limit.js";
import { tierListImageRoute } from "./modules/stage/routes/authenticated-tier-list-image.js";
import { publicStoreCalendarRoute } from "./modules/stores/routes/public-store-calendar.js";
import { mountStoreListApiLimit } from "./modules/stores/routes/store-list-api.js";
import {
  mountStoreClaimsMiddleware,
  mountStoreLogoMiddleware,
} from "./modules/stores/routes/store-management.js";
import { mountAdminSentryTest } from "./modules/system/routes/admin-sentry-test.js";
import { healthRoute } from "./modules/system/routes/public-health.js";
import { publicOembedRoute } from "./modules/system/routes/public-oembed.js";
import { sentryTunnelRoute } from "./modules/system/routes/public-sentry-tunnel.js";
import { publicShareImagesRoute } from "./modules/system/routes/public-share-images.js";
import {
  SWAGGER_ASSETS_BASE_URL,
  swaggerAssetsRoute,
} from "./modules/system/routes/public-swagger-assets.js";
import type { JobScheduler } from "./modules/system/services/job-scheduler.js";
import { renderPoolStats } from "./modules/system/services/render-pool.js";
import { mountDeckCheckIngestMiddleware } from "./modules/tournaments/routes/public-deck-check-ingest.js";
import { mapAuthError } from "./modules/users/lib/better-auth-error.js";
import { unsubscribeOneClickRoute } from "./modules/users/routes/public-unsubscribe-one-click.js";
import { buildAdminDoc, buildDeveloperDoc, buildPublicDoc } from "./openapi-doc.js";
import {
  DEVELOPER_API_PATHS,
  ETAG_PATHS,
  immutableWhenVersionMatches,
  VIEWER_VARYING_PATHS,
} from "./orpc/cache-policy.js";
import { buildApiContext } from "./orpc/context.js";
import { orpcErrorResponse } from "./orpc/error-body.js";
import { createApiHandler, createApiRouteResolver } from "./orpc/router.js";
import type { Auth, Config, Variables } from "./types.js";

export interface AppDeps {
  db: Kysely<Database>;
  auth: Auth;
  config: Config;
  log: Logger;
  io?: Io;
  services?: Partial<Services>;
  scheduler?: JobScheduler;
  sendEmail?: SendEmail;
  /** The pool without request timeouts; work started through `runJobAsync` reads and writes through it. */
  backgroundDb?: Kysely<Database>;
}

const authRateLimit = rateLimiter<{ Variables: Variables }>({
  windowMs: MINUTE_MS,
  limit: 10,
  standardHeaders: "draft-6",
  keyGenerator: clientAddress,
});

/** The origin a browser reached the API through; undefined when no proxy forwarded the scheme. */
function publicOrigin(c: Context): string | undefined {
  const proto = c.req.header("x-forwarded-proto");
  const host = c.req.header("host");
  return proto && host ? `${proto}://${host}` : undefined;
}

const isDeveloperApiPath = pathMatcher(DEVELOPER_API_PATHS);

const rateLimitedAuthPrefixes = [
  "/api/auth/sign-in",
  "/api/auth/sign-up",
  "/api/auth/email-otp",
  "/api/auth/forget-password",
  "/api/auth/request-password-reset",
  "/api/auth/reset-password",
  "/api/auth/send-verification-email",
  "/api/auth/change-email",
  "/api/auth/change-password",
  "/api/auth/delete-user",
  "/api/auth/verify-password",
];

export function createApp(deps: AppDeps) {
  const { db, auth, config, log } = deps;
  const built = createServices(
    deps.sendEmail ? createEmailDeps(config, deps.sendEmail, log) : undefined,
  );
  const services: Services = deps.services ? { ...built, ...deps.services } : built;

  const app = new Hono<{ Variables: Variables }>();

  const repos = createRepos(db);
  const transact = createTransact(db);
  const backgroundRepos = deps.backgroundDb ? createRepos(deps.backgroundDb) : repos;
  const backgroundTransact = deps.backgroundDb ? createTransact(deps.backgroundDb) : transact;

  // oRPC encodes handler throws into a Response, so they never reach the Hono `onError` below.
  const apiHandler = createApiHandler(log);
  const resolveApiRoute = createApiRouteResolver();

  // oxlint-disable-next-line promise/prefer-await-to-callbacks -- Hono's onError API takes a callback
  app.onError((err, c) => {
    if (err instanceof BusyError) {
      c.header("Retry-After", String(err.retryAfterSeconds));
      const body: ApiErrorResponse = { error: err.message, code: err.code };
      return c.json(body, 503);
    }

    if (err instanceof AppError) {
      if (err.status >= 500) {
        Sentry.captureException(err, { extra: { method: c.req.method, path: c.req.path } });
        log.error({ err, method: c.req.method, path: c.req.path }, "AppError 5xx");
      }
      const body: ApiErrorResponse = { error: err.message, code: err.code };
      if (config.isDev && err.details !== undefined) {
        body.details = err.details;
      }
      return c.json(body, err.status as ContentfulStatusCode);
    }

    if (err instanceof z.core.$ZodError) {
      const body: ApiErrorResponse = {
        error: "Invalid request body",
        code: ERROR_CODES.VALIDATION_ERROR,
        details: err.issues.map((i) => ({ path: i.path, message: i.message })),
      };
      return c.json(body, 400);
    }

    if (err instanceof HTTPException) {
      const body: ApiErrorResponse = { error: err.message, code: codeForStatus(err.status) };
      return c.json(body, err.status);
    }

    if (err instanceof SyntaxError) {
      return c.json({ error: "Invalid JSON in request body", code: ERROR_CODES.BAD_REQUEST }, 400);
    }

    // better-auth throws better-call's APIError, a plain Error subclass matching none of the branches above.
    if (isAPIError(err)) {
      const { status, code, message, retryAfterSeconds } = mapAuthError(err);
      if (status >= 500) {
        Sentry.captureException(err, { extra: { method: c.req.method, path: c.req.path } });
        log.error({ err, method: c.req.method, path: c.req.path }, "better-auth APIError 5xx");
      }
      const body: ApiErrorResponse = { error: message, code };
      const headers =
        retryAfterSeconds === undefined ? undefined : { "Retry-After": String(retryAfterSeconds) };
      return c.json(body, status as ContentfulStatusCode, headers);
    }

    Sentry.captureException(err, { extra: { method: c.req.method, path: c.req.path } });
    log.error({ err, method: c.req.method, path: c.req.path }, "Unhandled error");
    const body: ApiErrorResponse = {
      error: "Internal server error",
      code: ERROR_CODES.INTERNAL_ERROR,
    };
    if (config.isDev) {
      body.details = { message: err.message, stack: err.stack };
    }
    return c.json(body, 500);
  });

  app.notFound((c) => {
    if (c.req.path.startsWith("/api/")) {
      return orpcErrorResponse(c, ERROR_CODES.NOT_FOUND, "Not found");
    }
    return c.text("Not Found", 404);
  });

  // Registered before metrics + deps + auth middlewares so they all run inside this span.
  app.use("/api/*", otelRequestMiddleware);

  // Registered after otelRequestMiddleware so exemplars carry the active span's trace ID.
  const { printMetrics, registerMetrics } = createMetricsMiddleware({
    renderStats: renderPoolStats,
  });
  app.use("*", registerMetrics);
  app.get("/metrics", printMetrics);

  // CORS runs first so preflight OPTIONS requests are handled before any other work.
  // Developer endpoints are open to any site without credentials: Cloudflare ignores
  // `Vary: Origin`, so an echoed per-origin header would be cached for every caller.
  const exposeHeaders = ["X-Build-Id", "X-Api-Format"];
  const credentialedCors = cors({
    credentials: true,
    origin: (origin) => matchOrigin(origin, config.corsOrigin),
    exposeHeaders,
  });
  const publicCors = cors({ exposeHeaders });
  app.use("/api/*", (c, next) =>
    isDeveloperApiPath(c.req.path) ? publicCors(c, next) : credentialedCors(c, next),
  );

  app.use("/api/*", versionHeadersMiddleware(config.buildId));

  if (config.logRequests) {
    app.use("/api/*", async (c, next) => {
      const start = performance.now();
      const reqSize = Number(c.req.header("content-length") ?? 0);
      await next();
      const ms = (performance.now() - start).toFixed(0);
      // Bun sets Content-Length only when serializing to the socket, downstream of here.
      let resSize = Number(c.res.headers.get("content-length") ?? 0);
      if (config.isDev && resSize === 0) {
        const buffered = await c.res.clone().arrayBuffer();
        resSize = buffered.byteLength;
      }
      const fmtSize = (bytes: number) =>
        bytes < 1024 ? `${bytes}B` : `${(bytes / 1024).toFixed(1)}KB`;
      const parts = [`${c.req.method} ${c.req.path} ${c.res.status} ${ms}ms`];
      if (reqSize > 0) {
        parts.push(`req=${fmtSize(reqSize)}`);
      }
      if (resSize > 0) {
        parts.push(`res=${fmtSize(resSize)}`);
      }
      log.info(parts.join(" "));
    });
  }

  const MAX_BODY_LOG_BYTES = 10_000;
  const truncateBody = (text: string) =>
    text.length > MAX_BODY_LOG_BYTES
      ? `${text.slice(0, MAX_BODY_LOG_BYTES)}... [truncated ${text.length - MAX_BODY_LOG_BYTES} bytes]`
      : text;
  const isTextualContentType = (contentType: string) =>
    contentType.includes("json") ||
    contentType.includes("text") ||
    contentType.includes("urlencoded");

  if (config.logRequestBodies) {
    app.use("/api/*", async (c, next) => {
      const method = c.req.method;
      const path = c.req.path;
      const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
      // Skip auth endpoints to avoid logging credentials (passwords, OTPs, tokens).
      if (hasBody && !path.startsWith("/api/auth/")) {
        const contentType = c.req.header("content-type") ?? "";
        if (isTextualContentType(contentType)) {
          try {
            const text = await c.req.raw.clone().text();
            if (text.length > 0) {
              log.info({ method, path, body: truncateBody(text) }, "Request body");
            }
          } catch (error) {
            log.warn({ err: error, method, path }, "Failed to read request body for logging");
          }
        }
      }
      await next();
    });
  }

  if (config.logResponseBodies) {
    app.use("/api/*", async (c, next) => {
      await next();
      const method = c.req.method;
      const path = c.req.path;
      // Skip auth endpoints to avoid logging session tokens/cookies in responses.
      if (path.startsWith("/api/auth/")) {
        return;
      }
      const contentType = c.res.headers.get("content-type") ?? "";
      if (!isTextualContentType(contentType)) {
        return;
      }
      try {
        const text = await c.res.clone().text();
        if (text.length > 0) {
          log.info(
            { method, path, status: c.res.status, body: truncateBody(text) },
            "Response body",
          );
        }
      } catch (error) {
        log.warn({ err: error, method, path }, "Failed to read response body for logging");
      }
    });
  }

  app.use("/api/*", async (c, next) => {
    c.set("io", deps.io ?? defaultIo);
    c.set("auth", auth);
    c.set("config", config);
    c.set("repos", repos);
    c.set("services", services);
    c.set("transact", transact);
    c.set("backgroundRepos", backgroundRepos);
    c.set("backgroundTransact", backgroundTransact);
    c.set("scheduler", deps.scheduler ?? null);
    c.set("log", log.child({ method: c.req.method }));
    await next();
  });

  app.use("/api/*", apiKeyGate(resolveApiRoute));

  app.use("/api/auth/*", async (c, next) => {
    if (
      !config.authRateLimitDisabled &&
      rateLimitedAuthPrefixes.some((p) => c.req.path.startsWith(p))
    ) {
      return authRateLimit(c, next);
    }
    await next();
  });

  // Split into separate .get/.post — app.on() with method arrays + ** wildcards
  // breaks Hono's router when other routes use fixed+param paths (e.g.
  // /copies/move alongside /copies/:id).
  app.get("/api/auth/*", (c) => auth.handler(c.req.raw));
  app.post("/api/auth/*", (c) => auth.handler(c.req.raw));

  app.get("/api/doc", async (c) => c.json(await buildPublicDoc()));
  // Admin doc + UI are intentionally public (no requireAdmin in front): every operation
  // under /api/admin/v1 is still gated by the admin middleware on that sub-app.
  app.get("/api/admin/doc", async (c) => c.json(await buildAdminDoc()));
  app.get("/api/developers/doc", async (c) => c.json(await buildDeveloperDoc(publicOrigin(c))));
  // baseUrl must not point at the default jsDelivr CDN: the site CSP blocks it.
  app.get("/api/ui", swaggerUI({ url: "/api/doc", baseUrl: SWAGGER_ASSETS_BASE_URL }));
  app.get("/api/admin/ui", swaggerUI({ url: "/api/admin/doc", baseUrl: SWAGGER_ASSETS_BASE_URL }));
  app.get(
    "/api/developers/ui",
    swaggerUI({ url: "/api/developers/doc", baseUrl: SWAGGER_ASSETS_BASE_URL, deepLinking: true }),
  );

  // Registered before the oRPC catch-all so these plain-Hono routes win the path match.
  mountAdminSentryTest(app);
  mountAdminPrintingPostImage(app);
  mountAdminSubmissionUploadPreview(app);
  mountPendingSubmissionPhoto(app);
  app
    .route("/api", healthRoute)
    .route("/api", swaggerAssetsRoute)
    .route("/api/v1", publicShareImagesRoute)
    .route("/api/v1", publicOembedRoute)
    .route("/api/v1", createPublicChatRoute(repos))
    .route("/api/v1", sentryTunnelRoute)
    .route("/api/v1", unsubscribeOneClickRoute)
    .route("/api/v1", publicFriendGroupCalendarFeedsRoute)
    .route("/api/v1", publicStoreCalendarRoute)
    .route("/api/v1", listImageRoute)
    .route("/api/v1", collectionImageRoute)
    .route("/api/v1", deckImageRoute)
    .route("/api/v1", tierListImageRoute);

  app.use(`${ADMIN_API_PREFIX}/*`, requireAdmin(sectionsFromRoute(resolveApiRoute)));
  for (const path of VIEWER_VARYING_PATHS) {
    app.use(path, loadSession);
  }
  // These return a different body per auth state on the same URL; loadSession sets
  // `Vary: Cookie` so a shared cache can't conflate the responses.
  app.use("/api/v1/friend-groups/preview", loadSession);
  app.use("/api/v1/tournaments/submit/*", loadSession);
  app.use("/api/v1/tournaments/staff-invite/*", loadSession);
  mountDeckCheckIngestMiddleware(app);
  mountCardSubmissionsMiddleware(app);
  mountFriendGroupBannerMiddleware(app);
  mountStoreClaimsMiddleware(app);
  mountStoreOffersMiddleware(app);
  mountStoreLogoMiddleware(app);
  mountStoreListApiLimit(app);
  mountScanReportsMiddleware(app);
  mountBoardStatesRateLimit(app);
  mountMetaSubmissionsMiddleware(app);
  for (const path of ETAG_PATHS) {
    // immutableWhenVersionMatches reads the ETag header etag() sets, so it must run
    // after etag()'s post-processing despite being registered first.
    app.use(path, immutableWhenVersionMatches);
    app.use(path, etag());
  }

  app.all("/api/*", async (c, next) => {
    const apiContext = buildApiContext(c);
    // oRPC matches on the contract's declared method, so a HEAD never matches a GET route.
    // RFC 9110 defines HEAD as GET without a body, so run it as GET and drop the body.
    const isHead = c.req.method === "HEAD";
    const request = isHead
      ? new Request(c.req.raw.url, { method: "GET", headers: c.req.raw.headers })
      : c.req.raw;
    const { matched, response } = await apiHandler.handle(request, { context: apiContext });
    if (!matched || !response) {
      return next();
    }
    const apiRoute = await resolveApiRoute(request.method, new URL(request.url).pathname);
    c.set("apiRoute", apiRoute?.path);
    // The method guard keeps a private mutation sharing a cacheable prefix (e.g. POST
    // /decks/share/{token}/clone under the public /decks/share/ read) from being cached.
    if (response.ok && (c.req.method === "GET" || isHead) && apiContext.cacheControl) {
      response.headers.set("Cache-Control", apiContext.cacheControl);
    }
    // Must be set before `etag()` sees the response, or etag() hashes the body instead.
    if (
      response.ok &&
      (c.req.method === "GET" || isHead) &&
      apiContext.response.etag !== undefined
    ) {
      response.headers.set("ETag", `"${apiContext.response.etag}"`);
    }
    if (apiContext.retryAfterSeconds !== undefined) {
      response.headers.set("Retry-After", String(apiContext.retryAfterSeconds));
    }
    if (!isHead) {
      return response;
    }
    // Cancel the unread body so the stream isn't left dangling.
    void response.body?.cancel();
    return new Response(null, {
      status: response.status,
      statusText: response.statusText,
      headers: [...response.headers],
    });
  });

  return app;
}
