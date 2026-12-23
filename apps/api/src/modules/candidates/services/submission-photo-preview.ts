import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";

import type { Io } from "../../../io.js";
import { renderEditedImage } from "../../catalog/services/images/variants.js";
import { readSubmissionUpload } from "./submission-uploads.js";

interface UploadEdit {
  quad: ImageQuad | null;
  rotation: number;
}

export async function submissionPhotoPreview(
  io: Io,
  url: string,
  edit: UploadEdit | null,
  cacheControl: string,
): Promise<Response> {
  if (edit === null || (edit.quad === null && edit.rotation === 0)) {
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": cacheControl },
    });
  }
  const { buffer } = await readSubmissionUpload(io, url);
  const webp = await renderEditedImage(io, buffer, edit.quad, edit.rotation);
  return new Response(new Uint8Array(webp), {
    status: 200,
    headers: { "Content-Type": "image/webp", "Cache-Control": cacheControl },
  });
}
