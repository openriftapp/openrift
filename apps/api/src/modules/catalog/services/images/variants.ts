import { dirname, join } from "node:path";

import type { ImageQuad } from "@openrift/shared/contracts/admin/card-images";
import { imageRehostedUrl } from "@openrift/shared/image-url";
import { noop } from "@openrift/shared/noop";
import { quadFitsImage, straightenedSize, unwarpQuad } from "@openrift/shared/scan/unwarp";

import { badRequest, conflict } from "../../../../errors.js";
import type { Io } from "../../../../io.js";
import { CARD_MEDIA_DIR } from "./paths.js";
import { computeScanCropBox, computeScanLevels } from "./scan-analysis.js";

const SIZES = [
  { suffix: "120w", shortEdge: 120, quality: 75 },
  { suffix: "240w", shortEdge: 240, quality: 80 },
  { suffix: "400w", shortEdge: 400, quality: 80 },
  { suffix: "full", shortEdge: 800, quality: 85 },
] as const;

/** Whether a filename uses a currently-valid variant suffix (`-orig.{ext}` or `-{SIZES.suffix}.webp`). */
export function isValidVariantSuffix(file: string): boolean {
  if (/-orig\.[^.]+$/u.test(file)) {
    return true;
  }
  return SIZES.some((size) => file.endsWith(`-${size.suffix}.webp`));
}

async function straighten(io: Io, buffer: Buffer, quad: ImageQuad): Promise<Buffer> {
  const { data, info } = await io
    .sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (!quadFitsImage(quad, info.width, info.height)) {
    throw badRequest("Quad does not fit the original image");
  }

  const { width, height } = straightenedSize(quad);

  const frame = {
    data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength),
    width: info.width,
    height: info.height,
  };
  const straightened = unwarpQuad(frame, quad, width, height);
  if (!straightened) {
    throw badRequest("Quad does not fit the original image");
  }

  return io
    .sharp(
      Buffer.from(
        straightened.data.buffer,
        straightened.data.byteOffset,
        straightened.data.byteLength,
      ),
      { raw: { width, height, channels: 4 } },
    )
    .png()
    .toBuffer();
}

const EDIT_PREVIEW_LONG_EDGE = 1200;

/** One webp of a photo after the straighten and rotate the variants apply, for review before accept. */
export async function renderEditedImage(
  io: Io,
  buffer: Buffer,
  quad: ImageQuad | null,
  rotation: number,
): Promise<Buffer> {
  const source = quad ? await straighten(io, buffer, quad) : buffer;
  return io
    .sharp(source)
    .rotate(rotation)
    .resize(EDIT_PREVIEW_LONG_EDGE, EDIT_PREVIEW_LONG_EDGE, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 85 })
    .toBuffer();
}

export async function generateWebpVariants(
  io: Io,
  buffer: Buffer,
  outputDir: string,
  fileBase: string,
  rotation: number,
  needsTrim: boolean,
  needsLevels: boolean,
  quad: ImageQuad | null,
  skipExisting = false,
): Promise<void> {
  await io.fs.mkdir(outputDir, { recursive: true });

  let existing = new Set<string>();
  if (skipExisting) {
    try {
      existing = new Set(await io.fs.readdir(outputDir));
    } catch {
      // directory unreadable, fall through to let sharp/writeFile errors surface
    }
    const allPresent = SIZES.every((size) => existing.has(`${fileBase}-${size.suffix}.webp`));
    if (allPresent) {
      return;
    }
  }

  const source = quad ? await straighten(io, buffer, quad) : buffer;

  let prepped = io.sharp(source);
  if (rotation !== 0) {
    prepped = prepped.rotate(rotation);
  }

  let preppedBuffer: Buffer;
  let preppedWidth: number;
  let preppedHeight: number;

  if (needsTrim || needsLevels) {
    // One greyscale decode of the rotated scan feeds both the projection
    // crop and the auto-levels measurement.
    const { data: grey, info: greyInfo } = await prepped
      .clone()
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    preppedWidth = greyInfo.width;
    preppedHeight = greyInfo.height;
    const box = computeScanCropBox(grey, greyInfo.width, greyInfo.height);
    const wasCropped = box !== null && (box.width < greyInfo.width || box.height < greyInfo.height);
    if (needsTrim && box && wasCropped && box.width > 4 && box.height > 4) {
      // Shave 2px off each side to absorb scanner halo and a slightly tilted edge.
      const shaved = {
        left: box.left + 2,
        top: box.top + 2,
        width: box.width - 4,
        height: box.height - 4,
      };
      prepped = prepped.extract(shaved);
      preppedWidth = shaved.width;
      preppedHeight = shaved.height;
    }
    const levels = needsLevels
      ? computeScanLevels(
          grey,
          greyInfo.width,
          box ?? { left: 0, top: 0, width: greyInfo.width, height: greyInfo.height },
        )
      : null;
    if (levels) {
      prepped = prepped.linear(levels.multiply, levels.offset);
    }
    preppedBuffer = await prepped.toBuffer();
  } else {
    const meta = await io.sharp(source).metadata();
    const rawWidth = meta.width ?? 0;
    const rawHeight = meta.height ?? 0;
    // 90° and 270° rotations swap width and height — measure orientation
    // post-rotation so short-edge capping stays orientation-aware after rotate.
    const swap = rotation === 90 || rotation === 270;
    preppedBuffer = await prepped.toBuffer();
    preppedWidth = swap ? rawHeight : rawWidth;
    preppedHeight = swap ? rawWidth : rawHeight;
  }

  const isLandscape = preppedWidth > preppedHeight;
  for (const size of SIZES) {
    const filename = `${fileBase}-${size.suffix}.webp`;
    if (skipExisting && existing.has(filename)) {
      continue;
    }
    const webpBuffer = await io
      .sharp(preppedBuffer)
      .resize(isLandscape ? null : size.shortEdge, isLandscape ? size.shortEdge : null, {
        withoutEnlargement: true,
      })
      .webp({ quality: size.quality })
      .toBuffer();
    await io.fs.writeFile(join(outputDir, filename), webpBuffer);
  }
}

/** A cheap "don't clobber" guard for `processAndSave`; use `rehostFilesComplete` for integrity checks. */
export async function rehostFilesExist(
  io: Io,
  outputDir: string,
  fileBase: string,
): Promise<boolean> {
  let files: string[];
  try {
    files = await io.fs.readdir(outputDir);
  } catch {
    return false;
  }
  return files.some((f) => f.startsWith(`${fileBase}-`));
}

/** Whether the `-orig.*` archive and every `-{SIZES.suffix}.webp` variant exist on disk. */
export async function rehostFilesComplete(
  io: Io,
  outputDir: string,
  fileBase: string,
): Promise<boolean> {
  let files: string[];
  try {
    files = await io.fs.readdir(outputDir);
  } catch {
    return false;
  }
  const hasOrig = files.some((f) => f.startsWith(`${fileBase}-orig.`));
  if (!hasOrig) {
    return false;
  }
  return SIZES.every((size) => files.includes(`${fileBase}-${size.suffix}.webp`));
}

/** Removes every `{fileBase}-orig.*` so a format change (e.g. png to webp) doesn't leave duplicates. */
async function sweepExistingOrig(io: Io, outputDir: string, fileBase: string): Promise<void> {
  let files: string[];
  try {
    files = await io.fs.readdir(outputDir);
  } catch {
    return;
  }
  for (const file of files) {
    if (file.startsWith(`${fileBase}-orig.`)) {
      await io.fs.unlink(join(outputDir, file)).catch(noop);
    }
  }
}

export async function processAndSave(
  io: Io,
  buffer: Buffer,
  originalExt: string,
  outputDir: string,
  fileBase: string,
  rotation: number,
  needsTrim: boolean,
  needsLevels: boolean,
  quad: ImageQuad | null,
  allowOverwrite = false,
): Promise<void> {
  if (!allowOverwrite && (await rehostFilesExist(io, outputDir, fileBase))) {
    throw conflict(
      `Rehost files already exist for ${fileBase} in ${outputDir}; use overwrite to regenerate`,
    );
  }
  await io.fs.mkdir(outputDir, { recursive: true });
  await sweepExistingOrig(io, outputDir, fileBase);
  await io.fs.writeFile(join(outputDir, `${fileBase}-orig${originalExt}`), buffer);
  await generateWebpVariants(
    io,
    buffer,
    outputDir,
    fileBase,
    rotation,
    needsTrim,
    needsLevels,
    quad,
  );
}

export async function deleteRehostFiles(io: Io, rehostedUrl: string): Promise<void> {
  const dir = join(CARD_MEDIA_DIR, rehostedUrl.replace(/^\/media\/cards\//u, ""));
  const parentDir = dirname(dir);
  const base = dir.split("/").pop() as string;

  let files: string[];
  try {
    files = await io.fs.readdir(parentDir);
  } catch {
    return; // directory doesn't exist
  }

  for (const file of files) {
    if (file.startsWith(`${base}-`)) {
      await io.fs.unlink(join(parentDir, file)).catch(noop);
    }
  }
}

export async function origFileOnDisk(io: Io, imageFileId: string): Promise<string | undefined> {
  let files: string[] = [];
  try {
    files = await io.fs.readdir(join(CARD_MEDIA_DIR, imageFileId.slice(-2)));
  } catch {
    return undefined;
  }
  return files.find((f) => f.startsWith(`${imageFileId}-orig.`));
}

async function requireOrigFile(io: Io, imageFileId: string, message: string): Promise<string> {
  const origFile = await origFileOnDisk(io, imageFileId);
  if (origFile === undefined) {
    throw badRequest(message);
  }
  return origFile;
}

export interface OriginalOnDisk {
  url: string;
  width: number;
  height: number;
}

/** Dimensions come from the un-oriented decode: the straighten UI reads the file with EXIF ignored. */
export async function ensureOriginalOnDisk(io: Io, imageFileId: string): Promise<OriginalOnDisk> {
  const outputDir = join(CARD_MEDIA_DIR, imageFileId.slice(-2));
  const origFile = await requireOrigFile(io, imageFileId, "Image has no original to straighten");
  const buffer = await io.fs.readFile(join(outputDir, origFile));
  const meta = await io.sharp(buffer).metadata();
  if (!meta.width || !meta.height) {
    throw badRequest("Image has no original to straighten");
  }
  const suffix = origFile.slice(imageFileId.length);
  return {
    url: `${imageRehostedUrl(imageFileId)}${suffix}`,
    width: meta.width,
    height: meta.height,
  };
}
