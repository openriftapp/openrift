import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../deps.js";
import { defaultIo } from "../../../io.js";
import type { Io } from "../../../io.js";
import {
  mockMkdir,
  mockReadFile,
  mockReaddir,
  mockStat,
  mockStatfs,
  mockUnlink,
  mockWriteFile,
  resetImageMocks,
} from "../../../test/image-mocks.js";
import {
  SUBMISSION_MEDIA_DIR,
  deleteSubmissionUpload,
  readSubmissionUpload,
  saveSubmissionUpload,
  sweepSubmissionUploads,
  uploadSubmissionPhoto,
} from "./submission-uploads.js";

const io: Io = { ...defaultIo, fs: { ...defaultIo.fs, ...mockedFs() } };

function mockedFs() {
  return {
    mkdir: mockMkdir as never,
    readFile: mockReadFile as never,
    readdir: mockReaddir as never,
    stat: mockStat as never,
    statfs: mockStatfs as never,
    unlink: mockUnlink as never,
    writeFile: mockWriteFile as never,
  };
}

const NOW = new Date("2026-09-09T10:00:00Z");

function photo(options: { width: number; height: number; format: "png" | "jpeg" }) {
  const image = sharp({
    create: {
      width: options.width,
      height: options.height,
      channels: 3,
      background: { r: 200, g: 40, b: 90 },
    },
  });
  return options.format === "png" ? image.png().toBuffer() : image.jpeg().toBuffer();
}

function writtenBuffer(): Buffer {
  return mockWriteFile.mock.calls[0]?.[1] as Buffer;
}

function writtenPath(): string {
  return String(mockWriteFile.mock.calls[0]?.[0]);
}

function writtenMeta() {
  return sharp(writtenBuffer()).metadata();
}

beforeEach(() => {
  resetImageMocks();
});

describe("saveSubmissionUpload", () => {
  it("stores a JPEG under a uuid name and answers with its public URL", async () => {
    const result = await saveSubmissionUpload(io, {
      userId: "jpeg-user",
      buffer: await photo({ width: 300, height: 420, format: "jpeg" }),
      now: NOW,
    });

    expect(result).toStrictEqual({
      status: "ok",
      url: expect.stringMatching(
        /^\/media\/submissions\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/u,
      ),
      width: 300,
      height: 420,
      bytes: expect.any(Number),
    });
    expect(mockMkdir).toHaveBeenCalledWith(SUBMISSION_MEDIA_DIR, { recursive: true });
    expect(writtenPath().startsWith(SUBMISSION_MEDIA_DIR)).toBe(true);
    const meta = await writtenMeta();
    expect(meta.format).toBe("jpeg");
  });

  it("keeps a PNG a PNG", async () => {
    const result = await saveSubmissionUpload(io, {
      userId: "png-user",
      buffer: await photo({ width: 120, height: 160, format: "png" }),
      now: NOW,
    });

    expect(result.status === "ok" && result.url.endsWith(".png")).toBe(true);
    const meta = await writtenMeta();
    expect(meta.format).toBe("png");
  });

  it("caps the longest edge at 4000px", async () => {
    await saveSubmissionUpload(io, {
      userId: "big-user",
      buffer: await photo({ width: 5000, height: 2500, format: "jpeg" }),
      now: NOW,
    });

    const meta = await sharp(writtenBuffer()).metadata();
    expect(meta.width).toBe(4000);
    expect(meta.height).toBe(2000);
  });

  it("leaves a smaller photo at its own size", async () => {
    await saveSubmissionUpload(io, {
      userId: "small-user",
      buffer: await photo({ width: 640, height: 480, format: "jpeg" }),
      now: NOW,
    });

    const meta = await sharp(writtenBuffer()).metadata();
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(480);
  });

  it("drops the EXIF the source carried", async () => {
    const source = await sharp({
      create: { width: 200, height: 200, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .withExif({ IFD0: { Copyright: "Contributor", Software: "Camera" } })
      .jpeg()
      .toBuffer();
    const sourceMeta = await sharp(source).metadata();
    expect(sourceMeta.exif).toBeDefined();

    await saveSubmissionUpload(io, {
      userId: "exif-user",
      buffer: source,
      now: NOW,
    });

    const meta = await writtenMeta();
    expect(meta.exif).toBeUndefined();
  });

  it("applies the EXIF orientation instead of carrying it", async () => {
    const source = await sharp({
      create: { width: 400, height: 200, channels: 3, background: { r: 9, g: 9, b: 9 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    await saveSubmissionUpload(io, {
      userId: "rotate-user",
      buffer: source,
      now: NOW,
    });

    const meta = await sharp(writtenBuffer()).metadata();
    expect(meta.width).toBe(200);
    expect(meta.height).toBe(400);
  });

  it("rejects a file sharp cannot decode", async () => {
    const result = await saveSubmissionUpload(io, {
      userId: "text-user",
      buffer: Buffer.from("this is not an image"),
      now: NOW,
    });

    expect(result).toStrictEqual({ status: "not_an_image" });
    expect(mockWriteFile).not.toHaveBeenCalled();
  });

  it("rejects a truncated image", async () => {
    const png = await photo({ width: 100, height: 100, format: "png" });
    const result = await saveSubmissionUpload(io, {
      userId: "truncated-user",
      buffer: png.subarray(0, 40),
      now: NOW,
    });

    expect(result).toStrictEqual({ status: "not_an_image" });
  });
});

describe("uploadSubmissionPhoto", () => {
  const LIMITS = { count: 50, bytes: 1000 };

  function harness(used: { count: number; bytes: number }) {
    const uploads = {
      lockUser: vi.fn(async () => undefined),
      recentWindowByUser: vi.fn(async () => ({ ...used, oldestAt: null })),
      insert: vi.fn(async () => undefined),
    };
    const transact = ((run: (repos: Repos) => Promise<unknown>) =>
      run({ submissionUploads: uploads } as unknown as Repos)) as Transact;
    return { uploads, transact };
  }

  it("records the stored photo under the user's lock", async () => {
    const { uploads, transact } = harness({ count: 0, bytes: 0 });
    const buffer = await photo({ width: 8, height: 8, format: "png" });

    const result = await uploadSubmissionPhoto(transact, io, {
      userId: "photo-user",
      buffer,
      now: NOW,
      limits: { count: 50, bytes: 1024 * 1024 },
    });

    expect(result.status).toBe("ok");
    expect(uploads.lockUser).toHaveBeenCalledWith("photo-user");
    expect(uploads.insert).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "photo-user", width: 8, height: 8 }),
    );
  });

  it("removes the stored file when the upload cannot be recorded", async () => {
    const { uploads, transact } = harness({ count: 0, bytes: 0 });
    uploads.insert.mockRejectedValue(new Error("connection lost"));
    const buffer = await photo({ width: 8, height: 8, format: "png" });

    await expect(
      uploadSubmissionPhoto(transact, io, {
        userId: "photo-user",
        buffer,
        now: NOW,
        limits: { count: 50, bytes: 1024 * 1024 },
      }),
    ).rejects.toThrow("connection lost");
    expect(mockUnlink).toHaveBeenCalledWith(writtenPath());
  });

  it("refuses once the photo count is used up", async () => {
    const { uploads, transact } = harness({ count: 50, bytes: 0 });

    const result = await uploadSubmissionPhoto(transact, io, {
      userId: "busy-user",
      buffer: Buffer.alloc(10),
      now: NOW,
      limits: LIMITS,
    });

    expect(result).toStrictEqual({ status: "rate_limited", limit: 50 });
    expect(uploads.insert).not.toHaveBeenCalled();
  });

  it("refuses a photo that would go over the byte budget before encoding it", async () => {
    const { uploads, transact } = harness({ count: 3, bytes: 950 });

    const result = await uploadSubmissionPhoto(transact, io, {
      userId: "full-user",
      buffer: Buffer.alloc(60),
      now: NOW,
      limits: LIMITS,
    });

    expect(result).toStrictEqual({ status: "volume_limited", limitBytes: 1000 });
    expect(mockWriteFile).not.toHaveBeenCalled();
    expect(uploads.insert).not.toHaveBeenCalled();
  });
});

describe("readSubmissionUpload", () => {
  it("reads the file behind an upload URL", async () => {
    mockReadFile.mockResolvedValue(Buffer.from("stored"));

    const result = await readSubmissionUpload(
      io,
      "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg",
    );

    expect(result).toStrictEqual({ buffer: Buffer.from("stored"), ext: ".jpg" });
    expect(String(mockReadFile.mock.calls[0]?.[0])).toBe(
      `${SUBMISSION_MEDIA_DIR}/0198f000-0000-7000-8000-00000000000a.jpg`,
    );
  });

  it("refuses anything that is not an upload URL", async () => {
    await expect(readSubmissionUpload(io, "/media/submissions/../../etc/passwd")).rejects.toThrow(
      "Not a submission upload URL",
    );
    await expect(readSubmissionUpload(io, "https://example.test/a.jpg")).rejects.toThrow(
      "Not a submission upload URL",
    );
    expect(mockReadFile).not.toHaveBeenCalled();
  });
});

describe("deleteSubmissionUpload", () => {
  it("unlinks the stored file", async () => {
    await deleteSubmissionUpload(io, "/media/submissions/0198f000-0000-7000-8000-00000000000a.png");

    expect(String(mockUnlink.mock.calls[0]?.[0])).toBe(
      `${SUBMISSION_MEDIA_DIR}/0198f000-0000-7000-8000-00000000000a.png`,
    );
  });

  it("ignores a file that is already gone", async () => {
    mockUnlink.mockRejectedValue(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));

    await expect(
      deleteSubmissionUpload(io, "/media/submissions/0198f000-0000-7000-8000-00000000000a.png"),
    ).resolves.toBeUndefined();
  });

  it("does nothing for a URL outside the upload tree", async () => {
    await deleteSubmissionUpload(io, "https://example.test/a.jpg");

    expect(mockUnlink).not.toHaveBeenCalled();
  });
});

describe("sweepSubmissionUploads", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const CUTOFF = new Date(NOW.getTime() - 7 * DAY).toISOString();

  const upload = (suffix: string) => `0198f000-0000-7000-8000-00000000000${suffix}.jpg`;
  const urlOf = (name: string) => `/media/submissions/${name}`;

  function stubRepos(refs: { candidates?: string[]; imageFiles?: string[] } = {}) {
    return {
      cardSubmissions: {
        candidateImageUrlsInUse: vi.fn(async () => new Set(refs.candidates)),
      },
      printingImages: {
        originalUrlsInUse: vi.fn(async () => new Set(refs.imageFiles)),
      },
      submissionUploads: { deleteByUrls: vi.fn(async () => undefined) },
    } as unknown as Repos;
  }

  function onDisk(files: { name: string; ageDays: number }[]) {
    mockReaddir.mockResolvedValue(files.map((file) => file.name));
    const mtimes = new Map(
      files.map((file) => [
        `${SUBMISSION_MEDIA_DIR}/${file.name}`,
        NOW.getTime() - file.ageDays * DAY,
      ]),
    );
    mockStat.mockImplementation((path: unknown) => {
      const mtimeMs = mtimes.get(String(path));
      return mtimeMs === undefined
        ? Promise.reject(new Error("ENOENT"))
        : Promise.resolve({ mtimeMs });
    });
  }

  it("keeps an unreferenced upload inside the grace period", async () => {
    onDisk([{ name: upload("1"), ageDays: 3 }]);

    const result = await sweepSubmissionUploads(io, stubRepos(), { now: NOW });

    expect(result).toStrictEqual({ scanned: 1, deleted: 0, cutoff: CUTOFF });
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it("keeps an old upload a candidate printing still points at", async () => {
    const name = upload("2");
    onDisk([{ name, ageDays: 30 }]);

    const result = await sweepSubmissionUploads(io, stubRepos({ candidates: [urlOf(name)] }), {
      now: NOW,
    });

    expect(result).toStrictEqual({ scanned: 1, deleted: 0, cutoff: CUTOFF });
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it("keeps an old upload an accepted image file still points at", async () => {
    const name = upload("3");
    onDisk([{ name, ageDays: 30 }]);

    const result = await sweepSubmissionUploads(io, stubRepos({ imageFiles: [urlOf(name)] }), {
      now: NOW,
    });

    expect(result).toStrictEqual({ scanned: 1, deleted: 0, cutoff: CUTOFF });
    expect(mockUnlink).not.toHaveBeenCalled();
  });

  it("deletes an old upload nothing references", async () => {
    const name = upload("4");
    onDisk([{ name, ageDays: 8 }]);

    const repos = stubRepos();
    const result = await sweepSubmissionUploads(io, repos, { now: NOW });

    expect(result).toStrictEqual({ scanned: 1, deleted: 1, cutoff: CUTOFF });
    expect(String(mockUnlink.mock.calls[0]?.[0])).toBe(`${SUBMISSION_MEDIA_DIR}/${name}`);
    expect(repos.submissionUploads.deleteByUrls).toHaveBeenCalledWith([urlOf(name)]);
  });

  it("ignores a file whose name is not an upload", async () => {
    onDisk([
      { name: "notes.txt", ageDays: 40 },
      { name: upload("5"), ageDays: 40 },
    ]);

    const result = await sweepSubmissionUploads(io, stubRepos(), { now: NOW });

    expect(result).toStrictEqual({ scanned: 1, deleted: 1, cutoff: CUTOFF });
    expect(String(mockUnlink.mock.calls[0]?.[0])).toBe(`${SUBMISSION_MEDIA_DIR}/${upload("5")}`);
  });

  it("reports nothing scanned when the directory does not exist", async () => {
    mockReaddir.mockRejectedValue(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
    const repos = stubRepos();

    const result = await sweepSubmissionUploads(io, repos, { now: NOW });

    expect(result).toStrictEqual({ scanned: 0, deleted: 0, cutoff: CUTOFF });
    expect(repos.printingImages.originalUrlsInUse).not.toHaveBeenCalled();
    expect(mockUnlink).not.toHaveBeenCalled();
  });
});
