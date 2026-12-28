import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "../../../errors.js";
import type { Variables } from "../../../types.js";
import { renderEditedImage } from "../../catalog/services/images/variants.js";
import { readSubmissionUpload } from "../services/submission-uploads.js";
import { mountPendingSubmissionPhoto } from "./pending-submission-photo.js";

vi.mock("../../catalog/services/images/variants.js", () => ({ renderEditedImage: vi.fn() }));
vi.mock("../services/submission-uploads.js", () => ({ readSubmissionUpload: vi.fn() }));
vi.mock("../../../middleware/require-auth.js", () => ({
  requireAuth: (_c: unknown, next: () => Promise<void>) => next(),
}));

const renderMock = vi.mocked(renderEditedImage);
const readMock = vi.mocked(readSubmissionUpload);

const USER_ID = "user-1";
const SUBMISSION_ID = "0198f000-0000-7000-8000-000000000001";
const SIDE_ID = "0198f000-0000-7000-8000-000000000002";
const PHOTO = "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg";
const QUAD = [
  { x: 10, y: 10 },
  { x: 590, y: 10 },
  { x: 590, y: 830 },
  { x: 10, y: 830 },
];

const mockSubmissions = { pendingSidePhotoUrl: vi.fn() };
const mockUploads = { getByUrl: vi.fn() };

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", { id: USER_ID } as never);
  c.set("repos", { cardSubmissions: mockSubmissions, submissionUploads: mockUploads } as never);
  c.set("io", {} as never);
  await next();
});
mountPendingSubmissionPhoto(app);
app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json({ error: err.message, code: err.code }, err.status as 404);
  }
  throw err;
});

function photo(sideId = SIDE_ID) {
  return app.request(
    `http://localhost/api/v1/card-submissions/${SUBMISSION_ID}/pending-photo/${sideId}`,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  readMock.mockResolvedValue({ buffer: Buffer.from("photo"), ext: ".jpg" });
  renderMock.mockResolvedValue(Buffer.from("webp"));
});

describe("GET card-submissions pending-photo", () => {
  it("renders the contributor's own photo with their corners and turn", async () => {
    mockSubmissions.pendingSidePhotoUrl.mockResolvedValue(PHOTO);
    mockUploads.getByUrl.mockResolvedValue({ userId: USER_ID, quad: QUAD, rotation: 90 });

    const res = await photo();

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/webp");
    expect(renderMock).toHaveBeenCalledWith({}, Buffer.from("photo"), QUAD, 90);
    expect(mockSubmissions.pendingSidePhotoUrl).toHaveBeenCalledWith(
      USER_ID,
      SUBMISSION_ID,
      SIDE_ID,
    );
  });

  it("redirects to an upload the contributor left as it was", async () => {
    mockSubmissions.pendingSidePhotoUrl.mockResolvedValue(PHOTO);
    mockUploads.getByUrl.mockResolvedValue({ userId: USER_ID, quad: null, rotation: 0 });

    const res = await photo();

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe(PHOTO);
    expect(renderMock).not.toHaveBeenCalled();
  });

  it("refuses an upload that belongs to someone else", async () => {
    mockSubmissions.pendingSidePhotoUrl.mockResolvedValue(PHOTO);
    mockUploads.getByUrl.mockResolvedValue({ userId: "user-2", quad: QUAD, rotation: 0 });

    const res = await photo();

    expect(res.status).toBe(404);
    expect(renderMock).not.toHaveBeenCalled();
  });

  it("redirects to a linked https photo and refuses any other link", async () => {
    mockSubmissions.pendingSidePhotoUrl.mockResolvedValueOnce("https://example.test/card.png");
    const linked = await photo();
    expect(linked.status).toBe(302);
    expect(linked.headers.get("Location")).toBe("https://example.test/card.png");

    mockSubmissions.pendingSidePhotoUrl.mockResolvedValueOnce("http://example.test/card.png");
    const plainHttp = await photo();
    expect(plainHttp.status).toBe(404);
  });

  it("returns 404 for a side outside the contributor's pending submission", async () => {
    mockSubmissions.pendingSidePhotoUrl.mockResolvedValue(null);

    const outside = await photo();
    expect(outside.status).toBe(404);
    const malformed = await photo("not-a-uuid");
    expect(malformed.status).toBe(404);
  });
});
