// oxlint-disable-next-line import/no-unassigned-import -- import-protection marker
import "@tanstack/react-start/client-only";
import { parseAppEnv } from "@openrift/shared/app-env";
import { SENTRY_DATA_COLLECTION } from "@openrift/shared/sentry-data-collection";
import {
  captureException,
  init,
  setUser,
  tanstackRouterBrowserTracingIntegration,
} from "@sentry/tanstackstart-react";
import type { ErrorInfo } from "react";

import { getAppDiagnostics } from "./app-diagnostics";
import { COMMIT_HASH, PROD } from "./env";
import { CHUNK_LOAD_ERROR_PATTERN, NETWORK_ERROR_MESSAGES } from "./error-text";
import { drainHydrationErrors } from "./hydration-error-buffer";
import { isKnownBot } from "./known-bot";
import { isStaleServerFnError } from "./stale-bundle-reload";

type TanstackRouter = Parameters<typeof tanstackRouterBrowserTracingIntegration>[0];

// Extension and Firefox-iOS page-script injections run in the page's own
// context, so their failures reach window.onerror indistinguishable from ours.
export const INJECTED_SCRIPT_PATTERN = /__firefox__|window\.ethereum/u;

// `@sentry/tanstackstart-react` doesn't re-export ErrorEvent/EventHint, and
// `@sentry/core` isn't a direct dep — derive both from the init signature.
type SentryBeforeSend = NonNullable<Parameters<typeof init>[0]>["beforeSend"];
type SentryErrorEvent = Parameters<NonNullable<SentryBeforeSend>>[0];
type SentryEventHint = Parameters<NonNullable<SentryBeforeSend>>[1];
type SentryBeforeBreadcrumb = NonNullable<Parameters<typeof init>[0]>["beforeBreadcrumb"];
type SentryBreadcrumb = Parameters<NonNullable<SentryBeforeBreadcrumb>>[0];

// The scanner's per-frame console lines would push every other breadcrumb out
// of an event raised on /scan. They stay in the console.
const SCAN_FRAME_LOG_PATTERN = /^\[scan\] (?:#\d+|PRINTING) /u;

export function dropScanFrameBreadcrumb(breadcrumb: SentryBreadcrumb): SentryBreadcrumb | null {
  if (breadcrumb.category === "console" && SCAN_FRAME_LOG_PATTERN.test(breadcrumb.message ?? "")) {
    return null;
  }
  return breadcrumb;
}

/**
 * A bare throw (undefined/null/"") reaches window.onerror with no stack or
 * message, so Sentry titles the issue `<unknown>`; enrich it with the route.
 */
export function enrichBareThrow(event: SentryErrorEvent, hint: SentryEventHint): SentryErrorEvent {
  const original = hint.originalException;
  if (original !== undefined && original !== null && original !== "") {
    return event;
  }
  const pathname = globalThis.location?.pathname ?? "unknown";
  const search = globalThis.location?.search ?? "";
  return {
    ...event,
    message: `Bare throw (${String(original)}) on ${pathname}`,
    // Synthesized stacktraces all point at the same capture site, so without a
    // per-route fingerprint every bare throw groups into one Sentry issue.
    fingerprint: ["bare-throw", pathname],
    tags: { ...event.tags, bare_throw: true },
    extra: {
      ...event.extra,
      pathname,
      search,
      referrer: globalThis.document?.referrer,
      thrown_value: String(original),
    },
  };
}

/**
 * A throw in beforeSend drops the event, so every enrichment stays behind this
 * catch: a broken snapshot must not take the whole report down with it.
 */
export function enrichEvent(event: SentryErrorEvent, hint: SentryEventHint): SentryErrorEvent {
  try {
    const enriched = enrichBareThrow(event, hint);
    return { ...enriched, contexts: { ...enriched.contexts, openrift: getAppDiagnostics() } };
  } catch {
    return event;
  }
}

export function initClientSentry(router: TanstackRouter): void {
  // Skip in local dev: HMR/Fast Refresh noise would drown out real issues.
  if (!PROD || isKnownBot(globalThis.navigator?.userAgent)) {
    return;
  }
  const dsn = globalThis.__OPENRIFT_CONFIG__?.sentryDsn;
  if (!dsn) {
    return;
  }

  init({
    dsn,
    release: COMMIT_HASH,
    // PROD is true for both preview and production builds, so environment is
    // sourced separately to tell them apart in Sentry.
    environment: parseAppEnv(globalThis.__OPENRIFT_CONFIG__?.appEnv),
    integrations: [
      tanstackRouterBrowserTracingIntegration(router, {
        // One span per preloaded JS chunk: about 200 per page load, which drains the span quota.
        ignoreResourceSpans: ["resource.other"],
      }),
    ],
    tracesSampleRate: 0.1,
    attachStacktrace: true,
    dataCollection: SENTRY_DATA_COLLECTION,
    beforeSend: (event, hint) =>
      isStaleServerFnError(hint.originalException) ? null : enrichEvent(event, hint),
    beforeBreadcrumb: dropScanFrameBreadcrumb,
    // Each is already handled elsewhere or external; Sentry's global handlers
    // fire before those handlers do, so they're filtered here too.
    ignoreErrors: [
      "NOT_FOUND",
      ...NETWORK_ERROR_MESSAGES,
      CHUNK_LOAD_ERROR_PATTERN,
      INJECTED_SCRIPT_PATTERN,
    ],
    // Own-origin tunnel so Firefox ETP / ad-blockers (which list
    // *.ingest.sentry.io) don't drop envelopes; the API forwards them.
    tunnel: "/api/v1/sentry-tunnel",
    // Shared openrift-ssr project also receives server-side events. Tags reach
    // only errors, attributes only spans, so both carry the service.
    initialScope: { tags: { service: "web-client" }, attributes: { service: "web-client" } },
  });

  // client.tsx buffers hydration errors that fire before this init runs;
  // flush them now that captureException is armed.
  drainHydrationErrors((entry) =>
    captureHydrationError(
      entry.error,
      { componentStack: entry.componentStack },
      entry.phase,
      entry.duringHydration,
    ),
  );
}

/**
 * Reports a React render error (hydration mismatch or error-boundary catch)
 * to Sentry. A no-op, not a throw, when called before initClientSentry runs.
 */
export function captureHydrationError(
  error: unknown,
  errorInfo: ErrorInfo,
  phase: "recoverable" | "uncaught" | "caught" = "recoverable",
  duringHydration = true,
): void {
  captureException(error, {
    tags: { hydration: duringHydration, hydration_phase: phase },
    extra: { componentStack: errorInfo.componentStack },
  });
}

export function captureClientError(error: unknown, tags: Record<string, string>): void {
  captureException(error, { tags });
}

/** The internal user id only; Sentry's PII capture stays off. */
export function setClientUser(userId: string | null): void {
  setUser(userId === null ? null : { id: userId });
}
