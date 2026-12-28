import { DndContext } from "@dnd-kit/core";
// @vitest-environment jsdom
import { labelMapOf } from "@openrift/shared/enum-label";
import { EMPTY_PRICE_LOOKUP } from "@openrift/shared/price-lookup";
import type { Domain } from "@openrift/shared/types/enums";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { computeDeckOwnership } from "@/features/decks/hooks/use-deck-ownership";
import { rowOwnership } from "@/features/decks/lib/deck-ownership-types";
import { stubCardOwnership, stubDeckBuilderCard, stubPrinting } from "@/test/factories";

import {
  DeckCardListRow,
  DraggableDeckListRow,
  listRowCopies,
  reservedListCells,
} from "./deck-overview-list";

vi.mock("@/features/cards/components/owned-card-breakdown", () => ({
  OwnedCardBreakdown: ({ cardId }: { cardId: string }) => <span>breakdown of {cardId}</span>,
}));

const DOMAIN_COLORS = { fury: "#ff0000" };

function renderRow({
  locked = 0,
  lockedExcluded = 0,
  borrowed = 0,
  proxies = 0,
  price,
  reserved,
  borrowedLenders,
  copyIndex,
}: {
  locked?: number;
  lockedExcluded?: number;
  borrowed?: number;
  proxies?: number;
  price?: number;
  reserved: { proxies?: boolean; lock: boolean; borrowed: boolean; price: boolean };
  borrowedLenders?: Record<string, { name: string; count: number }[]>;
  copyIndex?: number;
}) {
  const card = stubDeckBuilderCard({
    cardId: "c-1",
    cardName: "Jinx",
    quantity: 2,
    power: 2,
    domains: ["fury" as Domain],
  });
  const { container } = render(
    <DeckCardListRow
      card={card}
      copyIndex={copyIndex}
      entry={stubCardOwnership({
        cardId: "c-1",
        needed: 2,
        owned: 1,
        shortfall: 1,
        locked,
        lockedExcluded,
        borrowed,
        proxies,
      })}
      rarityLabels={labelMapOf({})}
      domainLabels={labelMapOf({ fury: "Fury" })}
      domainColors={DOMAIN_COLORS}
      showOwnership
      reserved={{ proxies: false, ...reserved }}
      borrowedLenders={borrowedLenders}
      fmtPrice={(cents) => `$${cents / 100}`}
      resolveRowPrinting={() => ({ printing: undefined, price, hoverPrintingId: null })}
    />,
  );
  const row = container.firstElementChild;
  if (!row) {
    throw new Error("row did not render");
  }
  return row;
}

const BOTH = { lock: true, borrowed: false, price: true };
const NEITHER = { lock: false, borrowed: false, price: false };
const WITH_PROXIES = { ...NEITHER, proxies: true };
const WITH_BORROWED = { lock: true, borrowed: true, price: true };

function ownershipTrigger(row: Element) {
  const trigger = row.querySelector('[aria-label$="Where your copies of Jinx are"]');
  if (!trigger) {
    throw new Error("ownership cell did not render");
  }
  return trigger;
}

describe("DeckCardListRow", () => {
  it("gives locked and unlocked rows the same lock slot once the list reserves it", () => {
    expect(ownershipTrigger(renderRow({ locked: 0, reserved: BOTH })).children.length).toBe(
      ownershipTrigger(renderRow({ locked: 2, reserved: BOTH })).children.length,
    );
  });

  it("gives rows with and without proxies the same slot once the list reserves it", () => {
    expect(ownershipTrigger(renderRow({ reserved: WITH_PROXIES })).children.length).toBe(
      ownershipTrigger(renderRow({ proxies: 1, reserved: WITH_PROXIES })).children.length,
    );
  });

  it("gives priced and unpriced rows the same cells once the list reserves the price", () => {
    expect(renderRow({ price: undefined, reserved: BOTH }).children.length).toBe(
      renderRow({ price: 420, reserved: BOTH }).children.length,
    );
  });

  it("spends no width on the lock or price when the list needs neither", () => {
    expect(renderRow({ price: 420, reserved: NEITHER }).children.length).toBe(
      renderRow({ price: 420, reserved: BOTH }).children.length - 1,
    );
    expect(ownershipTrigger(renderRow({ reserved: NEITHER })).children.length).toBe(
      ownershipTrigger(renderRow({ reserved: BOTH })).children.length - 1,
    );
  });

  it("spends no width on the borrow slot when nothing in the deck is borrowed", () => {
    expect(ownershipTrigger(renderRow({ reserved: BOTH })).children.length).toBe(
      ownershipTrigger(renderRow({ reserved: WITH_BORROWED })).children.length - 1,
    );
  });

  it("counts locked copies against the deck, not every copy owned", async () => {
    const row = renderRow({ locked: 1, lockedExcluded: 3, reserved: BOTH });
    expect(row.textContent).toContain("1/2");
    await userEvent.click(ownershipTrigger(row));
    const reason = await screen.findByText("In a collection excluded from deck building");
    expect(reason.parentElement?.textContent).toContain("×1");
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toContain("Owned×1");
    expect(screen.getByText("breakdown of c-1")).toBeTruthy();
  });

  it("names each lender with only the copies this deck uses", async () => {
    const row = renderRow({
      borrowed: 1,
      reserved: WITH_BORROWED,
      borrowedLenders: {
        "c-1": [
          { name: "Alice", count: 2 },
          { name: "Bob", count: 1 },
        ],
      },
    });
    await userEvent.click(ownershipTrigger(row));
    const alice = await screen.findByText("Borrowed from Alice");
    expect(alice.parentElement?.textContent).toContain("×1");
    expect(screen.queryByText("Borrowed from Bob")).toBeNull();
  });

  it("shows the power pips on phones", () => {
    const pips = renderRow({ reserved: NEITHER }).querySelector('[aria-label="Power 2 (Fury)"]');
    expect(pips?.querySelectorAll("img").length).toBe(2);
    expect(pips?.className).not.toContain("hidden");
  });
});

describe("reservedListCells", () => {
  const card = stubDeckBuilderCard({ cardId: "c-1", quantity: 2 });
  const entry = stubCardOwnership({ cardId: "c-1", locked: 1, borrowed: 1 });
  const getEntry = () => entry;
  const getPrice = () => 420;

  it("reserves the lock, borrow and price cells when all are shown", () => {
    expect(
      reservedListCells([card], getEntry, { showOwnership: true, showPrices: true, getPrice }),
    ).toEqual({ proxies: false, lock: true, borrowed: true, price: true });
  });

  it("drops the lock and borrow cells with ownership hidden", () => {
    expect(
      reservedListCells([card], getEntry, { showOwnership: false, showPrices: true, getPrice }),
    ).toEqual({ proxies: false, lock: false, borrowed: false, price: true });
  });

  it("drops the price cell with prices hidden", () => {
    expect(
      reservedListCells([card], getEntry, { showOwnership: true, showPrices: false, getPrice }),
    ).toEqual({ proxies: false, lock: true, borrowed: true, price: false });
  });
});

describe("per-copy rows", () => {
  it("marks the owned copy owned and the rest missing", () => {
    const owned = renderRow({ reserved: NEITHER, copyIndex: 0 });
    const missing = renderRow({ reserved: NEITHER, copyIndex: 1 });
    expect(owned.querySelector('[aria-label^="Owned."]')).not.toBeNull();
    expect(missing.querySelector('[aria-label^="Missing."]')).not.toBeNull();
  });

  it("shows a proxy count on a stack and marks the corresponding copy", () => {
    const stack = renderRow({ reserved: WITH_PROXIES, proxies: 1 });
    const owned = renderRow({ reserved: NEITHER, copyIndex: 0, proxies: 1 });
    const proxy = renderRow({ reserved: NEITHER, copyIndex: 1, proxies: 1 });

    expect(ownershipTrigger(stack)).toHaveTextContent("11/2");
    expect(ownershipTrigger(stack)).toHaveAttribute(
      "aria-label",
      "1 proxy. Where your copies of Jinx are",
    );
    expect(ownershipTrigger(owned)).toHaveAttribute(
      "aria-label",
      "Owned. Where your copies of Jinx are",
    );
    expect(ownershipTrigger(proxy)).toHaveAttribute(
      "aria-label",
      "Proxy. Where your copies of Jinx are",
    );
  });

  it("counts one copy per row instead of the card's total", () => {
    expect(renderRow({ reserved: NEITHER, copyIndex: 0 }).textContent).toContain("1×");
    expect(renderRow({ reserved: NEITHER }).textContent).toContain("2×");
  });

  it("keeps the same cells as a stacked row", () => {
    expect(renderRow({ locked: 1, reserved: WITH_BORROWED, copyIndex: 1 }).children.length).toBe(
      renderRow({ locked: 1, reserved: WITH_BORROWED }).children.length,
    );
  });
});

describe("listRowCopies", () => {
  const single = stubDeckBuilderCard({ cardId: "c-1", quantity: 1 });
  const triple = stubDeckBuilderCard({ cardId: "c-2", quantity: 3 });

  it("keeps one row per card while copies stay stacked", () => {
    expect(listRowCopies([single, triple], false)).toEqual([{ card: single }, { card: triple }]);
  });

  it("splits every card into one indexed row per copy, single copies included", () => {
    expect(listRowCopies([single, triple], true)).toEqual([
      { card: single, copyIndex: 0 },
      { card: triple, copyIndex: 0 },
      { card: triple, copyIndex: 1 },
      { card: triple, copyIndex: 2 },
    ]);
  });
});

describe("a card split across printings", () => {
  it("shows each printing row its own owned share", () => {
    const rows = [
      stubDeckBuilderCard({ cardId: "c-1", quantity: 1, zone: "main", preferredPrintingId: null }),
      stubDeckBuilderCard({ cardId: "c-1", quantity: 1, zone: "main", preferredPrintingId: "fr" }),
    ];
    const ownership = computeDeckOwnership(
      rows,
      [
        stubPrinting({ printingId: "en", cardId: "c-1" }),
        stubPrinting({ printingId: "fr", cardId: "c-1", language: "FR" }),
      ],
      { en: 1 },
      "tcgplayer",
      EMPTY_PRICE_LOOKUP,
      ["EN", "FR"],
    );
    const shown = rows.map((card) => {
      const { container } = render(
        <DeckCardListRow
          card={card}
          entry={rowOwnership(ownership, card)}
          rarityLabels={labelMapOf({})}
          domainLabels={labelMapOf({})}
          domainColors={DOMAIN_COLORS}
          showOwnership
          reserved={{ proxies: false, ...NEITHER }}
          fmtPrice={(cents) => `$${cents / 100}`}
          resolveRowPrinting={() => ({
            printing: undefined,
            price: undefined,
            hoverPrintingId: null,
          })}
        />,
      );
      return container.textContent ?? "";
    });
    expect(shown[0]).toContain("1/1");
    expect(shown[1]).toContain("0/1");
  });
});

describe("DraggableDeckListRow", () => {
  function renderDraggable(onCardClick?: () => void) {
    render(
      <DndContext>
        <DraggableDeckListRow
          card={stubDeckBuilderCard({ cardId: "c-1", cardName: "Jinx", quantity: 2 })}
          entry={undefined}
          rarityLabels={labelMapOf({})}
          domainLabels={labelMapOf({})}
          domainColors={DOMAIN_COLORS}
          showOwnership={false}
          reserved={{ proxies: false, ...NEITHER }}
          fmtPrice={(cents) => `$${cents / 100}`}
          resolveRowPrinting={() => ({
            printing: undefined,
            price: undefined,
            hoverPrintingId: null,
          })}
          onCardClick={onCardClick}
        />
      </DndContext>,
    );
  }

  it("announces a clickable row as a plain button without keyboard drag instructions", () => {
    renderDraggable(() => {});

    const row = screen.getByRole("button", { name: "View details for Jinx" });
    expect(row).not.toHaveAttribute("aria-roledescription");
    expect(row).not.toHaveAccessibleDescription();
  });

  it("takes no tab stop when the row only drags", () => {
    renderDraggable();

    expect(screen.queryByRole("button")).toBeNull();
  });
});
