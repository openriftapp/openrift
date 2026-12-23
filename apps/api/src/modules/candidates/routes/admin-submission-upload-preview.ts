import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";
import type { Hono } from "hono";

import { badRequest } from "../../../errors.js";
import { requireAdminSections } from "../../../middleware/require-admin.js";
import type { Variables } from "../../../types.js";
import { submissionPhotoPreview } from "../services/submission-photo-preview.js";

export const SUBMISSION_UPLOAD_PREVIEW_PATH = "/api/admin/v1/card-submissions/upload-preview";

/**
 * Binary, so not an oRPC procedure. It gates itself: the global admin
 * middleware is registered after this route wins the path match.
 */
export function mountAdminSubmissionUploadPreview(app: Hono<{ Variables: Variables }>): void {
  app.use(SUBMISSION_UPLOAD_PREVIEW_PATH, requireAdminSections("card-review", "printing-desk"));
  app.get(SUBMISSION_UPLOAD_PREVIEW_PATH, async (c) => {
    const url = c.req.query("url");
    if (url === undefined || !isSubmissionUploadUrl(url)) {
      throw badRequest("url must be a contributor photo");
    }
    const upload = await c.get("repos").submissionUploads.getByUrl(url);
    return submissionPhotoPreview(c.get("io"), url, upload, "private, max-age=3600");
  });
}
