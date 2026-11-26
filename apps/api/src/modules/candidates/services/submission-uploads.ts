import { extname, join } from "node:path";

import { isSubmissionUploadUrl } from "@openrift/shared/contribute-schema";
import { DAY_MS } from "@openrift/shared/format-date";
import { errorMessage } from "@openrift/shared/strings";

import type { Repos, Transact } from "../../../deps.js";
import type { Io } from "../../../io.js";
import type {
  EncodedImage,
  MediaUploadLimits,
  MediaUploadResult,
} from "../../../lib/media-upload.js";
import { createMediaUploadStore } from "../../../lib/media-upload.js";

const MAX_EDGE_PX = 4000;

const SWEEP_GRACE_DAYS = 7;

const JPEG_QUALITY = 92;

export type SubmissionUploadResult = MediaUploadResult;

interface SaveSubmissionUploadArgs {
  userId: string;
  buffer: Buffer;
  now: Date;
}

async function reencode(io: Io, buffer: Buffer): Promise<EncodedImage | null> {
  try {
    const { format } = await io.sharp(buffer).metadata();
    if (!format) {
      return null;
    }
    // Re-encoding is what drops EXIF, GPS included: sharp writes no metadata
    // unless asked to.
    const pipeline = io
      .sharp(buffer)
      .rotate()
      .resize(MAX_EDGE_PX, MAX_EDGE_PX, { fit: "inside", withoutEnlargement: true });
    const ext = format === "png" ? "png" : "jpg";
    const encoder = ext === "png" ? pipeline.png() : pipeline.jpeg({ quality: JPEG_QUALITY });
    const { data, info } = await encoder.toBuffer({ resolveWithObject: true });
    return { data, ext, width: info.width, height: info.height };
  } catch {
    return null;
  }
}

const store = createMediaUploadStore({
  subdir: "submissions",
  encode: reencode,
});

export const SUBMISSION_MEDIA_DIR = store.dir;

export function saveSubmissionUpload(
  io: Io,
  args: SaveSubmissionUploadArgs,
): Promise<SubmissionUploadResult> {
  return store.save(io, args);
}

/**
 * Counts the user's photos in the database under a per-user lock, so the limits survive
 * restarts and parallel uploads cannot pass them together. The input size is checked
 * against the byte budget before encoding.
 */
export function uploadSubmissionPhoto(
  transact: Transact,
  io: Io,
  args: SaveSubmissionUploadArgs & { limits: MediaUploadLimits },
): Promise<SubmissionUploadResult> {
  const { userId, buffer, now, limits } = args;
  return transact(async (trxRepos) => {
    const uploads = trxRepos.submissionUploads;
    await uploads.lockUser(userId);
    const used = await uploads.recentWindowByUser(userId, new Date(now.getTime() - DAY_MS));
    if (used.count >= limits.count) {
      return { status: "rate_limited", limit: limits.count };
    }
    if (used.bytes + buffer.length > limits.bytes) {
      return { status: "volume_limited", limitBytes: limits.bytes };
    }
    const saved = await store.save(io, { userId, buffer, now });
    if (saved.status === "ok") {
      await uploads
        .insert({
          url: saved.url,
          userId,
          width: saved.width,
          height: saved.height,
          bytes: saved.bytes,
        })
        .catch(async (error: unknown) => {
          await store.remove(io, saved.url);
          throw error;
        });
    }
    return saved;
  });
}

export async function readSubmissionUpload(
  io: Io,
  url: string,
): Promise<{ buffer: Buffer; ext: string }> {
  if (!isSubmissionUploadUrl(url)) {
    throw new Error(`Not a submission upload URL: ${url}`);
  }
  const name = store.fileName(url);
  const buffer = await io.fs.readFile(join(SUBMISSION_MEDIA_DIR, name));
  return { buffer, ext: extname(name) };
}

export async function deleteSubmissionUpload(io: Io, url: string): Promise<void> {
  if (!isSubmissionUploadUrl(url)) {
    return;
  }
  await store.remove(io, url);
}

export async function discardSubmissionUploads(
  io: Io,
  repos: Repos,
  candidateCardId: string,
): Promise<void> {
  try {
    const imageUrls = await repos.cardSubmissions.candidatePrintingImageUrls(candidateCardId);
    const urls = imageUrls.filter((url) => isSubmissionUploadUrl(url));
    if (urls.length === 0) {
      return;
    }
    const [imageFileUrls, otherCandidateUrls] = await Promise.all([
      repos.printingImages.originalUrlsInUse(urls),
      repos.cardSubmissions.candidateImageUrlsInUse(urls, candidateCardId),
    ]);
    const unused = urls.filter((url) => !imageFileUrls.has(url) && !otherCandidateUrls.has(url));
    await repos.submissionUploads.deleteByUrls(unused);
    for (const url of unused) {
      await deleteSubmissionUpload(io, url);
    }
  } catch (error) {
    const message = errorMessage(error);
    console.error(`[submission-uploads] Cleanup failed for candidate ${candidateCardId}:`, message);
  }
}

export interface SubmissionUploadSweepResult {
  scanned: number;
  deleted: number;
  cutoff: string;
}

async function olderThan(io: Io, name: string, cutoffMs: number): Promise<boolean> {
  try {
    const stats = await io.fs.stat(join(SUBMISSION_MEDIA_DIR, name));
    return stats.mtimeMs < cutoffMs;
  } catch {
    return false;
  }
}

export async function sweepSubmissionUploads(
  io: Io,
  repos: Repos,
  args: { now: Date },
): Promise<SubmissionUploadSweepResult> {
  const cutoff = new Date(args.now.getTime() - SWEEP_GRACE_DAYS * DAY_MS);

  let names: string[];
  try {
    names = await io.fs.readdir(SUBMISSION_MEDIA_DIR);
  } catch {
    return { scanned: 0, deleted: 0, cutoff: cutoff.toISOString() };
  }

  const urls = names
    .map((name) => `${store.urlPrefix}${name}`)
    .filter((url) => isSubmissionUploadUrl(url));

  const stale: string[] = [];
  for (const url of urls) {
    if (await olderThan(io, store.fileName(url), cutoff.getTime())) {
      stale.push(url);
    }
  }

  if (stale.length === 0) {
    return { scanned: urls.length, deleted: 0, cutoff: cutoff.toISOString() };
  }

  const [candidateUrls, imageFileUrls] = await Promise.all([
    repos.cardSubmissions.candidateImageUrlsInUse(stale),
    repos.printingImages.originalUrlsInUse(stale),
  ]);

  const unused = stale.filter((url) => !candidateUrls.has(url) && !imageFileUrls.has(url));
  await repos.submissionUploads.deleteByUrls(unused);
  for (const url of unused) {
    await deleteSubmissionUpload(io, url);
  }

  return { scanned: urls.length, deleted: unused.length, cutoff: cutoff.toISOString() };
}
