// @vitest-environment jsdom
import type { StoreOnLists } from "@openrift/shared/types/api/store-cards";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { stubPrinting } from "@/test/factories";

vi.mock("@tanstack/react-router", async () => {
  const fixtures = await import("@/test/meta-event-fixtures");
  return { Link: fixtures.StubLink };
});
vi.mock("@/hooks/use-enums", () => ({
  useConditionList: () => [{ slug: "near-mint", label: "Near Mint" }],
  useEnumOrders: () => ({ labels: {}, orders: {} }),
}));

const printing = stubPrinting();
vi.mock("@/features/cards/hooks/use-cards", () => ({
  useFullCatalog: () => ({
    printingsById: { [printing.printingId]: printing },
    printingsByCardId: new Map([[printing.cardId, [printing]]]),
  }),
}));

const mutateAsync = vi.fn(() => Promise.resolve({}));
vi.mock("@/features/stores/hooks/use-store-requests", () => ({
  useSendStoreRequest: () => ({ mutateAsync, reset: vi.fn(), isPending: false, error: null }),
}));

const { StoreOnListChip } = await import("./store-on-list-chip");

function store(overrides: Partial<StoreOnLists>): StoreOnLists {
  return {
    slug: "hexgate",
    name: "Hexgate",
    currency: "EUR",
    groupName: "Regulars",
    accountUserId: "store-account",
    selling: [],
    buying: [],
    ...overrides,
  };
}

const sale = {
  printingId: printing.printingId,
  condition: "near-mint",
  priceCents: 250,
  quantity: 2,
  request: null,
  isMatch: true,
};
const want = {
  cardId: printing.cardId,
  printingId: null,
  quantity: 1,
  priceCents: null,
  request: null,
  isMatch: true,
  offerable: [{ printingId: printing.printingId, quantity: 3 }],
};

describe("StoreOnListChip", () => {
  it("lists what the store has of a wished card and sends a request for a line", async () => {
    const hexgate = store({ selling: [sale] });
    render(
      <StoreOnListChip
        found={{ mode: "request", hits: [{ store: hexgate, line: sale }] }}
        detail="full"
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "In stock at Hexgate" }));
    expect(screen.getByText(/Near Mint · €2\.50 · 2 available/u)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "In stock at Hexgate" })).toHaveAttribute(
      "href",
      "/stores/hexgate/cards",
    );

    await userEvent.click(screen.getByRole("button", { name: "Request" }));
    await userEvent.click(screen.getByRole("button", { name: "Send request" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      list: "selling",
      printingId: printing.printingId,
      condition: "near-mint",
      priceCents: 250,
      quantity: 1,
    });
  });

  it("counts the stores when several have the card, and keeps the name short in a strip", async () => {
    const hexgate = store({ selling: [sale] });
    const zaun = store({ slug: "zaun-cards", name: "Zaun Cards", selling: [sale] });
    const found = {
      mode: "request" as const,
      hits: [
        { store: hexgate, line: sale },
        { store: zaun, line: sale },
      ],
    };
    const { unmount } = render(<StoreOnListChip found={found} detail="full" />);
    await userEvent.click(screen.getByRole("button", { name: "In stock at 2 stores" }));
    expect(screen.getByRole("link", { name: "In stock at Zaun Cards" })).toBeInTheDocument();
    unmount();

    render(<StoreOnListChip found={found} detail="short" />);
    expect(screen.getByRole("button", { name: "In stock at 2 stores" })).toHaveTextContent(
      /^In stock$/u,
    );
  });

  it("offers the copy the entry stands for, or asks to share a tradelist first", async () => {
    const hexgate = store({ buying: [want] });
    const found = {
      mode: "offer" as const,
      printingId: printing.printingId,
      hits: [{ store: hexgate, line: want }],
    };
    const { unmount } = render(<StoreOnListChip found={found} detail="full" />);
    await userEvent.click(screen.getByRole("button", { name: "Hexgate buys this" }));
    expect(screen.getByText(/Any version · Ask in store · 1 wanted/u)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Offer" })).toBeInTheDocument();
    unmount();

    render(<StoreOnListChip found={{ ...found, printingId: "another-version" }} detail="full" />);
    await userEvent.click(screen.getByRole("button", { name: "Hexgate buys this" }));
    expect(
      screen.getByText("Share a tradelist with Regulars to offer this card."),
    ).toBeInTheDocument();
  });

  it("keeps clicks in the popover away from the card or row around it", async () => {
    const hexgate = store({ selling: [sale] });
    const onRowClick = vi.fn();
    render(
      // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stands in for the clickable row
      <div onClick={onRowClick}>
        <StoreOnListChip
          found={{ mode: "request", hits: [{ store: hexgate, line: sale }] }}
          detail="full"
        />
      </div>,
    );

    await userEvent.click(screen.getByRole("button", { name: "In stock at Hexgate" }));
    await userEvent.click(screen.getByText(/Near Mint/u));
    await userEvent.click(screen.getByRole("button", { name: "Request" }));
    expect(onRowClick).not.toHaveBeenCalled();
  });
});
