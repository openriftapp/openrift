import { cardSubmissionsContract } from "@openrift/shared/contracts/card-submissions";
import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";
import { ERROR_CODES } from "@openrift/shared/error-codes";
import { DAY_MS } from "@openrift/shared/format-date";
import { implement } from "@orpc/server";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";

import { notFound } from "../../../errors.js";
import { keysetPage } from "../../../lib/keyset-cursor.js";
import { getUserId } from "../../../middleware/get-user-id.js";
import { requireAuth } from "../../../middleware/require-auth.js";
import { requireAuthedUser } from "../../../orpc/base.js";
import type { ApiContext } from "../../../orpc/context.js";
import { orpcErrorResponse } from "../../../orpc/error-body.js";
import type { Variables } from "../../../types.js";
import { renderEditedImage } from "../../catalog/services/images/variants.js";
import { toCardSubmissionStatus } from "../lib/card-submission-presenters.js";
import { allowanceFreesAt, submitterLimits } from "../lib/submission-limits.js";
import {
  buildUserSubmissionCard,
  submissionStamp,
  ingestUserSubmission,
} from "../services/ingest-user-submission.js";
import {
  updatePendingSubmission,
  withdrawPendingSubmission,
} from "../services/pending-submission-changes.js";
import { readSubmissionUpload, uploadSubmissionPhoto } from "../services/submission-uploads.js";

const MAX_BODY_BYTES = 256 * 1024;

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const DEFAULT_LIST_LIMIT = 25;
const PENDING_PHOTO_PATH = "/api/v1/card-submissions/:id/pending-photo/:sideId";
const pendingPhotoParams = z.object({ id: z.uuid(), sideId: z.uuid() });

function photoKind(imageUrl: string | null): "upload" | "link" | null {
  if (imageUrl === null) {
    return null;
  }
  if (isSubmissionUploadUrl(imageUrl)) {
    return "upload";
  }
  return externalPhotoUrl(imageUrl) ? "link" : null;
}

function externalPhotoUrl(imageUrl: string): URL | null {
  const url = URL.parse(imageUrl);
  return url?.protocol === "https:" && !url.username && !url.password ? url : null;
}

function submittedSide<
  T extends { imageUrl: string | null; faceId: string | null; printingId: string | null },
>({ imageUrl, faceId, printingId: _printingId, ...side }: T) {
  return { ...side, photo: photoKind(imageUrl), linkedFace: faceId !== null };
}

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

  updatePending: os.updatePending.handler(async ({ input, context, errors }) => {
    const result = await updatePendingSubmission(
      context.transact,
      context.userId,
      input,
      new Date(),
    );
    if (result.status === "missing") {
      throw errors.NOT_FOUND();
    }
    if (result.status === "unavailable") {
      throw errors.CONFLICT();
    }
    if (result.status === "invalid") {
      throw errors.BAD_REQUEST({ message: result.errors.join("; ") });
    }
    if (result.status === "rate_limited") {
      throw errors.CONFLICT();
    }
    return { ok: true };
  }),

  withdrawPending: os.withdrawPending.handler(async ({ input, context, errors }) => {
    const result = await withdrawPendingSubmission(
      context.transact,
      context.userId,
      input,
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
    return {
      card: detail.card,
      revision: detail.revision,
      editable: detail.editable,
      printings: detail.printings.map(({ otherSide, ...printing }) => ({
        ...submittedSide(printing),
        otherSide: otherSide && submittedSide(otherSide),
      })),
    };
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

/** Keep the edited preview behind the same ownership and pending check as the details. */
function mountPendingSubmissionPhoto(app: Hono<{ Variables: Variables }>): void {
  app.get(PENDING_PHOTO_PATH, requireAuth, async (c) => {
    const params = pendingPhotoParams.safeParse(c.req.param());
    if (!params.success) {
      throw notFound("Pending submission photo not found");
    }
    const { cardSubmissions, submissionUploads } = c.get("repos");
    const userId = getUserId(c);
    const detail = await cardSubmissions.pendingDetailForUser(userId, params.data.id);
    const side = detail?.printings
      .flatMap((printing) => (printing.otherSide ? [printing, printing.otherSide] : [printing]))
      .find((printing) => printing.id === params.data.sideId);
    if (!side?.imageUrl) {
      throw notFound("Pending submission photo not found");
    }
    if (!isSubmissionUploadUrl(side.imageUrl)) {
      const url = externalPhotoUrl(side.imageUrl);
      if (!url) {
        throw notFound("Pending submission photo not found");
      }
      c.header("Cache-Control", "private, no-store");
      return c.redirect(url.href, 302);
    }
    const upload = await submissionUploads.getByUrl(side.imageUrl);
    if (upload && upload.userId !== userId) {
      throw notFound("Pending submission photo not found");
    }
    if (!upload || (upload.quad === null && upload.rotation === 0)) {
      c.header("Cache-Control", "private, no-store");
      return c.redirect(side.imageUrl, 302);
    }
    const io = c.get("io");
    const { buffer } = await readSubmissionUpload(io, side.imageUrl);
    const preview = await renderEditedImage(io, buffer, upload.quad, upload.rotation);
    return new Response(new Uint8Array(preview), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store" },
    });
  });
}

/** Hono matches a `use` path exactly, so the upload path needs its own body limit. */
export function mountCardSubmissionsMiddleware(app: Hono<{ Variables: Variables }>): void {
  mountPendingSubmissionPhoto(app);
  const limitSubmissionBody = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    // Reject before the oRPC catch-all with the same error envelope.
    onError: (c) =>
      orpcErrorResponse(c, ERROR_CODES.PAYLOAD_TOO_LARGE, "Submission exceeds 256 KB"),
  });
  app.use("/api/v1/card-submissions", limitSubmissionBody);
  app.use("/api/v1/card-submissions/:id", (c, next) =>
    c.req.method === "PATCH" ? limitSubmissionBody(c, next) : next(),
  );
  app.use(
    "/api/v1/card-submissions/images",
    bodyLimit({
      maxSize: MAX_UPLOAD_BYTES,
      onError: (c) => orpcErrorResponse(c, ERROR_CODES.PAYLOAD_TOO_LARGE, "File exceeds 20 MB"),
    }),
  );
}
