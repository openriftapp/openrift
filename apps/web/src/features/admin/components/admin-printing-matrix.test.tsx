import type { AdminPrintingImageResponse } from "@openrift/shared/types/api/admin";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { makeAdminCardDetail, makeAdminPrinting } from "@/test/factories";

vi.mock("@/components/ui/img-with-fallback", () => ({
  ImgWithFallback: ({ src }: { src: string }) => <img src={src} alt="" />,
}));
vi.mock("@/features/admin/hooks/use-languages", () => ({
  useLanguages: () => ({ data: { languages: [{ code: "EN" }, { code: "DE" }] } }),
}));
vi.mock("@/features/catalog-workspace/hooks/use-value-labels", () => ({
  useValueLabels: () => ({
    markers: { promo: "Promo" },
    channels: { "tft-crossover": "Events › TFT crossover" },
  }),
}));
vi.mock("@/hooks/use-enums", () => ({
  useLanguageColors: () => ({}),
  useLanguageLabels: () => ({}),
  useEnumOrders: () => ({
    labels: { rarities: {}, finishes: {}, artVariants: {}, cardSizes: {} },
  }),
}));

const { AdminPrintingMatrix } = await import("./admin-printing-matrix");
const { createPrintingHoverStore, PrintingHoverStoreContext } =
  await import("@/features/catalog-workspace/stores/printing-hover-store");

function backImage(printingId: string): AdminPrintingImageResponse {
  return {
    id: "image-1",
    printingId,
    imageFileId: "file-1",
    face: "back",
    originalUrl: "https://img.test/own-back.png",
    rehostedUrl: null,
    rotation: 0,
    needsTrim: false,
    needsLevels: false,
    isActive: true,
    activateWhenRehosted: false,
    isReviewed: true,
    addedAt: "2026-09-01T12:00:00.000Z",
    uploadedByName: null,
    fileInUseElsewhere: false,
    rehostFailure: null,
  };
}

function previewSources(): (string | null)[] {
  return [...document.querySelectorAll("[data-slot=hover-card-content] img")].map((img) =>
    img.getAttribute("src"),
  );
}

describe("AdminPrintingMatrix", () => {
  it("previews the face under the pointer on a paired printing", async () => {
    const printing = makeAdminPrinting({
      side: 2,
      pairedFace: {
        faceId: "face-2",
        cardId: "other-card",
        cardName: "Other Face",
        cardSlug: "OGN-002",
        shortCode: "OGN-002/300",
        publicCode: "OGN-002/300",
        imageUrl: "https://img.test/other-front.png",
      },
    });
    const detail = makeAdminCardDetail({
      printings: [printing],
      printingImages: [backImage(printing.id)],
    });
    const user = userEvent.setup();
    render(
      <AdminPrintingMatrix
        detail={detail}
        landscape={false}
        onOpen={() => {}}
        printings={[printing]}
      />,
    );

    const trigger = screen.getByRole("button", { name: /OGN-001/u });
    const [first, second] = [...trigger.querySelectorAll<HTMLElement>(":scope > span > span")];
    if (first === undefined || second === undefined) {
      throw new Error("paired thumbs missing");
    }
    await user.hover(first);
    await waitFor(() => {
      expect(previewSources()).toEqual(["https://img.test/other-front.png"]);
    });
    await user.hover(second);
    await waitFor(() => {
      expect(previewSources()).toEqual(["https://img.test/own-back.png"]);
    });
  });

  it("renders one table per set with the set name in its header", () => {
    const printings = [
      makeAdminPrinting({ setId: "set-origins", setName: "Origins", shortCode: "OGN-001" }),
      makeAdminPrinting({
        setId: "set-spiritforged",
        setName: "Spiritforged",
        shortCode: "SFD-001",
        language: "DE",
      }),
    ];
    render(
      <AdminPrintingMatrix
        detail={makeAdminCardDetail({ printings })}
        landscape={false}
        onOpen={() => {}}
      />,
    );

    expect(screen.getByText("Origins")).toBeInTheDocument();
    expect(screen.getByText("Spiritforged")).toBeInTheDocument();
    expect(screen.getAllByRole("list")).toHaveLength(2);
    expect(screen.getAllByText("DE")).toHaveLength(2);
  });

  it("names distribution channels by label in the printing table", () => {
    const printing = makeAdminPrinting({
      markerSlugs: ["promo"],
      distributionChannelSlugs: ["tft-crossover"],
    });
    render(
      <AdminPrintingMatrix
        detail={makeAdminCardDetail({ printings: [printing] })}
        landscape={false}
        onOpen={() => {}}
        printings={[printing]}
      />,
    );

    expect(screen.getByText("Events › TFT crossover")).toBeInTheDocument();
    expect(screen.getByText("Promo")).toBeInTheDocument();
    expect(screen.queryByText("tft-crossover")).toBeNull();
  });

  it("names both cards of a paired printing in code order", () => {
    const printing = makeAdminPrinting({
      side: 2,
      pairedFace: {
        faceId: "face-2",
        cardId: "other-card",
        cardName: "Recruit",
        cardSlug: "UNL-T05",
        shortCode: "UNL-T05",
        publicCode: "UNL-T05",
        imageUrl: null,
      },
    });
    render(
      <AdminPrintingMatrix
        detail={makeAdminCardDetail({ displayName: "Buff", printings: [printing] })}
        landscape={false}
        onOpen={() => {}}
        printings={[printing]}
      />,
    );

    expect(screen.getByText("Recruit // Buff")).toBeInTheDocument();
  });

  it("shows a placeholder where a new printing would land and reports hover and click", async () => {
    const existing = makeAdminPrinting({ id: "p-en", shortCode: "OGN-001" });
    const ghost = {
      key: "group-1",
      printing: makeAdminPrinting({
        id: "ghost:group-1",
        shortCode: "SFD-010",
        setId: "new-set:sfd",
      }),
      imageUrl: null,
      sourceName: "Source A",
    };
    const store = createPrintingHoverStore();
    const onGhostOpen = vi.fn();
    const user = userEvent.setup();
    render(
      <PrintingHoverStoreContext value={store}>
        <AdminPrintingMatrix
          detail={makeAdminCardDetail({ printings: [existing] })}
          landscape={false}
          onOpen={() => {}}
          printings={[existing]}
          ghosts={[ghost]}
          onGhostOpen={onGhostOpen}
        />
      </PrintingHoverStoreContext>,
    );

    const cell = screen.getByRole("button", { name: "SFD-010, EN, new from Source A" });
    expect(screen.getByText("New")).toBeInTheDocument();
    await user.hover(cell);
    expect(store.getState().ghostKey).toBe("group-1");
    await user.click(cell);
    expect(onGhostOpen).toHaveBeenCalledWith("group-1");
  });

  it("reports hovering a printing with pending work", async () => {
    const printing = makeAdminPrinting({ id: "p-1", shortCode: "OGN-001" });
    const store = createPrintingHoverStore();
    const user = userEvent.setup();
    render(
      <PrintingHoverStoreContext value={store}>
        <AdminPrintingMatrix
          detail={makeAdminCardDetail({ printings: [printing] })}
          landscape={false}
          onOpen={() => {}}
          printings={[printing]}
          highlightedIds={new Set(["p-1"])}
        />
      </PrintingHoverStoreContext>,
    );

    await user.hover(screen.getByRole("button", { name: "OGN-001, EN, has pending work" }));
    expect(store.getState().printingId).toBe("p-1");
  });
});
