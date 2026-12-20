import type { CardTradeLiveAnnotation } from "@openrift/shared/types/api/card-trade";
import type { Printing } from "@openrift/shared/types/catalog";
import { render, screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CardThumbnailDisplay } from "@/features/cards/hooks/use-card-thumbnail-display";
import { createGridSelectionStore } from "@/features/cards/stores/grid-selection-store";
import { layoutStoresWrapper } from "@/test/collection-layout-stores";
import { stubCopy, stubPrinting } from "@/test/factories";
import { rowActionsWrapper } from "@/test/row-actions";

// Two printings of one card — the /collections "printings" view renders each
// as its own cell, both sharing a cardId (e.g. "Chaos Rune" + "Chaos Rune SFD").
const cardId = "card-chaos-rune";
const printingX = stubPrinting({ printingId: "p-x", cardId, card: { name: "Chaos Rune" } });
const printingY = stubPrinting({ printingId: "p-y", cardId, card: { name: "Chaos Rune" } });

// Owned copies per printing, all in the same collection.
const copiesByPrinting: Record<string, string[]> = {
  "p-x": ["cx1", "cx2"],
  "p-y": ["cy1"],
};

const proxyCopyIds = new Set<string>();
// All cards leaves proxies out of the counts; a single collection counts them.
let countsIncludeProxies = true;
const reservedCopyIds = new Set<string>();
const loanedCopyIds = new Set<string>();
let liveAnnotations: CardTradeLiveAnnotation[] = [];

function copiesFor(printingIds: readonly string[]): string[] {
  return printingIds.flatMap((id) => copiesByPrinting[id] ?? []);
}

vi.mock("@/features/collections/hooks/use-owned-count", () => ({
  useCopyRowsForPrintings: (printingIds: readonly string[]) => ({
    data: printingIds.flatMap((printingId) =>
      (copiesByPrinting[printingId] ?? []).map((id) =>
        stubCopy({
          id,
          printingId,
          isProxy: proxyCopyIds.has(id),
          reserved: reservedCopyIds.has(id),
          onLoan: loanedCopyIds.has(id),
        }),
      ),
    ),
  }),
  useTileOwnedCounts: (printingId: string, siblingIds: readonly string[] | undefined) => {
    const counted = (ids: readonly string[]) =>
      copiesFor(ids).filter((id) => countsIncludeProxies || !proxyCopyIds.has(id)).length;
    const total = counted(siblingIds ?? [printingId]);
    return {
      count: counted([printingId]),
      total,
      totalCount: siblingIds !== undefined && siblingIds.length > 1 ? total : undefined,
      allTotal: total,
    };
  },
}));

vi.mock("@/features/groups/hooks/use-card-trades", () => ({
  useLiveTradesByPrinting: () => ({ data: { annotations: liveAnnotations } }),
}));

interface StripProbeProps {
  extras?: ReactNode;
  tradeAnnotation?: CardTradeLiveAnnotation | null;
}

// Probes the card image and strip props without mounting the thumbnail tree or
// the owned-collections popover.
vi.mock("@/features/cards/components/card-cell", () => ({
  CardCell: ({
    dimmed,
    belowLabel,
    imageOverlay,
    strip,
    wrap,
    contextMenu,
  }: {
    dimmed?: boolean;
    belowLabel?: ReactNode;
    imageOverlay?: ReactNode;
    strip?: ReactElement<StripProbeProps>;
    wrap?: ReactNode;
    contextMenu?: ReactElement<{ addTargetName?: string }>;
  }) => (
    <div data-testid="collection-cell" data-dimmed={dimmed}>
      {contextMenu ? (
        <div
          data-testid="cell-menu"
          data-menu-kind={typeof contextMenu.type === "function" ? contextMenu.type.name : ""}
          data-add-target={contextMenu.props.addTargetName ?? ""}
        />
      ) : null}
      {wrap}
      {imageOverlay}
      {belowLabel}
      {strip ? (
        <div
          data-testid="cell-strip"
          data-strip-kind={typeof strip.type === "function" ? strip.type.name : String(strip.type)}
          data-trade-phase={strip.props.tradeAnnotation?.phase ?? ""}
        >
          {strip.props.extras}
        </div>
      ) : null}
    </div>
  ),
}));

const draggableCardProps: { sourceAllGroupCopies: boolean; fromSelection: boolean }[] = [];
vi.mock("@/features/collections/components/draggable-card", () => ({
  DraggableCard: (props: { sourceAllGroupCopies: boolean; fromSelection: boolean }) => {
    draggableCardProps.push(props);
    return null;
  },
}));

const { CollectionGridCell } = await import("./collection-grid-cell");

let gridSelection = createGridSelectionStore();

function resetSelection() {
  gridSelection = createGridSelectionStore();
}

function cellWrapper() {
  const RowActions = rowActionsWrapper();
  const LayoutStores = layoutStoresWrapper({ gridSelection });
  return function CellWrapper({ children }: { children: ReactNode }) {
    return (
      <LayoutStores>
        <RowActions>{children}</RowActions>
      </LayoutStores>
    );
  };
}

const collectionId = "col-1";
// Only getFallbackArt is real; the cell calls it to decide whether to render
// the standalone suggest-image pill.
const display = { getFallbackArt: () => null } as unknown as CardThumbnailDisplay;

function renderCell(props: { dataView: "cards" | "printings"; siblings: Printing[] | undefined }) {
  return render(
    <CollectionGridCell
      printing={printingX}
      itemId="p-x"
      cardWidth={200}
      priority={false}
      dataView={props.dataView}
      mode="select"
      showLibrary={false}
      stacked
      siblings={props.siblings}
      collectionId={collectionId}
      sourceCollectionIsGroup={false}
      display={display}
      showImages
    />,
    { wrapper: cellWrapper() },
  );
}

describe("CollectionGridCell selection checkbox", () => {
  beforeEach(resetSelection);
  afterEach(resetSelection);

  it("checks a printing in printings view when only its own copies are selected", () => {
    gridSelection.getState().addToSelection(["cx1", "cx2"]);

    renderCell({ dataView: "printings", siblings: [printingX, printingY] });

    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("leaves the checkbox unchecked in printings view when nothing is selected", () => {
    renderCell({ dataView: "printings", siblings: [printingX, printingY] });

    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("still aggregates sibling copies in cards view", () => {
    gridSelection.getState().addToSelection(["cx1", "cx2"]);
    const { rerender } = renderCell({ dataView: "cards", siblings: [printingX, printingY] });
    expect(screen.getByRole("checkbox")).not.toBeChecked();

    gridSelection.getState().addToSelection(["cy1"]);
    rerender(
      <CollectionGridCell
        printing={printingX}
        itemId="p-x"
        cardWidth={200}
        priority={false}
        dataView="cards"
        mode="select"
        showLibrary={false}
        stacked
        siblings={[printingX, printingY]}
        collectionId={collectionId}
        sourceCollectionIsGroup={false}
        display={display}
        showImages
      />,
    );
    expect(screen.getByRole("checkbox")).toBeChecked();
  });
});

function renderStripCell(props: {
  stacked: boolean;
  mode: "browse" | "select";
  itemId?: string;
  sourceCollectionIsGroup?: boolean;
  dataView?: "cards" | "printings";
  siblings?: Printing[];
}) {
  return render(
    <CollectionGridCell
      printing={printingX}
      itemId={props.itemId ?? "p-x"}
      cardWidth={200}
      priority={false}
      dataView={props.dataView ?? "printings"}
      mode={props.mode}
      showLibrary={false}
      stacked={props.stacked}
      siblings={props.siblings}
      collectionId={collectionId}
      sourceCollectionIsGroup={props.sourceCollectionIsGroup ?? false}
      display={display}
      showImages
    />,
    { wrapper: cellWrapper() },
  );
}

describe("CollectionGridCell strip gating", () => {
  beforeEach(resetSelection);
  afterEach(resetSelection);

  it("renders the metadata strip, not the count strip, on a copies-view tile in browse mode", () => {
    renderStripCell({ stacked: false, mode: "browse", itemId: "cx1" });
    expect(screen.getByTestId("cell-strip").dataset.stripKind).toBe("CopyMetadataStrip");
  });

  it("renders the metadata strip on a copies-view tile in select mode", () => {
    renderStripCell({ stacked: false, mode: "select", itemId: "cx1" });
    expect(screen.getByTestId("cell-strip").dataset.stripKind).toBe("CopyMetadataStrip");
  });

  it("still renders the aggregate count strip on a stacked tile in browse mode", () => {
    renderStripCell({ stacked: true, mode: "browse" });
    expect(screen.getByTestId("cell-strip").dataset.stripKind).toBe("CardCountStrip");
  });
});

describe("CollectionGridCell copy dimming", () => {
  beforeEach(() => {
    resetSelection();
    proxyCopyIds.add("cx1");
  });
  afterEach(() => {
    proxyCopyIds.clear();
    resetSelection();
  });

  it.each([
    { itemId: "cx1", kind: "proxy", dimmed: "true" },
    { itemId: "cx2", kind: "real copy", dimmed: "false" },
  ])("gives a $kind its own dim state when both copies share a printing", ({ itemId, dimmed }) => {
    renderStripCell({ stacked: false, mode: "browse", itemId });

    expect(screen.getByTestId("collection-cell")).toHaveAttribute("data-dimmed", dimmed);
  });

  it("shows a half-full originals bar without dimming a mixed stack", () => {
    renderStripCell({ stacked: true, mode: "browse" });

    expect(screen.getByTestId("collection-cell")).toHaveAttribute("data-dimmed", "false");
    const label = screen.getByText("1 original · 1 proxy");
    expect(label.previousElementSibling?.firstChild).toHaveStyle({ width: "50%" });
    expect(screen.queryByRole("button", { name: /details/iu })).not.toBeInTheDocument();
  });

  it("uses every printing's copies when the tile represents a card", () => {
    renderStripCell({
      stacked: true,
      mode: "browse",
      dataView: "cards",
      siblings: [printingX, printingY],
    });

    const label = screen.getByText("2 originals · 1 proxy");
    const fill = label.previousElementSibling?.querySelector("span");
    expect(Number(fill?.style.width.replace(/%$/u, ""))).toBeCloseTo(200 / 3);
  });

  it("dims a stack of only proxies though the collection counts them", () => {
    proxyCopyIds.add("cx2");
    renderStripCell({ stacked: true, mode: "browse" });

    expect(screen.getByTestId("collection-cell")).toHaveAttribute("data-dimmed", "true");
    const label = screen.getByText("0 originals · 2 proxies");
    expect(label.previousElementSibling?.firstChild).toHaveStyle({ width: "0%" });
  });

  it("does not render a composition bar for a stack of originals", () => {
    proxyCopyIds.clear();
    renderStripCell({ stacked: true, mode: "browse" });

    expect(screen.getByTestId("collection-cell")).toHaveAttribute("data-dimmed", "false");
    expect(screen.queryByText(/· .*prox(?:y|ies)/u)).not.toBeInTheDocument();
  });
});

describe("CollectionGridCell proxy-only printing in All cards", () => {
  beforeEach(() => {
    resetSelection();
    countsIncludeProxies = false;
    proxyCopyIds.add("cx1");
    proxyCopyIds.add("cx2");
  });
  afterEach(() => {
    countsIncludeProxies = true;
    proxyCopyIds.clear();
    resetSelection();
  });

  it("keeps the copy menu and the select checkbox on a stack", () => {
    renderStripCell({ stacked: true, mode: "select" });

    expect(screen.getByTestId("cell-menu").dataset.menuKind).toBe("CollectionCardContextMenu");
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
  });

  it("keeps the select checkbox on a single proxy copy", () => {
    renderStripCell({ stacked: false, mode: "select", itemId: "cx1" });

    expect(screen.getByRole("checkbox")).toBeInTheDocument();
  });
});

function annotation(overrides: Partial<CardTradeLiveAnnotation> = {}): CardTradeLiveAnnotation {
  return {
    printingId: "p-x",
    role: "giver",
    phase: "reserved",
    tradeCount: 1,
    quantity: 1,
    ...overrides,
  };
}

// Picking rules themselves are tile-trade-status.test.ts's job.
describe("CollectionGridCell live-trade chip", () => {
  beforeEach(() => {
    resetSelection();
    reservedCopyIds.clear();
    loanedCopyIds.clear();
    liveAnnotations = [];
  });
  afterEach(resetSelection);

  it("chips a stacked tile whose printing has a live trade", () => {
    liveAnnotations = [annotation({ phase: "reserved", quantity: 1 })];

    renderStripCell({ stacked: true, mode: "browse" });

    expect(screen.getByLabelText("Reserved (outgoing) · 1 copy")).toBeInTheDocument();
  });

  it("chips a stacked tile in select mode too", () => {
    liveAnnotations = [annotation({ phase: "reserved", quantity: 1 })];

    renderStripCell({ stacked: true, mode: "select" });

    expect(screen.getByLabelText("Reserved (outgoing) · 1 copy")).toBeInTheDocument();
  });

  it("leaves the tile alone when the live trade is on a different printing", () => {
    liveAnnotations = [annotation({ printingId: "p-y" })];

    renderStripCell({ stacked: true, mode: "browse" });

    expect(screen.queryByLabelText(/Reserved/u)).not.toBeInTheDocument();
  });

  it("qualifies an asked count with the copies still free", () => {
    reservedCopyIds.add("cx1");
    liveAnnotations = [annotation({ phase: "asked", quantity: 3 })];

    renderStripCell({ stacked: true, mode: "browse" });

    expect(
      screen.getByLabelText("Requested (outgoing) · 3 copies wanted, 1 available"),
    ).toBeInTheDocument();
  });

  it("counts neither the pinned nor the loaned copy as available", () => {
    reservedCopyIds.add("cx1");
    loanedCopyIds.add("cx2");
    liveAnnotations = [annotation({ phase: "asked", quantity: 2 })];

    renderStripCell({ stacked: true, mode: "browse" });

    expect(
      screen.getByLabelText("Requested (outgoing) · 2 copies wanted, 0 available"),
    ).toBeInTheDocument();
  });

  it("shows no chip on a group bulk-box tile", () => {
    liveAnnotations = [annotation({ phase: "reserved" })];

    renderStripCell({ stacked: true, mode: "browse", sourceCollectionIsGroup: true });

    expect(screen.queryByLabelText(/Reserved/u)).not.toBeInTheDocument();
  });

  it("reports the card-wide figure in cards view, where siblings share a tile", () => {
    liveAnnotations = [
      annotation({ printingId: "p-x", quantity: 1 }),
      annotation({ printingId: "p-y", quantity: 2 }),
    ];

    renderStripCell({
      stacked: true,
      mode: "browse",
      dataView: "cards",
      siblings: [printingX, printingY],
    });

    expect(
      screen.getByLabelText("Reserved (outgoing) · 1 of this printing (3 across all printings)"),
    ).toBeInTheDocument();
  });

  it("hands the copies-view strip its printing's annotation instead of a chip", () => {
    liveAnnotations = [annotation({ phase: "reserved" })];

    renderStripCell({ stacked: false, mode: "browse", itemId: "cx1" });

    expect(screen.getByTestId("cell-strip").dataset.tradePhase).toBe("reserved");
  });
});

describe("CollectionGridCell drag payload", () => {
  beforeEach(() => {
    resetSelection();
    draggableCardProps.length = 0;
  });
  afterEach(resetSelection);

  it("flags a selection drag from a group collection as group-owned", () => {
    gridSelection.setState({ selected: new Set(["cx1", "cx2"]) });
    renderStripCell({ stacked: true, mode: "select", sourceCollectionIsGroup: true });
    expect(draggableCardProps.at(-1)).toMatchObject({
      fromSelection: true,
      sourceAllGroupCopies: true,
    });
  });

  it("leaves a personal-collection selection drag unflagged", () => {
    gridSelection.setState({ selected: new Set(["cx1", "cx2"]) });
    renderStripCell({ stacked: true, mode: "select", sourceCollectionIsGroup: false });
    expect(draggableCardProps.at(-1)).toMatchObject({
      fromSelection: true,
      sourceAllGroupCopies: false,
    });
  });
});

describe("CollectionGridCell context menu", () => {
  beforeEach(resetSelection);
  afterEach(resetSelection);

  const unownedPrinting = stubPrinting({
    printingId: "p-unowned",
    cardId: "card-falling-star",
    card: { name: "Falling Star" },
  });

  function renderMenuCell(props: { printing: Printing; mode: "browse" | "select" }) {
    return render(
      <CollectionGridCell
        printing={props.printing}
        itemId={props.printing.printingId}
        cardWidth={200}
        priority={false}
        dataView="printings"
        mode={props.mode}
        showLibrary
        stacked
        siblings={undefined}
        collectionId={collectionId}
        sourceCollectionIsGroup={false}
        display={display}
        showImages
        addTargetName="Binder"
      />,
      { wrapper: cellWrapper() },
    );
  }

  it("gives an unowned tile the catalog menu with the collection as add target", () => {
    renderMenuCell({ printing: unownedPrinting, mode: "browse" });
    const menu = screen.getByTestId("cell-menu");
    expect(menu.dataset.menuKind).toBe("CatalogCardContextMenu");
    expect(menu.dataset.addTarget).toBe("Binder");
  });

  it("keeps the catalog menu on an unowned tile in select mode", () => {
    renderMenuCell({ printing: unownedPrinting, mode: "select" });
    expect(screen.getByTestId("cell-menu").dataset.menuKind).toBe("CatalogCardContextMenu");
  });

  it("gives an owned tile the copy actions menu", () => {
    renderMenuCell({ printing: printingX, mode: "browse" });
    expect(screen.getByTestId("cell-menu").dataset.menuKind).toBe("CollectionCardContextMenu");
  });
});
