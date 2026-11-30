import type { DeckListItemResponse } from "@openrift/shared/types/api/deck";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// The router's Link needs a live router, so it stands in as the anchor it
// renders. Everything this file asserts is about the markup around it.
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to: _to,
    params,
    ...rest
  }: {
    children: ReactNode;
    to?: string;
    params?: { deckId?: string };
  }) => (
    <a href={`/decks/${params?.deckId ?? "deck-1"}`} {...rest}>
      {children}
    </a>
  ),
}));

// The two menus stand in as the control they are: a button that opens a popup.
// What matters here is where that button sits in the tree, not what it opens.
vi.mock("./deck-actions-menu", () => ({
  DeckActionsMenu: () => <button type="button">Deck actions</button>,
}));
vi.mock("./local-deck-actions-menu", () => ({
  LocalDeckActionsMenu: () => <button type="button">Deck actions</button>,
}));

vi.mock("@/features/cards/hooks/use-preferred-printing", () => ({
  usePreferredPrinting: () => ({
    getPreferredPrinting: () => undefined,
    getPreferredFrontImage: () => undefined,
  }),
}));
vi.mock("@/hooks/use-domain-colors", () => ({ useDomainColors: () => ({}) }));
vi.mock("@/features/decks/hooks/use-boxed-decks", () => ({ useBoxedDecks: () => [] }));
vi.mock("@/hooks/use-enums", () => ({
  useCustomTagList: () => ({ all: [] }),
  useDeckFormatList: () => ({ formats: [], labels: {} }),
  useEnumOrders: () => ({ labels: { domains: {} } }),
}));

const { deckSelectionWrapper } = await import("@/test/deck-selection");
const { DeckListRow } = await import("./deck-list-row");
const { DeckTile } = await import("./deck-tile");

const ITEM: DeckListItemResponse = {
  deck: {
    id: "deck-1",
    name: "Jinx Fury Aggro",
    descriptionSnippet: "Burn them down before turn six.",
    description: "Burn them down before turn six.",
    links: [],
    oddsConfig: null,
    isPublic: false,
    shareToken: null,
    format: "standard",
    formatConfig: null,
    isPinned: true,
    archivedAt: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-02T00:00:00.000Z",
    coverCardId: null,
    coverFaceId: null,
    coverPosition: null,
    collectionId: null,
    familyId: "fam-1",
    predecessorDeckId: null,
    isPrimary: true,
    isDraft: true,
  },
  legendCardId: null,
  championCardId: null,
  totalCards: 40,
  typeCounts: [],
  domainDistribution: [],
  isValid: true,
  requiredProgress: 40,
  requiredTotal: 40,
  totalValueCents: null,
  unpricedCardCount: null,
  missingCount: null,
  lockedCount: null,
  folderIds: ["f1", "f2", "f3"],
  familyName: null,
};

const FOLDER_LABELS = { f1: "Brews", f2: "Retired", f3: "Testing" };

const FAMILY = {
  id: "fam-1",
  name: null,
  updatedAt: "2026-08-02T00:00:00.000Z",
  role: "front",
  memberCount: 3,
  members: [
    { id: "deck-1", name: "Jinx Fury Aggro", isPrimary: true },
    { id: "deck-2", name: "Jinx Fury Budget", isPrimary: false },
    { id: "deck-3", name: "Jinx Fury Tourney", isPrimary: false },
  ],
  valueRange: null,
  stored: [],
  expanded: false,
} as const;

/** The HTML content model forbids any interactive descendant inside an `<a>`. */
function interactiveInsideAnchor(container: HTMLElement): string[] {
  return [...container.querySelectorAll("a")].flatMap((anchor) =>
    [...anchor.querySelectorAll("a, button, input, select, textarea, [tabindex]")].map(
      (node) => `a > ${node.tagName.toLowerCase()}`,
    ),
  );
}

describe.each([
  ["DeckListRow", DeckListRow],
  ["DeckTile", DeckTile],
])("%s", (_name, Row) => {
  function renderRow() {
    return render(
      <Row item={ITEM} folderLabels={FOLDER_LABELS} family={FAMILY} onToggleFamily={vi.fn()} />,
      { wrapper: deckSelectionWrapper() },
    );
  }

  it("puts no interactive element inside an anchor", () => {
    const { container } = renderRow();

    expect(interactiveInsideAnchor(container)).toEqual([]);
  });

  it("does not make the row root itself the anchor", () => {
    const { container } = renderRow();

    expect(container.firstElementChild?.tagName).not.toBe("A");
  });

  it("keeps the menu reachable", () => {
    renderRow();

    expect(screen.getByRole("button", { name: "Deck actions" })).toBeInTheDocument();
  });
});

describe("DeckTile", () => {
  function renderRow() {
    return render(
      <DeckTile
        item={ITEM}
        folderLabels={FOLDER_LABELS}
        family={FAMILY}
        onToggleFamily={vi.fn()}
      />,
      { wrapper: deckSelectionWrapper() },
    );
  }

  it("links the deck through its name", () => {
    renderRow();

    expect(screen.getByRole("link", { name: "Jinx Fury Aggro" })).toHaveAttribute(
      "href",
      "/decks/deck-1",
    );
  });

  it("titles a named group with its group name and names the primary below", () => {
    render(
      <DeckTile
        item={ITEM}
        folderLabels={FOLDER_LABELS}
        family={{ ...FAMILY, name: "Jinx" }}
        onToggleFamily={vi.fn()}
      />,
      { wrapper: deckSelectionWrapper() },
    );

    expect(screen.getByRole("link", { name: "Jinx" })).toHaveAttribute("href", "/decks/deck-1");
    expect(screen.getByText("Jinx Fury Aggro")).toBeInTheDocument();
    expect(screen.getByText("Primary")).toBeInTheDocument();
  });

  it("stretches that link across the row", () => {
    renderRow();

    expect(screen.getByRole("link", { name: "Jinx Fury Aggro" }).className).toContain(
      "after:inset-0",
    );
  });
});

describe("DeckListRow", () => {
  function renderRow(props: Partial<Parameters<typeof DeckListRow>[0]> = {}) {
    return render(
      <DeckListRow
        item={ITEM}
        folderLabels={FOLDER_LABELS}
        family={FAMILY}
        onToggleFamily={vi.fn()}
        {...props}
      />,
      { wrapper: deckSelectionWrapper() },
    );
  }

  it("links a standalone deck through its stretched name", () => {
    renderRow({ family: undefined });

    const link = screen.getByRole("link", { name: "Jinx Fury Aggro" });
    expect(link).toHaveAttribute("href", "/decks/deck-1");
    expect(link.className).toContain("after:inset-0");
  });

  it("makes a group's whole row a toggle named after the group", async () => {
    const onToggleFamily = vi.fn();
    renderRow({ family: { ...FAMILY, name: "Jinx" }, onToggleFamily });

    const toggle = screen.getByRole("button", { name: "Jinx" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.className).toContain("after:inset-0");
    expect(toggle.querySelectorAll("a, button")).toHaveLength(0);
    await userEvent.click(toggle);
    expect(onToggleFamily).toHaveBeenCalledWith("fam-1");
  });

  it("links every variant from a chip, naming the others by what sets them apart", () => {
    renderRow({ family: { ...FAMILY, name: "Jinx" } });

    expect(screen.getByRole("link", { name: /Jinx Fury Aggro/u })).toHaveAttribute(
      "href",
      "/decks/deck-1",
    );
    expect(screen.getByRole("link", { name: "Budget" })).toHaveAttribute("href", "/decks/deck-2");
    expect(screen.getByRole("link", { name: "Tourney" })).toHaveAttribute("href", "/decks/deck-3");
  });

  it("drops the chips once the group is open", () => {
    renderRow({ family: { ...FAMILY, expanded: true } });

    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("button", { expanded: true })).toBeInTheDocument();
  });
});

describe("DeckVariantsPanel", () => {
  it("lists every variant and marks only the primary", async () => {
    const { DeckVariantsPanel } = await import("./deck-variants-panel");
    const alt = {
      ...ITEM,
      deck: { ...ITEM.deck, id: "deck-2", name: "Jinx Budget", isPrimary: false },
    };
    render(<DeckVariantsPanel items={[ITEM, alt]} />, { wrapper: deckSelectionWrapper() });

    const panel = screen.getByRole("region", { name: "Variants" });
    expect(panel.querySelectorAll("a")).toHaveLength(2);
    expect(screen.getAllByText("Primary")).toHaveLength(1);
  });
});
