import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "../../../errors.js";
import type { Variables } from "../../../types.js";
import { renderEditedImage } from "../../catalog/services/images/variants.js";
import { readSubmissionUpload } from "../services/submission-uploads.js";
import {
  mountAdminSubmissionUploadPreview,
  SUBMISSION_UPLOAD_PREVIEW_PATH,
} from "./admin-submission-upload-preview.js";

vi.mock("../../catalog/services/images/variants.js", () => ({ renderEditedImage: vi.fn() }));
vi.mock("../services/submission-uploads.js", () => ({ readSubmissionUpload: vi.fn() }));
vi.mock("../../../middleware/require-admin.js", () => ({
  requireAdminSections: () => (_c: unknown, next: () => Promise<void>) => next(),
}));

const renderMock = vi.mocked(renderEditedImage);
const readMock = vi.mocked(readSubmissionUpload);

const PHOTO = "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg";
const QUAD = [
  { x: 10, y: 10 },
  { x: 590, y: 10 },
  { x: 590, y: 830 },
  { x: 10, y: 830 },
];

const mockUploads = { getByUrl: vi.fn() };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("repos", { submissionUploads: mockUploads } as never);
  c.set("io", {} as never);
  await next();
});
mountAdminSubmissionUploadPreview(app);
app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json({ error: err.message, code: err.code }, err.status as 400);
  }
  throw err;
});

function preview(url: string) {
  return app.request(
    `http://localhost${SUBMISSION_UPLOAD_PREVIEW_PATH}?url=${encodeURIComponent(url)}`,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  readMock.mockResolvedValue({ buffer: Buffer.from("photo"), ext: ".jpg" });
  renderMock.mockResolvedValue(Buffer.from("webp"));
});

describe("GET card-submissions upload-preview", () => {
  it("renders the photo with the contributor's corners and turn", async () => {
    mockUploads.getByUrl.mockResolvedValue({ url: PHOTO, quad: QUAD, rotation: 90 });

    const res = await preview(PHOTO);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/webp");
    expect(renderMock).toHaveBeenCalledWith({}, Buffer.from("photo"), QUAD, 90);
  });

  it("redirects to the photo itself when the contributor left it as uploaded", async () => {
    mockUploads.getByUrl.mockResolvedValue({ url: PHOTO, quad: null, rotation: 0 });

    const res = await preview(PHOTO);

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe(PHOTO);
    expect(renderMock).not.toHaveBeenCalled();
  });

  it("refuses a URL that is not a contributor photo", async () => {
    const res = await preview("https://example.test/card.png");

    expect(res.status).toBe(400);
    expect(mockUploads.getByUrl).not.toHaveBeenCalled();
  });
});
