import type { Io } from "../../../io.js";
import type { EncodedImage, MediaUploadResult } from "../../../lib/media-upload.js";
import { createMediaUploadStore } from "../../../lib/media-upload.js";
import { isStoreLogoUrl, STORE_LOGO_SIZE } from "../lib/store-logo.js";

const WEBP_QUALITY = 88;

const STORE_LOGO_LIMITS = { count: 30, bytes: 20 * 1024 * 1024 };

async function reencode(io: Io, buffer: Buffer): Promise<EncodedImage | null> {
  try {
    const { data, info } = await io
      .sharp(buffer)
      .rotate()
      .resize(STORE_LOGO_SIZE, STORE_LOGO_SIZE, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { data, ext: "webp", width: info.width, height: info.height };
  } catch {
    return null;
  }
}

const store = createMediaUploadStore({ subdir: "store-logos", encode: reencode });

export function saveStoreLogo(
  io: Io,
  args: { userId: string; buffer: Buffer; now: Date },
): Promise<MediaUploadResult> {
  return store.save(io, { ...args, limits: STORE_LOGO_LIMITS });
}

export async function deleteStoreLogo(io: Io, url: string | null): Promise<void> {
  if (url !== null && isStoreLogoUrl(url)) {
    await store.remove(io, url);
  }
}
