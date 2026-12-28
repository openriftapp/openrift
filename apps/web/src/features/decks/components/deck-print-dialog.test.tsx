import { deckCardKey } from "@openrift/shared/deck-cards";
import type * as ReactQuery from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckOwnershipData } from "@/features/decks/lib/deck-ownership-types";
import type * as ShareImage from "@/lib/share-image";
import { stubCardOwnership, stubDeckBuilderCard } from "@/test/factories";

const { fetchImageBlobMock, fetchImageBlobFromPostMock, downloadImageAsPdfMock, session, proxies } =
  vi.hoisted(() => ({
    fetchImageBlobMock: vi.fn(),
    fetchImageBlobFromPostMock: vi.fn(),
    downloadImageAsPdfMock: vi.fn(),
    session: { data: undefined as { user: { id: string } } | undefined },
    proxies: new Map<string, Map<string, number>>(),
  }));

vi.mock("@/lib/share-image", async (importOriginal) => ({
  ...(await importOriginal<typeof ShareImage>()),
  fetchImageBlob: fetchImageBlobMock,
  fetchImageBlobFromPost: fetchImageBlobFromPostMock,
}));

vi.mock("@/lib/image-pdf", () => ({ downloadImageAsPdf: downloadImageAsPdfMock }));

vi.mock("@/lib/site-config", () => ({ getSiteUrl: () => "https://openrift.app" }));

vi.mock("@/features/decks/hooks/use-deck-builder", () => ({ useDeckCards: () => [] }));

vi.mock("@/hooks/use-session", () => ({ useSession: () => session }));

vi.mock("@/features/decks/hooks/use-viewer-deck-ownership", () => ({
  useViewerDeckOwnership: () => undefined,
}));

vi.mock("@/features/decks/hooks/use-proxy-copies-by-card", () => ({
  useProxyCopiesByCard: (enabled: boolean, homeCollectionId?: string) =>
    enabled ? (proxies.get(homeCollectionId ?? "") ?? NO_PROXIES) : undefined,
}));

// Only the client read is stubbed; the module graph pulls a real QueryClient through the server cache.
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof ReactQuery>()),
  useQueryClient: () => ({}),
}));

import { DeckPrintDialog, DeckSheetPrintPanel } from "./deck-print-dialog";

const NO_PROXIES = new Map<string, number>();

const cards = [stubDeckBuilderCard({ cardId: "card-1", cardName: "Yasuo", quantity: 3 })];

describe("DeckSheetPrintPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchImageBlobMock.mockResolvedValue(new Blob());
    fetchImageBlobFromPostMock.mockResolvedValue(new Blob());
  });

  it("renders a public deck's sheet through the share token, not the owner route", async () => {
    render(
      <DeckSheetPrintPanel
        deckId="deck-1"
        deckName="Yasuo Aggro"
        cards={cards}
        publicSource={{ shareToken: "tok123", imageVersion: 42 }}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(fetchImageBlobMock).toHaveBeenCalledWith(
      "https://openrift.app/api/v1/decks/share/tok123/image.png?v=42-r2&size=hq",
    );
    expect(fetchImageBlobFromPostMock).not.toHaveBeenCalled();
  });

  it("drops the scan code from a public deck's sheet when the viewer unticks it", async () => {
    render(
      <DeckSheetPrintPanel
        deckId="deck-1"
        deckName="Yasuo Aggro"
        cards={cards}
        publicSource={{ shareToken: "tok123", imageVersion: 42 }}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: /scan code/iu }));
    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(fetchImageBlobMock).toHaveBeenCalledWith(
      "https://openrift.app/api/v1/decks/share/tok123/image.png?v=42-r2&size=hq&qr=0",
    );
  });

  it("keeps a deck the viewer owns on the owner route", async () => {
    render(<DeckSheetPrintPanel deckId="deck-1" deckName="Yasuo Aggro" cards={cards} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(fetchImageBlobMock).toHaveBeenCalledWith(
      "https://openrift.app/api/v1/decks/deck-1/image.png?size=hq&qr=0",
    );
    expect(downloadImageAsPdfMock).toHaveBeenCalledWith(expect.any(Blob), "yasuo-aggro-sheet.pdf");
  });

  it("hides the scan code option for an owned deck that is not shared", async () => {
    render(<DeckSheetPrintPanel deckId="deck-1" deckName="Yasuo Aggro" cards={cards} />);

    expect(screen.queryByRole("checkbox", { name: /scan code/iu })).toBeNull();
  });

  it("offers the scan code for an owned deck that is shared", async () => {
    render(<DeckSheetPrintPanel deckId="deck-1" deckName="Yasuo Aggro" cards={cards} isShared />);
    const user = userEvent.setup();
    expect(screen.getByRole("checkbox", { name: /scan code/iu })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));

    expect(fetchImageBlobMock).toHaveBeenCalledWith(
      "https://openrift.app/api/v1/decks/deck-1/image.png?size=hq",
    );
  });
});

describe("DeckPrintDialog proxy scope", () => {
  const yasuo = cards[0];
  const ownershipData = {
    byDeckEntry: new Map([[deckCardKey(yasuo), stubCardOwnership({ shortfall: 2 })]]),
    missingCount: 2,
  } as Partial<DeckOwnershipData> as DeckOwnershipData;

  function renderProxies(props: Partial<Parameters<typeof DeckPrintDialog>[0]> = {}) {
    return render(
      <DeckPrintDialog
        kind="proxies"
        open
        onOpenChange={() => {}}
        deckId="deck-1"
        deckName="Yasuo Aggro"
        cards={cards}
        {...props}
      />,
    );
  }

  beforeEach(() => {
    session.data = { user: { id: "user-1" } };
    proxies.clear();
  });

  it("hides the choice from a logged-out viewer", () => {
    session.data = undefined;
    renderProxies({ ownershipData });
    expect(screen.queryByText("Cards to print")).toBeNull();
  });

  it("hides the choice where no ownership can be known", () => {
    renderProxies();
    expect(screen.queryByText("Cards to print")).toBeNull();
  });

  it("opens on the missing copies when asked to", () => {
    renderProxies({ ownershipData, initialScope: "missing" });
    expect(screen.getByText("Missing cards only (2)")).toBeTruthy();
  });

  it("counts proxies this deck can use as not missing", () => {
    proxies.set("deck-box", new Map([["card-1", 1]]));
    renderProxies({ ownershipData, homeCollectionId: "deck-box", initialScope: "missing" });
    expect(screen.getByText("Missing cards only (1)")).toBeTruthy();
  });

  it("opens on the entire deck by default", () => {
    renderProxies({ ownershipData });
    expect(screen.getByText("Entire deck (3)")).toBeTruthy();
  });
});
