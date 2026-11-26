import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

import { DAY_MS } from "@openrift/shared/format-date";
import { noop } from "@openrift/shared/noop";
import { v7 as uuidv7 } from "uuid";

import type { Io } from "../io.js";

function findProjectRoot(): string {
  const start = import.meta.dirname;
  if (!start) {
    throw new Error("import.meta.dirname is not available");
  }
  for (let dir = start; dir !== dirname(dir); dir = dirname(dir)) {
    if (existsSync(join(dir, "bun.lock"))) {
      return dir;
    }
  }
  throw new Error("Could not find project root (no bun.lock found)");
}

export const MEDIA_DIR = join(findProjectRoot(), "media");

export type MediaUploadResult =
  | { status: "ok"; url: string; width: number; height: number; bytes: number }
  | { status: "not_an_image" }
  | { status: "rate_limited"; limit: number }
  | { status: "volume_limited"; limitBytes: number }
  | { status: "disk_low" };

/** Per user in a rolling 24h window; `bytes` counts the stored files. */
export interface MediaUploadLimits {
  count: number;
  bytes: number;
}

export interface MediaUploadStore {
  dir: string;
  urlPrefix: string;
  /** Without `limits` the caller counts the user's uploads itself. */
  save: (
    io: Io,
    args: { userId: string; buffer: Buffer; now: Date; limits?: MediaUploadLimits },
  ) => Promise<MediaUploadResult>;
  /** The file name under `dir` for a URL the caller already validated as this store's. */
  fileName: (url: string) => string;
  remove: (io: Io, url: string) => Promise<void>;
}

export const MEDIA_MIN_FREE_BYTES = 3 * 1024 * 1024 * 1024;

export interface EncodedImage {
  data: Buffer;
  ext: string;
  width: number;
  height: number;
}

interface UploadSlot {
  at: number;
  bytes: number;
}

/**
 * nginx serves `media/<subdir>/` publicly; the uuid filename is the only thing keeping an
 * upload unlisted. The in-memory daily limits are per user and per process.
 */
export function createMediaUploadStore(options: {
  subdir: string;
  encode: (io: Io, buffer: Buffer) => Promise<EncodedImage | null>;
}): MediaUploadStore {
  const dir = join(MEDIA_DIR, options.subdir);
  const urlPrefix = `/media/${options.subdir}/`;
  const slotsByUser = new Map<string, UploadSlot[]>();

  const fileName = (url: string) => url.slice(urlPrefix.length);

  type Reservation =
    | { status: "reserved"; slot: UploadSlot | null; release: () => void }
    | Extract<MediaUploadResult, { status: "rate_limited" | "volume_limited" }>;

  function reserve(
    userId: string,
    size: number,
    now: Date,
    limits: MediaUploadLimits,
  ): Reservation {
    const since = now.getTime() - DAY_MS;
    const recent = (slotsByUser.get(userId) ?? []).filter((slot) => slot.at > since);
    slotsByUser.set(userId, recent);
    if (recent.length >= limits.count) {
      return { status: "rate_limited", limit: limits.count };
    }
    const usedBytes = recent.reduce((sum, slot) => sum + slot.bytes, 0);
    if (usedBytes + size > limits.bytes) {
      return { status: "volume_limited", limitBytes: limits.bytes };
    }
    const slot: UploadSlot = { at: now.getTime(), bytes: size };
    recent.push(slot);
    const release = () => {
      const current = slotsByUser.get(userId) ?? [];
      const index = current.indexOf(slot);
      if (index !== -1) {
        current.splice(index, 1);
      }
    };
    return { status: "reserved", slot, release };
  }

  return {
    dir,
    urlPrefix,
    fileName,
    async save(io, { userId, buffer, now, limits }) {
      const reservation =
        limits === undefined
          ? ({ status: "reserved", slot: null, release: noop } as const)
          : reserve(userId, buffer.length, now, limits);
      if (reservation.status !== "reserved") {
        return reservation;
      }
      const { slot, release } = reservation;

      try {
        await io.fs.mkdir(dir, { recursive: true });
        const { bavail, bsize } = await io.fs.statfs(dir);
        if (bavail * bsize < MEDIA_MIN_FREE_BYTES) {
          release();
          return { status: "disk_low" };
        }

        const encoded = await options.encode(io, buffer);
        if (!encoded) {
          release();
          return { status: "not_an_image" };
        }
        if (slot !== null) {
          slot.bytes = encoded.data.length;
        }

        const name = `${uuidv7()}.${encoded.ext}`;
        await io.fs.writeFile(join(dir, name), encoded.data);
        return {
          status: "ok",
          url: `${urlPrefix}${name}`,
          width: encoded.width,
          height: encoded.height,
          bytes: encoded.data.length,
        };
      } catch (error) {
        release();
        throw error;
      }
    },
    async remove(io, url) {
      await io.fs.unlink(join(dir, fileName(url))).catch(noop);
    },
  };
}
