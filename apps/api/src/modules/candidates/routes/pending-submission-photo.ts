import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";
import type { Hono } from "hono";
import { z } from "zod";

import { notFound } from "../../../errors.js";
import { getUserId } from "../../../middleware/get-user-id.js";
import { requireAuth } from "../../../middleware/require-auth.js";
import type { Variables } from "../../../types.js";
import { externalPhotoUrl } from "../lib/pending-submission-detail.js";
import { submissionPhotoPreview } from "../services/submission-photo-preview.js";

const PENDING_SUBMISSION_PHOTO_PATH = "/api/v1/card-submissions/:id/pending-photo/:sideId";

const CACHE_CONTROL = "private, max-age=3600";

const params = z.object({ id: z.uuid(), sideId: z.uuid() });

/** Binary, so not an oRPC procedure. */
export function mountPendingSubmissionPhoto(app: Hono<{ Variables: Variables }>): void {
  app.get(PENDING_SUBMISSION_PHOTO_PATH, requireAuth, async (c) => {
    const parsed = params.safeParse(c.req.param());
    const userId = getUserId(c);
    const { cardSubmissions, submissionUploads } = c.get("repos");
    const url = parsed.success
      ? await cardSubmissions.pendingSidePhotoUrl(userId, parsed.data.id, parsed.data.sideId)
      : null;
    if (url === null) {
      throw notFound("Pending submission photo not found");
    }
    if (!isSubmissionUploadUrl(url)) {
      const external = externalPhotoUrl(url);
      if (!external) {
        throw notFound("Pending submission photo not found");
      }
      c.header("Cache-Control", CACHE_CONTROL);
      return c.redirect(external.href, 302);
    }
    const upload = await submissionUploads.getByUrl(url);
    if (upload && upload.userId !== userId) {
      throw notFound("Pending submission photo not found");
    }
    return submissionPhotoPreview(c.get("io"), url, upload, CACHE_CONTROL);
  });
}
