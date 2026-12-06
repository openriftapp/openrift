import type {
  AdminPrintingImageResponse,
  AdminPrintingResponse,
  CandidatePrintingResponse,
} from "@openrift/shared/types/api/admin";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeduplicatedSourceImage } from "@/features/admin/components/card-detail-shared";
import type { FaceRow } from "@/features/admin/lib/face-rows";
import { buildFaceRows } from "@/features/admin/lib/face-rows";
import { useAdminCardFoldStore } from "@/features/admin/stores/admin-card-fold-store";
import { createStoreResetter } from "@/test/store-helpers";

const captured = vi.hoisted(() => ({
  spreadsheet: null as {
    candidateRows?: unknown[];
    fields?: { key: string }[];
    onCellClick?: (field: string, value: unknown, candidateId: string) => void;
  } | null,
  switcher: null as {
    images?: AdminPrintingImageResponse[];
    sourceImages?: DeduplicatedSourceImage[];
    siblingImages?: { imageFileId: string; printingLabel: string }[];
    derivedArtLabel?: string | null;
  } | null,
  checkAll: vi.fn(),
  checkSource: vi.fn(),
  deletePrinting: vi.fn(),
  acceptField: vi.fn(),
  toastSuccess: vi.fn(),
  sourceImageCells: [] as { url: string; isUsed: boolean }[],
}));

vi.mock("@/features/admin/components/candidate-spreadsheet", () => ({
  // The image tools and the sources' art live in the grid's cells, so the stub
  // must render both slots for them to mount.
  CandidateSpreadsheet: (props: {
    candidateRows?: { id: string }[];
    onCellClick?: (field: string, value: unknown, candidateId: string) => void;
    renderActiveCell?: (field: { key: string }) => ReactNode;
    renderCandidateCell?: (field: { key: string }, row: { id: string }) => ReactNode;
  }) => {
    captured.spreadsheet = props;
    return (
      <>
        {props.renderActiveCell?.({ key: "imageUrl" })}
        {(props.candidateRows ?? []).map((row) => (
          <div key={row.id}>{props.renderCandidateCell?.({ key: "imageUrl" }, row)}</div>
        ))}
      </>
    );
  },
}));

vi.mock("@/features/admin/components/printing-source-image-cell", () => ({
  PrintingSourceImageCell: (props: { url: string; isUsed: boolean }) => {
    captured.sourceImageCells.push({ url: props.url, isUsed: props.isUsed });
    return null;
  },
}));

vi.mock("@/features/admin/components/printing-image-switcher", () => ({
  PrintingImageSwitcher: (props: {
    images?: AdminPrintingImageResponse[];
    sourceImages?: DeduplicatedSourceImage[];
    siblingImages?: { imageFileId: string; printingLabel: string }[];
    derivedArtLabel?: string | null;
  }) => {
    captured.switcher = props;
    return null;
  },
}));

vi.mock("@/features/admin/components/printing-citations-editor", () => ({
  PrintingCitationsEditorView: () => <div data-testid="citations-editor" />,
}));

// The real chip reads language colors from the /init suspense query.
vi.mock("@/components/language-chip", () => ({
  LanguageChip: ({ code }: { code: string }) => <span>{code}</span>,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="/admin/printings">{children}</a>,
}));

vi.mock("sonner", () => ({ toast: { success: captured.toastSuccess } }));

const stubMutation = { mutate: vi.fn(), isPending: false };
vi.mock("@/features/admin/hooks/use-admin-card-mutations", () => ({
  useAcceptPrintingField: () => ({
    mutate: captured.acceptField,
    mutateAsync: captured.acceptField,
    isPending: false,
  }),
  useCheckAllCandidatePrintings: () => ({ mutate: captured.checkAll, isPending: false }),
  useCheckCandidatePrinting: () => ({ mutate: captured.checkSource, isPending: false }),
  useCopyCandidatePrinting: () => stubMutation,
  useDeleteCandidatePrinting: () => stubMutation,
  useDeletePrinting: () => ({ mutate: captured.deletePrinting, isPending: false }),
  useLinkCandidatePrintings: () => stubMutation,
  useUncheckCandidatePrinting: () => stubMutation,
}));

vi.mock("@/features/admin/hooks/use-ignored-candidates", () => ({
  useIgnoreCandidatePrinting: () => stubMutation,
}));

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({ labels: { rarities: {}, finishes: {}, artVariants: {} } }),
}));

vi.mock("@/features/admin/hooks/use-markers", () => ({
  useMarkers: () => ({ data: { markers: [] } }),
}));

// The real menu renders its items only while open.
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => null,
  DropdownMenuTrigger: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

import { PrintingReviewCard } from "./printing-review-card";

const CARD_ID = "yasuo";

function stubPrinting(overrides: Partial<AdminPrintingResponse> = {}): AdminPrintingResponse {
  return {
    id: "p1",
    side: 1,
    faceId: "f1",
    pairedFace: null,
    shortCode: "OGN-001",
    publicCode: "OGN-001",
    cardId: "card-1",
    expectedPrintingId: "OGN-001::foil",
    setSlug: "ogn",
    language: "EN",
    markerSlugs: [],
    rarity: "rare",
    artVariant: "normal",
    isSigned: false,
    finish: "foil",
    size: "standard",
    canonicalRank: 0,
    fallbackArtMode: "auto",
    fallbackImageFileId: null,
    ...overrides,
  } as AdminPrintingResponse;
}

function stubSource(overrides: Partial<CandidatePrintingResponse> = {}): CandidatePrintingResponse {
  return {
    id: "cp1",
    printingId: "p1",
    candidateCardId: "cc1",
    externalId: "x1",
    finish: "foil",
    imageUrl: null,
    checkedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  } as CandidatePrintingResponse;
}

function stubImage(
  overrides: Partial<AdminPrintingImageResponse> = {},
): AdminPrintingImageResponse {
  return {
    id: "img1",
    printingId: "p1",
    imageFileId: "file-1",
    face: "front",
    originalUrl: "https://cdn.test/a.png",
    rehostedUrl: null,
    isActive: true,
    ...overrides,
  } as AdminPrintingImageResponse;
}

function renderCard({
  printing = stubPrinting(),
  ...props
}: Partial<React.ComponentProps<typeof PrintingReviewCard>> & {
  printing?: AdminPrintingResponse;
} = {}): ReturnType<typeof render> {
  const [face] = buildFaceRows([printing]) as [FaceRow];
  return render(
    <PrintingReviewCard
      face={face}
      cardSlug={CARD_ID}
      cardName="Annie"
      canOpenPrintingPages
      printings={[printing]}
      candidatePrintings={[]}
      printingImages={[]}
      citations={[]}
      sourceLabels={{}}
      sourceNames={{}}
      sourceSubmitters={{}}
      providerSettings={[]}
      printingSourceFields={[]}
      setTotals={{}}
      costKeywords={[]}
      invalidates={[]}
      isAdmin
      agreedFieldsFolded
      onAgreedFieldsFoldedChange={vi.fn()}
      {...props}
    />,
  );
}

let resetStore: () => void;

beforeEach(() => {
  resetStore = createStoreResetter(useAdminCardFoldStore);
  useAdminCardFoldStore.getState().setCollapsedForCard(CARD_ID, new Set());
  captured.spreadsheet = null;
  captured.switcher = null;
  captured.checkAll.mockReset();
  captured.checkSource.mockReset();
  captured.deletePrinting.mockReset();
  captured.acceptField.mockReset();
  captured.acceptField.mockResolvedValue({ written: true });
  captured.toastSuccess.mockReset();
  captured.sourceImageCells = [];
});

afterEach(() => {
  resetStore();
});

describe("PrintingReviewCard", () => {
  it("shows the printing label in the collapsed row", () => {
    const { getByText } = renderCard({
      candidatePrintings: [stubSource({ id: "cp1" }), stubSource({ id: "cp2" })],
    });

    expect(getByText("OGN-001::foil")).toBeTruthy();
  });

  it("passes only its own sources and images down", () => {
    renderCard({
      candidatePrintings: [stubSource({ id: "cp1" }), stubSource({ id: "cp3", printingId: "p2" })],
      printingImages: [stubImage({ id: "img1" }), stubImage({ id: "img2", printingId: "p2" })],
    });

    expect(captured.spreadsheet?.candidateRows).toHaveLength(1);
    expect(captured.switcher?.images?.map((i) => i.id)).toEqual(["img1"]);
  });

  it.each([
    { mode: "auto", fallbackImageFileId: null, badgeShown: false },
    { mode: "pinned", fallbackImageFileId: "file-2", badgeShown: true },
  ] as const)(
    "with no active image and fallback mode $mode, shows the substitute badge: $badgeShown",
    ({ mode, fallbackImageFileId, badgeShown }) => {
      const { queryByText } = renderCard({
        printing: stubPrinting({ fallbackArtMode: mode, fallbackImageFileId }),
        printingImages: [stubImage({ isActive: false })],
      });

      expect(queryByText("substitute image") !== null).toBe(badgeShown);
    },
  );

  it.each([
    {
      name: "the standard printing that carries art",
      props: () => {
        const own = stubPrinting({ id: "p1", finish: "metal", canonicalRank: 5 });
        const standard = stubPrinting({
          id: "p2",
          expectedPrintingId: "OGN-001 · normal · EN",
          finish: "normal",
        });
        return {
          printing: own,
          printings: [own, standard],
          printingImages: [
            stubImage({ id: "img2", printingId: "p2", rehostedUrl: "https://cdn.test/rehosted/b" }),
          ],
        };
      },
      expected: "OGN-001 · normal · EN",
    },
    {
      name: "null when no standard printing carries art",
      props: () => ({ printingImages: [] }),
      expected: null,
    },
  ])("passes down $name as the derived art label", ({ props, expected }) => {
    renderCard(props());

    expect(captured.switcher?.derivedArtLabel).toBe(expected);
  });

  it("draws a placeholder instead of a broken image when nothing is active", () => {
    const { container } = renderCard({ printingImages: [] });

    expect(container.querySelector('img[alt="OGN-001::foil"]')).toBeNull();
  });

  it("offers a source link from the menu while the printing has none", () => {
    const { getByText } = renderCard();

    expect(getByText("Add source link")).toBeTruthy();
  });

  it("drops the menu's source link once the card's citations show one for this printing", () => {
    const { queryByText } = renderCard({
      citations: [{ id: "c1", label: "Unboxing", sourceUrl: null, canEdit: true }],
    });

    expect(queryByText("Add source link")).toBeNull();
  });

  it("marks a source image the printing already carries as used", () => {
    renderCard({
      candidatePrintings: [
        stubSource({ id: "cp1", imageUrl: "https://cdn.test/a.png" }),
        stubSource({ id: "cp2", imageUrl: "https://cdn.test/b.png" }),
      ],
      printingImages: [stubImage({ originalUrl: "https://cdn.test/a.png" })],
    });

    expect(captured.sourceImageCells).toEqual([
      { url: "https://cdn.test/a.png", isUsed: true },
      { url: "https://cdn.test/b.png", isUsed: false },
    ]);
  });

  it("offers other printings' images as substitute art, never this printing's own", () => {
    const own = stubPrinting({ id: "p1" });
    const sibling = stubPrinting({ id: "p2", expectedPrintingId: "OGN-001 · foil · EN" });
    renderCard({
      printing: own,
      printings: [own, sibling],
      printingImages: [
        stubImage({ id: "img1", imageFileId: "file-1" }),
        stubImage({ id: "img2", printingId: "p2", imageFileId: "file-2" }),
      ],
    });

    expect(captured.switcher?.siblingImages).toEqual([
      expect.objectContaining({ imageFileId: "file-2", printingLabel: "OGN-001 · foil · EN" }),
    ]);
  });

  it("offers a shared image file once", () => {
    const own = stubPrinting({ id: "p1" });
    renderCard({
      printing: own,
      printings: [own, stubPrinting({ id: "p2" }), stubPrinting({ id: "p3" })],
      printingImages: [
        stubImage({ id: "img2", printingId: "p2", imageFileId: "file-shared" }),
        stubImage({ id: "img3", printingId: "p3", imageFileId: "file-shared" }),
      ],
    });

    expect(captured.switcher?.siblingImages).toHaveLength(1);
  });

  it("renders the body only while expanded, and folds on a header click", () => {
    const { getByText } = renderCard();
    expect(captured.spreadsheet).not.toBeNull();

    captured.spreadsheet = null;
    getByText("OGN-001::foil").click();

    expect(useAdminCardFoldStore.getState().collapsedBySlug[CARD_ID]?.has("f1")).toBe(true);
    expect(captured.spreadsheet).toBeNull();
  });

  it.each([
    {
      name: "the store already has the printing folded",
      arrange: () => useAdminCardFoldStore.getState().togglePrinting(CARD_ID, "f1"),
    },
    { name: "the page has not seeded the card's folds yet", arrange: () => resetStore() },
  ])("starts collapsed when $name", ({ arrange }) => {
    arrange();
    renderCard();

    expect(captured.spreadsheet).toBeNull();
  });

  it("names each unchecked source, and checks the one that is clicked", () => {
    const { getByText, queryByText } = renderCard({
      candidatePrintings: [
        stubSource({ id: "cp1", candidateCardId: "cc1", checkedAt: null }),
        stubSource({ id: "cp2", candidateCardId: "cc2", checkedAt: null }),
        stubSource({ id: "cp3", candidateCardId: "cc3" }),
      ],
      sourceLabels: { cc1: "gallery", cc2: "piltover", cc3: "riftbinder" },
    });

    expect(queryByText("riftbinder")).toBeNull();
    getByText("piltover").click();
    expect(captured.checkSource).toHaveBeenCalledWith("cp2");
  });

  it("offers one more button to check every unchecked source at once", () => {
    const { getByText } = renderCard({
      candidatePrintings: [
        stubSource({ id: "cp1", candidateCardId: "cc1", checkedAt: null }),
        stubSource({ id: "cp2", candidateCardId: "cc2", checkedAt: null }),
      ],
      sourceLabels: { cc1: "gallery", cc2: "piltover" },
    });

    getByText("All 2").click();
    expect(captured.checkAll).toHaveBeenCalledWith({ extraIds: ["cp1", "cp2"] });
  });

  it("names no source once every one of them is checked", () => {
    const { queryByText } = renderCard({
      candidatePrintings: [stubSource({ candidateCardId: "cc1" })],
      sourceLabels: { cc1: "gallery" },
    });

    expect(queryByText("gallery")).toBeNull();
  });

  it("hides the triage actions from non-admins", () => {
    const { queryByText } = renderCard({
      isAdmin: false,
      candidatePrintings: [stubSource({ candidateCardId: "cc1", checkedAt: null })],
      sourceLabels: { cc1: "gallery" },
    });

    expect(queryByText("gallery")).toBeNull();
    expect(captured.spreadsheet).not.toBeNull();
  });

  it.each([
    { viewer: "an admin", isAdmin: true, shown: true },
    { viewer: "a card-review grant holder", isAdmin: false, shown: false },
  ])("shows the citation editor to $viewer: $shown", ({ isAdmin, shown }) => {
    expect(renderCard({ isAdmin }).queryByTestId("citations-editor") !== null).toBe(shown);
  });

  it("renders the language prefix as a chip", () => {
    const { getByText } = renderCard({
      printing: stubPrinting({ expectedPrintingId: "EN:OGN-001::foil" }),
    });

    expect(getByText("EN")).toBeTruthy();
    expect(getByText("OGN-001::foil")).toBeTruthy();
  });

  it("offers the old value back after accepting one from a source", async () => {
    renderCard({
      printing: stubPrinting({ artist: "Base Artist" }),
      candidatePrintings: [stubSource({ id: "cp1", candidateCardId: "cc1" })],
      sourceLabels: { cc1: "tacter" },
      printingSourceFields: [{ key: "artist", label: "Artist" }],
    });

    captured.spreadsheet?.onCellClick?.("artist", "Zoya", "cp1");

    expect(captured.acceptField).toHaveBeenCalledWith({
      printingId: "p1",
      faceId: "f1",
      field: "artist",
      value: "Zoya",
      source: "provider",
    });
    await vi.waitFor(() => expect(captured.toastSuccess).toHaveBeenCalledOnce());

    const [message, options] = captured.toastSuccess.mock.calls[0] as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(message).toBe("Used Artist from tacter");

    options.action.onClick();
    expect(captured.acceptField).toHaveBeenLastCalledWith({
      printingId: "p1",
      faceId: "f1",
      field: "artist",
      value: "Base Artist",
      source: "manual",
      expected: "Zoya",
    });
  });

  describe("a face on two printings", () => {
    const withEmpowered = stubPrinting({
      id: "p1",
      side: 2,
      pairedFace: {
        faceId: "fe",
        cardId: "other-card",
        cardName: "Empowered",
        cardSlug: "empowered",
        shortCode: "VEN-T01",
        publicCode: "VEN-T01",
        imageUrl: null,
      },
    });
    const withShadowClone = stubPrinting({
      id: "p2",
      side: 2,
      pairedFace: {
        faceId: "fs",
        cardId: "other-card",
        cardName: "Shadow Clone",
        cardSlug: "x",
        shortCode: "VEN-T05",
        publicCode: "VEN-T05",
        imageUrl: null,
      },
    });
    const [sharedFace] = buildFaceRows([withEmpowered, withShadowClone]) as [FaceRow];
    const fields = [
      { key: "artist", label: "Artist" },
      { key: "size", label: "Size" },
    ] as never[];

    it("pools the sources of both printings", () => {
      renderCard({
        face: sharedFace,
        printings: [withEmpowered, withShadowClone],
        candidatePrintings: [
          stubSource({ id: "cp1", printingId: "p1" }),
          stubSource({ id: "cp2", printingId: "p2" }),
          stubSource({ id: "cp3", printingId: "p9" }),
        ],
      });

      expect(captured.spreadsheet?.candidateRows).toHaveLength(2);
    });

    it("leaves the printing fields to the printing pages", () => {
      renderCard({ face: sharedFace, printingSourceFields: fields });

      expect(captured.spreadsheet?.fields?.map((field) => field.key)).toEqual(["artist"]);
    });

    it("names both printings with their other face", () => {
      const { getByText } = renderCard({ face: sharedFace });

      expect(getByText("On 2 printings")).toBeTruthy();
      expect(getByText("Empowered // Annie")).toBeTruthy();
      expect(getByText("Shadow Clone // Annie")).toBeTruthy();
    });

    it("offers no printing actions, they belong to one printing", () => {
      const { queryByText } = renderCard({ face: sharedFace });

      expect(queryByText("Printing actions")).toBeNull();
    });
  });

  it("keeps the printing fields on a face that is on one printing", () => {
    renderCard({
      printingSourceFields: [
        { key: "artist", label: "Artist" },
        { key: "size", label: "Size" },
      ] as never[],
    });

    expect(captured.spreadsheet?.fields?.map((field) => field.key)).toEqual(["artist", "size"]);
  });

  it("shows no Undo toast when the accept fails", async () => {
    captured.acceptField.mockRejectedValueOnce(new Error("conflict"));
    renderCard({
      printing: stubPrinting({ artist: "Base Artist" }),
      candidatePrintings: [stubSource({ id: "cp1", candidateCardId: "cc1" })],
      sourceLabels: { cc1: "tacter" },
      printingSourceFields: [{ key: "artist", label: "Artist" }],
    });

    captured.spreadsheet?.onCellClick?.("artist", "Zoya", "cp1");
    await vi.waitFor(() => expect(captured.acceptField).toHaveBeenCalledOnce());
    await Promise.resolve();
    await Promise.resolve();

    expect(captured.toastSuccess).not.toHaveBeenCalled();
  });

  it("writes an empty previous value back as null", async () => {
    renderCard({
      printing: stubPrinting({ artist: undefined }),
      candidatePrintings: [stubSource({ id: "cp1", candidateCardId: "cc1" })],
      sourceLabels: { cc1: "tacter" },
      printingSourceFields: [{ key: "artist", label: "Artist" }],
    });

    captured.spreadsheet?.onCellClick?.("artist", "Zoya", "cp1");
    await vi.waitFor(() => expect(captured.toastSuccess).toHaveBeenCalledOnce());
    const [, options] = captured.toastSuccess.mock.calls[0] as [
      string,
      { action: { onClick: () => void } },
    ];
    options.action.onClick();

    expect(captured.acceptField).toHaveBeenLastCalledWith({
      printingId: "p1",
      faceId: "f1",
      field: "artist",
      value: null,
      source: "manual",
      expected: "Zoya",
    });
  });
});
