import { cardSubmissionsContract } from "@openrift/shared/contracts/card-submissions";
import { ERROR_CODES } from "@openrift/shared/error-codes";
import { DAY_MS } from "@openrift/shared/format-date";
import { implement } from "@orpc/server";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { keysetPage } from "../../../lib/keyset-cursor.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { orpcErrorResponse } from "../../../orpc/error-body.js";
import type { Variables } from "../../../types.js";
import { presentPendingDetail, toCardSubmissionStatus } from "../lib/card-submission-presenters.js";
import { allowanceFreesAt, submitterLimits } from "../lib/submission-limits.js";
import {
  buildUserSubmissionCard,
  submissionStamp,
  ingestUserSubmission,
} from "../services/ingest-user-submission.js";
import { uploadSubmissionPhoto } from "../services/submission-uploads.js";
import { withdrawPendingSubmission } from "../services/withdraw-pending-submission.js";

const MAX_BODY_BYTES = 256 * 1024;

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const DEFAULT_LIST_LIMIT = 25;

const os = implement(cardSubmissionsContract).$context<ApiContext>().use(requireAuthedUser);

export const cardSubmissionsRouter = {
  uploadImage: os.uploadImage.handler(async ({ input, context, errors }) => {
    if (input.file.size > MAX_UPLOAD_BYTES) {
      throw errors.PAYLOAD_TOO_LARGE();
    }

    const result = await uploadSubmissionPhoto(context.transact, context.io, {
      userId: context.userId,
      buffer: Buffer.from(await input.file.arrayBuffer()),
      now: new Date(),
      limits: await submitterLimits(context.repos, context.userId),
    });

    if (result.status === "rate_limited") {
      throw errors.TOO_MANY_REQUESTS({
        message: `You can upload up to ${result.limit} photos per day. Please try again later.`,
      });
    }
    if (result.status === "volume_limited") {
      throw errors.TOO_MANY_REQUESTS({
        message: `You can upload up to ${Math.floor(result.limitBytes / (1024 * 1024))} MB of photos per day. Please try again later.`,
      });
    }
    if (result.status === "disk_low") {
      throw errors.SERVICE_UNAVAILABLE();
    }
    if (result.status === "not_an_image") {
      throw errors.BAD_REQUEST();
    }

    return { url: result.url, width: result.width, height: result.height };
  }),

  missingImages: os.missingImages.handler(async ({ context }) => {
    const items = await context.repos.cardSubmissions.missingImagesForUser(context.userId);
    return { items };
  }),

  summary: os.summary.handler(async ({ context }) => {
    const { cardSubmissions, submissionUploads } = context.repos;
    const since = new Date(Date.now() - DAY_MS);
    const [counts, limits, window, photos] = await Promise.all([
      cardSubmissions.summaryForUser(context.userId),
      submitterLimits(context.repos, context.userId),
      cardSubmissions.recentWindowByUser(context.userId, since),
      submissionUploads.recentWindowByUser(context.userId, since),
    ]);
    return {
      ...counts,
      submissions: {
        used: window.count,
        limit: limits.count,
        freesAt: allowanceFreesAt(window.oldestAt),
      },
      photos: {
        used: photos.count,
        limit: limits.count,
        freesAt: allowanceFreesAt(photos.oldestAt),
        bytesUsed: photos.bytes,
        bytesLimit: limits.bytes,
      },
    };
  }),

  submit: os.submit.handler(async ({ input, context, errors }): Promise<{ ok: true }> => {
    const now = new Date();
    const card = buildUserSubmissionCard(input, context.userId, submissionStamp(now));

    const result = await ingestUserSubmission(context.transact, {
      userId: context.userId,
      submissionNote: input.submissionNote ?? null,
      card,
      now,
    });

    if (result.status === "rate_limited") {
      throw errors.TOO_MANY_REQUESTS({
        message: `You can submit up to ${result.limit} cards per day. Please try again later.`,
      });
    }
    if (result.status === "invalid") {
      throw errors.BAD_REQUEST({ message: result.errors.join("; ") });
    }

    // Runs after commit, outside any transaction; the service swallows its own
    // errors so a mail failure never fails an already-committed submission.
    void context.services.notifyAdminsOfCardSubmission(context.repos, {
      submitterUserId: context.userId,
      cardName: card.name,
      printings: result.printings,
      note: input.submissionNote ?? null,
      target: result.target,
    });

    return { ok: true };
  }),

  withdrawPending: os.withdrawPending.handler(async ({ input, context, errors }) => {
    const result = await withdrawPendingSubmission(
      context.transact,
      context.userId,
      input.id,
      new Date(),
    );
    if (result.status === "missing") {
      throw errors.NOT_FOUND();
    }
    if (result.status === "unavailable") {
      throw errors.CONFLICT();
    }
    return { ok: true };
  }),

  pendingDetail: os.pendingDetail.handler(async ({ input, context, errors }) => {
    const detail = await context.repos.cardSubmissions.pendingDetailForUser(
      context.userId,
      input.id,
    );
    if (!detail) {
      throw errors.NOT_FOUND();
    }
    return presentPendingDetail(detail);
  }),

  list: os.list.handler(async ({ input, context }) => {
    const limit = input.limit ?? DEFAULT_LIST_LIMIT;
    // The repo scopes by user id itself; the client never supplies one.
    const rows = await context.repos.cardSubmissions.listByUser(context.userId, {
      cursor: input.cursor ?? null,
      limit,
    });

    return keysetPage(rows, limit, toCardSubmissionStatus);
  }),
};

/** Hono matches a `use` path exactly, so the upload path needs its own body limit. */
export function mountCardSubmissionsMiddleware(app: Hono<{ Variables: Variables }>): void {
  app.use(
    "/api/v1/card-submissions",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      // Rejects before the oRPC catch-all runs, so the body is built here rather
      // than thrown as an AppError, keeping the 413 envelope shape consistent.
      onError: (c) =>
        orpcErrorResponse(c, ERROR_CODES.PAYLOAD_TOO_LARGE, "Submission exceeds 256 KB"),
    }),
  );
  app.use(
    "/api/v1/card-submissions/images",
    bodyLimit({
      maxSize: MAX_UPLOAD_BYTES,
      onError: (c) => orpcErrorResponse(c, ERROR_CODES.PAYLOAD_TOO_LARGE, "File exceeds 20 MB"),
    }),
  );
}
