import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";

// Relative on purpose: same-origin, so the admin session cookie rides along.
const UPLOAD_PREVIEW_PATH = "/api/admin/v1/card-submissions/upload-preview";

/** A contributor photo shows with the contributor's crop and turn applied, as it will be stored. */
export function reviewImageSrc(url: string): string {
  return isSubmissionUploadUrl(url) ? `${UPLOAD_PREVIEW_PATH}?url=${encodeURIComponent(url)}` : url;
}
