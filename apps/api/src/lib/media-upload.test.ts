import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultIo } from "../io.js";
import type { Io } from "../io.js";
import {
  mockMkdir,
  mockStatfs,
  mockUnlink,
  mockWriteFile,
  resetImageMocks,
} from "../test/image-mocks.js";
import { MEDIA_DIR, MEDIA_MIN_FREE_BYTES, createMediaUploadStore } from "./media-upload.js";

const io: Io = {
  ...defaultIo,
  fs: {
    ...defaultIo.fs,
    mkdir: mockMkdir as never,
    statfs: mockStatfs as never,
    unlink: mockUnlink as never,
    writeFile: mockWriteFile as never,
  },
};

const NOW = new Date("2026-09-11T10:00:00Z");
const encoded = { data: Buffer.from("encoded"), ext: "webp", width: 600, height: 840 };

type Encode = Parameters<typeof createMediaUploadStore>[0]["encode"];

function makeStore(encode: Encode = vi.fn(async () => encoded)) {
  return createMediaUploadStore({ subdir: "test-uploads", encode });
}

beforeEach(() => {
  resetImageMocks();
});

describe("createMediaUploadStore", () => {
  it("places the folder and URL prefix under media/<subdir>", () => {
    const store = makeStore();
    expect(store.dir).toBe(`${MEDIA_DIR}/test-uploads`);
    expect(store.urlPrefix).toBe("/media/test-uploads/");
  });

  it("writes the encoded image under a uuid name and returns its URL", async () => {
    const store = makeStore();
    const result = await store.save(io, {
      userId: "u1",
      buffer: Buffer.from("raw"),
      now: NOW,
      limits: { count: 2, bytes: 1024 },
    });

    expect(result.status).toBe("ok");
    const url = result.status === "ok" ? result.url : "";
    expect(url).toMatch(/^\/media\/test-uploads\/[0-9a-f-]{36}\.webp$/u);
    expect(mockMkdir).toHaveBeenCalledWith(store.dir, { recursive: true });
    expect(mockWriteFile).toHaveBeenCalledWith(`${store.dir}/${store.fileName(url)}`, encoded.data);
  });

  it("reports not_an_image when the encoder rejects the buffer", async () => {
    const store = makeStore(vi.fn(async () => null));
    const result = await store.save(io, {
      userId: "u1",
      buffer: Buffer.from("x"),
      now: NOW,
      limits: { count: 2, bytes: 1024 },
    });

    expect(result).toEqual({ status: "not_an_image" });
    expect(mockWriteFile).not.toHaveBeenCalled();
  });

  it("rate limits per user within a day and resets after it", async () => {
    const store = makeStore();
    const args = {
      userId: "u1",
      buffer: Buffer.from("raw"),
      now: NOW,
      limits: { count: 2, bytes: 1024 },
    };
    await store.save(io, args);
    await store.save(io, args);

    expect(await store.save(io, args)).toEqual({ status: "rate_limited", limit: 2 });
    const otherUser = await store.save(io, { ...args, userId: "u2" });
    expect(otherUser.status).toBe("ok");

    const nextDay = new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1);
    const afterReset = await store.save(io, { ...args, now: nextDay });
    expect(afterReset.status).toBe("ok");
  });

  it("holds the limit when uploads arrive at the same time", async () => {
    const store = makeStore();
    const args = {
      userId: "u-burst",
      buffer: Buffer.from("raw"),
      now: NOW,
      limits: { count: 2, bytes: 1024 },
    };

    const results = await Promise.all([1, 2, 3, 4].map(() => store.save(io, args)));

    expect(results.filter((result) => result.status === "ok")).toHaveLength(2);
    expect(results.filter((result) => result.status === "rate_limited")).toHaveLength(2);
  });

  it("does not count a rejected upload against the limit", async () => {
    const encode = vi.fn<Encode>(async () => encoded);
    encode.mockResolvedValueOnce(null);
    const store = makeStore(encode);
    const args = {
      userId: "u1",
      buffer: Buffer.from("raw"),
      now: NOW,
      limits: { count: 1, bytes: 1024 },
    };

    expect(await store.save(io, args)).toEqual({ status: "not_an_image" });
    const retry = await store.save(io, args);
    expect(retry.status).toBe("ok");
  });

  it("caps the stored bytes per user within a day", async () => {
    const store = makeStore();
    const limits = { count: 10, bytes: 2 * encoded.data.length };
    const args = { userId: "u-volume", buffer: Buffer.from("raw"), now: NOW, limits };
    await store.save(io, args);
    await store.save(io, args);

    expect(await store.save(io, args)).toEqual({
      status: "volume_limited",
      limitBytes: limits.bytes,
    });
    const nextDay = new Date(NOW.getTime() + 24 * 60 * 60 * 1000 + 1);
    const afterWindow = await store.save(io, { ...args, now: nextDay });
    expect(afterWindow.status).toBe("ok");
  });

  it("refuses an input larger than the remaining byte budget before encoding it", async () => {
    const encode = vi.fn<Encode>(async () => encoded);
    const store = makeStore(encode);
    const limits = { count: 10, bytes: 100 };

    const result = await store.save(io, {
      userId: "u-big",
      buffer: Buffer.alloc(101),
      now: NOW,
      limits,
    });

    expect(result).toEqual({ status: "volume_limited", limitBytes: 100 });
    expect(encode).not.toHaveBeenCalled();
  });

  it("refuses uploads while the media disk is below the free-space floor", async () => {
    const store = makeStore();
    mockStatfs.mockResolvedValue({ bavail: MEDIA_MIN_FREE_BYTES / 4096 - 1, bsize: 4096 });
    const args = { userId: "u-disk", buffer: Buffer.from("raw"), now: NOW };

    expect(await store.save(io, { ...args, limits: { count: 1, bytes: 1024 } })).toEqual({
      status: "disk_low",
    });
    expect(mockWriteFile).not.toHaveBeenCalled();

    mockStatfs.mockResolvedValue({ bavail: MEDIA_MIN_FREE_BYTES / 4096, bsize: 4096 });
    const retry = await store.save(io, { ...args, limits: { count: 1, bytes: 1024 } });
    expect(retry.status).toBe("ok");
  });

  it("removes the file behind a URL and swallows a missing file", async () => {
    const store = makeStore();
    mockUnlink.mockRejectedValueOnce(new Error("ENOENT"));

    await expect(store.remove(io, "/media/test-uploads/a.webp")).resolves.toBeUndefined();
    expect(mockUnlink).toHaveBeenCalledWith(`${store.dir}/a.webp`);
  });
});
