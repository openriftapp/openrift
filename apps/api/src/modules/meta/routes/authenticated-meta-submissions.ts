import { metaSubmissionsContract } from "@openrift/shared/contracts/meta-submissions";
import { ERROR_CODES } from "@openrift/shared/error-codes";
import { parsePlayriftboundEventId } from "@openrift/shared/playriftbound-sync";
import { implement } from "@orpc/server";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { keysetPage } from "../../../lib/keyset-cursor.js";
import { perUserHourlyLimit } from "../../../middleware/user-rate-limit.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { orpcErrorResponse } from "../../../orpc/error-body.js";
import type { Variables } from "../../../types.js";
import { toMetaSubmission } from "../lib/meta-presenters.js";
import { toPlayriftboundImportResult } from "../lib/playriftbound-catalog-presenters.js";
import { playriftboundDepsOf } from "../services/meta-sync/index.js";

const MAX_BODY_BYTES = 128 * 1024;

const DEFAULT_LIST_LIMIT = 25;

export const EVENT_SUGGESTIONS_PER_HOUR = 10;

const os = implement(metaSubmissionsContract).$context<ApiContext>().use(requireAuthedUser);

/**
 * Auth is per procedure via `requireAuthedUser`, not Hono middleware on the
 * `/api/v1/meta` prefix: that prefix also serves anonymous archive reads.
 */
export const metaSubmissionsRouter = {
  submit: os.submit.handler(async ({ input, context, errors }) => {
    const result = await context.services.submitMetaDeck(context.transact, {
      userId: context.userId,
      metaEventId: input.metaEventId,
      proposedEvent: input.proposedEvent,
      metaEventPlayerId: input.metaEventPlayerId,
      kind: input.kind,
      playerName: input.playerName,
      rank: input.rank,
      rankIsTier: input.rankIsTier,
      wins: input.wins,
      losses: input.losses,
      draws: input.draws,
      listStatus: input.listStatus,
      cards: input.cards,
      note: input.note,
      now: new Date(),
    });

    if (result.status === "rate_limited") {
      throw errors.TOO_MANY_REQUESTS({
        message: `You already have ${result.limit} submissions awaiting review. Please wait until they are looked at.`,
      });
    }
    if (result.status === "invalid") {
      throw errors.BAD_REQUEST({ message: result.errors.join("; ") });
    }

    void context.services.notifyAdminsOfMetaSubmission(context.repos, {
      submitterUserId: context.userId,
      kind: input.kind,
      eventName: result.eventName,
      playerName: input.playerName,
      note: input.note,
    });

    return { id: result.submissionId, unresolvedNames: result.unresolvedNames };
  }),

  submitEventCorrection: os.submitEventCorrection.handler(async ({ input, context, errors }) => {
    const result = await context.services.submitMetaEventCorrection(context.transact, {
      userId: context.userId,
      metaEventId: input.metaEventId,
      fieldEdits: input.fieldEdits,
      note: input.note,
      now: new Date(),
    });

    if (result.status === "rate_limited") {
      throw errors.TOO_MANY_REQUESTS({
        message: `You already have ${result.limit} submissions awaiting review. Please wait until they are looked at.`,
      });
    }
    void context.services.notifyAdminsOfMetaSubmission(context.repos, {
      submitterUserId: context.userId,
      kind: "event_correction",
      eventName: result.eventName,
      playerName: null,
      note: input.note,
    });

    return { id: result.submissionId };
  }),

  suggestPlayriftboundEvent: os.suggestPlayriftboundEvent.handler(
    async ({ input, context, errors }) => {
      const tournamentId = parsePlayriftboundEventId(input.link);
      if (tournamentId === null) {
        throw errors.BAD_REQUEST({ message: "Paste the link of an event on playriftbound.com." });
      }
      const outcome = await context.services.runPlayriftboundImport(
        playriftboundDepsOf(context, context.log),
        tournamentId,
        "api",
      );
      if (outcome.status === "failed" || outcome.status === "unavailable") {
        context.log.warn(
          { tournamentId, errors: outcome.errors },
          "playriftbound event suggestion failed",
        );
      }
      return toPlayriftboundImportResult(outcome);
    },
  ),

  list: os.list.handler(async ({ input, context }) => {
    const limit = input.limit ?? DEFAULT_LIST_LIMIT;
    const rows = await context.repos.metaSubmissions.listByUser(context.userId, {
      cursor: input.cursor ?? null,
      limit,
    });

    const tokens = await context.repos.metaSubmissions.shareTokensForDecks(
      rows.map((row) => row.acceptedDeckId).filter((id) => id !== null),
    );

    return keysetPage(rows, limit, (row) =>
      toMetaSubmission(
        row,
        row.acceptedDeckId === null ? null : (tokens.get(row.acceptedDeckId) ?? null),
      ),
    );
  }),

  creditVisibility: os.creditVisibility.handler(async ({ context }) => {
    const visibility = await context.repos.meta.creditVisibility(context.userId);
    return { visibility: visibility ?? "hidden" };
  }),

  setCreditVisibility: os.setCreditVisibility.handler(async ({ input, context }) => {
    // Rows in `meta_credits` are left untouched; consent is read at render time.
    await context.repos.meta.setCreditVisibility(context.userId, input.visibility);
    return { visibility: input.visibility };
  }),
};

/** Scoped to the exact submission paths; `/api/v1/meta/*` also serves anonymous reads. */
export function mountMetaSubmissionsMiddleware(app: Hono<{ Variables: Variables }>): void {
  const guard = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    // Runs before the oRPC catch-all, so the 413 body is built by hand here
    // to match the envelope shape oRPC errors use.
    onError: (c) =>
      orpcErrorResponse(c, ERROR_CODES.PAYLOAD_TOO_LARGE, "Submission exceeds 128 KB"),
  });
  app.use("/api/v1/meta/submissions", guard);
  app.use("/api/v1/meta/submissions/event-corrections", guard);
  app.use(
    "/api/v1/meta/event-suggestions",
    perUserHourlyLimit(
      EVENT_SUGGESTIONS_PER_HOUR,
      `You can suggest up to ${EVENT_SUGGESTIONS_PER_HOUR} events per hour. Please try again later.`,
    ),
  );
}
