import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerRouterForTest } from "../../../test/mount-router.js";
import type { Variables } from "../../../types.js";
import { finishPrintingAccepts } from "../../candidates/services/accept-candidate-printings.js";
import { createDeskPrinting } from "../services/printing-desk.js";
import { adminPrintingDeskRouter } from "./admin-printing-desk";

vi.mock("../services/printing-desk.js", async (importOriginal) => ({
  ...(await importOriginal()),
  createDeskPrinting: vi.fn(),
}));
vi.mock("../../candidates/services/accept-candidate-printings.js", () => ({
  finishPrintingAccepts: vi.fn(),
}));

const mockPrintingDesk = {
  getImageCredit: vi.fn(),
  updateImageCredit: vi.fn(),
  isDeskPrinting: vi.fn(),
  nonDeskPrintingIdsForImageFile: vi.fn(),
  printingIdsShowingFace: vi.fn(),
  getFaceLinks: vi.fn(),
};
const mockPrintingImages = {
  getForActivate: vi.fn(),
  setFace: vi.fn(),
  sideOnPrinting: vi.fn(),
  faceIdOfImage: vi.fn(),
};
const ON_PRINTING = "d0000000-0001-4000-a000-000000000001";
const mockCatalog = { refreshCatalogViews: vi.fn() };
const mockAdminEvents = { insert: vi.fn(), wasPrintingCreatedBy: vi.fn() };
const mockIo = { fetch: vi.fn() };

const FULL_ADMIN = { isAdmin: true, sections: [] };
const GRANT_HOLDER = { isAdmin: false, sections: ["printing-desk"] };
let adminAccess: typeof FULL_ADMIN | typeof GRANT_HOLDER = FULL_ADMIN;

const USER_ID = "a0000000-0001-4000-a000-000000000001";
const IMAGE_FILE_ID = "b0000000-0001-4000-a000-000000000001";
const PRINTING_IMAGE_ID = "c0000000-0001-4000-a000-000000000001";
const UNKNOWN_ID = "b0000000-0001-4000-a000-000000000099";

const app = new Hono<{ Variables: Variables }>();
app.use("*", async (c, next) => {
  c.set("user", { id: USER_ID } as never);
  c.set("adminAccess", adminAccess as never);
  c.set("io", mockIo as never);
  c.set("repos", {
    adminEvents: mockAdminEvents,
    printingDesk: mockPrintingDesk,
    printingImages: mockPrintingImages,
    catalog: mockCatalog,
  } as never);
  await next();
});
registerRouterForTest(app, adminPrintingDeskRouter);

function patchImage(body: unknown, imageFileId = IMAGE_FILE_ID) {
  return app.request(`/api/admin/v1/printing-desk/images/${imageFileId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function patchFace(body: Record<string, unknown>, printingImageId = PRINTING_IMAGE_ID) {
  return app.request(`/api/admin/v1/printing-desk/printing-images/${printingImageId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ printingId: ON_PRINTING, ...body }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  adminAccess = FULL_ADMIN;
  mockPrintingDesk.getImageCredit.mockResolvedValue({ credit: "gamesnight" });
  mockPrintingImages.getForActivate.mockResolvedValue({
    id: PRINTING_IMAGE_ID,
    printingId: ON_PRINTING,
    face: "front",
  });
  mockPrintingImages.sideOnPrinting.mockResolvedValue("front");
  mockPrintingImages.faceIdOfImage.mockResolvedValue("face-1");
  mockPrintingDesk.printingIdsShowingFace.mockResolvedValue([ON_PRINTING]);
  mockPrintingDesk.getFaceLinks.mockResolvedValue({ face1Id: "face-1", face2Id: "face-2" });
});

describe("PATCH /printing-desk/images/:imageFileId", () => {
  it.each([
    { name: "writes the credit", body: { credit: "gamesnight" } },
    { name: "leaves an omitted credit alone", body: {} },
    { name: "clears a credit sent as null", body: { credit: null } },
  ])("$name", async ({ body }) => {
    const res = await patchImage(body);

    expect(res.status).toBe(204);
    expect(mockPrintingDesk.updateImageCredit).toHaveBeenCalledWith(IMAGE_FILE_ID, body);
  });

  it("rejects an unknown field", async () => {
    const res = await patchImage({ creditUrl: "https://example.test/post/1" });

    expect(res.status).toBe(400);
    expect(mockPrintingDesk.updateImageCredit).not.toHaveBeenCalled();
  });

  it("404s on an unknown image file", async () => {
    mockPrintingDesk.getImageCredit.mockResolvedValue(undefined);

    const res = await patchImage({ credit: "gamesnight" }, UNKNOWN_ID);

    expect(res.status).toBe(404);
    expect(mockPrintingDesk.updateImageCredit).not.toHaveBeenCalled();
  });

  it("records the old and new credit as an admin event", async () => {
    await patchImage({ credit: "someone else" });

    expect(mockAdminEvents.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "image.credit",
        entityType: "image",
        entityId: IMAGE_FILE_ID,
        oldValues: { credit: "gamesnight" },
        newValues: { credit: "someone else" },
      }),
    );
  });
});

describe("PATCH /printing-desk/printing-images/:printingImageId", () => {
  it("moves the image to the other side", async () => {
    const res = await patchFace({ face: "back" });

    expect(res.status).toBe(204);
    expect(mockPrintingImages.setFace).toHaveBeenCalledWith(PRINTING_IMAGE_ID, "back", ON_PRINTING);
    expect(mockPrintingImages.sideOnPrinting).toHaveBeenCalledWith(PRINTING_IMAGE_ID, ON_PRINTING);
    expect(mockCatalog.refreshCatalogViews).toHaveBeenCalled();
  });

  it("records the old and new side as an admin event", async () => {
    await patchFace({ face: "back" });

    expect(mockAdminEvents.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "image.face",
        entityType: "image",
        entityId: PRINTING_IMAGE_ID,
        oldValues: { face: "front" },
        newValues: { face: "back" },
      }),
    );
  });

  it("does nothing when the side is unchanged", async () => {
    const res = await patchFace({ face: "front" });

    expect(res.status).toBe(204);
    expect(mockPrintingImages.setFace).not.toHaveBeenCalled();
    expect(mockAdminEvents.insert).not.toHaveBeenCalled();
    expect(mockCatalog.refreshCatalogViews).not.toHaveBeenCalled();
  });

  it("400s moving an image to a second side the printing does not have", async () => {
    mockPrintingDesk.getFaceLinks.mockResolvedValue({ face1Id: "face-1", face2Id: null });

    const res = await patchFace({ face: "back" });

    expect(res.status).toBe(400);
    expect(mockPrintingImages.setFace).not.toHaveBeenCalled();
  });

  it("404s on an unknown printing image", async () => {
    mockPrintingImages.sideOnPrinting.mockResolvedValue(undefined);

    const res = await patchFace({ face: "back" }, UNKNOWN_ID);

    expect(res.status).toBe(404);
    expect(mockPrintingImages.setFace).not.toHaveBeenCalled();
  });
});

describe("grant holder scope", () => {
  beforeEach(() => {
    adminAccess = GRANT_HOLDER;
    mockAdminEvents.wasPrintingCreatedBy.mockResolvedValue(false);
  });

  it("403s moving an image onto a side a printing outside the desk also shows", async () => {
    mockPrintingDesk.isDeskPrinting.mockImplementation((id: string) =>
      Promise.resolve(id === ON_PRINTING),
    );
    mockPrintingDesk.printingIdsShowingFace.mockImplementation((faceId: string) =>
      Promise.resolve(faceId === "face-2" ? [ON_PRINTING, "p-base"] : [ON_PRINTING]),
    );

    const res = await patchFace({ face: "back" });

    expect(res.status).toBe(403);
    expect(mockPrintingImages.setFace).not.toHaveBeenCalled();
  });

  it("403s a credit edit on a file shared with a printing outside the desk", async () => {
    mockPrintingDesk.nonDeskPrintingIdsForImageFile.mockResolvedValue(["p-1"]);

    const res = await patchImage({ credit: "Nope" });

    expect(res.status).toBe(403);
    expect(mockPrintingDesk.updateImageCredit).not.toHaveBeenCalled();
  });

  it("403s moving an image to the other side on a printing outside the desk", async () => {
    mockPrintingDesk.isDeskPrinting.mockResolvedValue(false);

    const res = await patchFace({ face: "back" });

    expect(res.status).toBe(403);
    expect(mockPrintingImages.setFace).not.toHaveBeenCalled();
  });

  it("lets them move an image on a promo", async () => {
    mockPrintingDesk.isDeskPrinting.mockResolvedValue(true);

    const res = await patchFace({ face: "back" });

    expect(res.status).toBe(204);
    expect(mockPrintingImages.setFace).toHaveBeenCalled();
  });

  it("403s moving an image on a side a printing outside the desk also shows", async () => {
    mockPrintingDesk.isDeskPrinting.mockImplementation((id: string) =>
      Promise.resolve(id === ON_PRINTING),
    );
    mockPrintingDesk.printingIdsShowingFace.mockResolvedValue([
      ON_PRINTING,
      "d0000000-0001-4000-a000-000000000009",
    ]);

    const res = await patchFace({ face: "back" });

    expect(res.status).toBe(403);
    expect(mockPrintingImages.setFace).not.toHaveBeenCalled();
  });
});

describe("POST /printing-desk/printings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    adminAccess = FULL_ADMIN;
  });

  it("finishes the created printing once the desk has written it", async () => {
    const created = { printingId: "p-new", imageIds: [] };
    vi.mocked(createDeskPrinting).mockResolvedValue(created);

    const res = await app.request("/api/admin/v1/printing-desk/printings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cardId: "d0000000-0002-4000-a000-000000000001",
        setId: "d0000000-0003-4000-a000-000000000001",
        distributionChannelSlugs: [],
        markerSlugs: [],
        codeTba: false,
        shortCode: "OGN-P01",
        finish: "foil",
        language: "EN",
        size: "standard",
        announcedAt: null,
        releasedAt: null,
        releasePrecision: null,
        comment: null,
      }),
    });

    expect(res.status).toBe(201);
    expect(finishPrintingAccepts).toHaveBeenCalledWith(expect.anything(), mockIo, [created]);
  });

  it("403s a rarity from a grant holder", async () => {
    adminAccess = GRANT_HOLDER;
    const res = await app.request("/api/admin/v1/printing-desk/printings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cardId: "d0000000-0002-4000-a000-000000000001",
        setId: "d0000000-0003-4000-a000-000000000001",
        distributionChannelSlugs: [],
        markerSlugs: [],
        codeTba: false,
        shortCode: "OGN-P01",
        finish: "foil",
        language: "EN",
        size: "standard",
        rarity: "epic",
        announcedAt: null,
        releasedAt: null,
        releasePrecision: null,
        comment: null,
      }),
    });

    expect(res.status).toBe(403);
    expect(createDeskPrinting).not.toHaveBeenCalled();
  });

  it("403s a new second face from a grant holder", async () => {
    adminAccess = GRANT_HOLDER;
    const res = await app.request("/api/admin/v1/printing-desk/printings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cardId: "d0000000-0002-4000-a000-000000000001",
        setId: "d0000000-0003-4000-a000-000000000001",
        distributionChannelSlugs: [],
        markerSlugs: [],
        codeTba: false,
        shortCode: "OGN-P01",
        finish: "foil",
        language: "EN",
        size: "standard",
        announcedAt: null,
        releasedAt: null,
        releasePrecision: null,
        comment: null,
        pairedSide: {
          cardId: "d0000000-0002-4000-a000-000000000002",
          printingFields: {
            shortCode: "OGN-P01b",
            publicCode: "OGN-P01b",
            setId: "OGN",
            rarity: "epic",
            artist: "Kudos",
          },
        },
      }),
    });

    expect(res.status).toBe(403);
    expect(createDeskPrinting).not.toHaveBeenCalled();
  });
});
