// @vitest-environment jsdom
import type { StoreRequest } from "@openrift/shared/contracts/store-requests";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { stubPrinting } from "@/test/factories";

vi.mock("@tanstack/react-router", async () => {
  const fixtures = await import("@/test/meta-event-fixtures");
  return { Link: fixtures.StubLink };
});
vi.mock("@/components/layout/page-top-bar", () => ({
  PageTopBarSticky: ({ children }: { children: ReactNode }) => children,
  PageTopBar: ({ children }: { children: ReactNode }) => children,
  PageTopBarActions: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/layout/top-bar-breadcrumb", () => ({ TopBarBreadcrumbTrail: () => null }));
vi.mock("@/hooks/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("@/hooks/use-enums", () => ({
  useConditionList: () => [{ slug: "near-mint", label: "Near Mint" }],
  useEnumOrders: () => ({ labels: {}, orders: {} }),
}));

const printing = stubPrinting();
vi.mock("@/features/cards/hooks/use-cards", () => ({
  useFullCatalog: () => ({
    printingsById: { [printing.printingId]: printing },
    printingsByCardId: new Map(),
  }),
  useCatalogTailStatus: () => ({ status: "complete", retry: vi.fn() }),
}));
vi.mock("@/features/stores/hooks/use-store-cards", () => ({
  useStoreCards: () => ({ data: { storeName: "Hexgate", currency: "EUR" } }),
}));

const mutate = vi.fn();
let items: StoreRequest[];
vi.mock("@/features/stores/hooks/use-store-requests", () => ({
  useStoreRequests: () => ({ data: { items }, isError: false }),
  useAnswerStoreRequest: () => ({ mutate, isPending: false, variables: undefined }),
}));

const { StoreRequestsPage } = await import("./store-requests-page");

function request(overrides: Partial<StoreRequest>): StoreRequest {
  return {
    id: "t-1",
    role: "giver",
    status: "pending",
    printingId: printing.printingId,
    cardId: printing.cardId,
    quantity: 2,
    counterparty: { userId: "u-1", name: "Vi" },
    viewerSyncAppliedAt: null,
    counterpartySyncAppliedAt: null,
    staffName: null,
    condition: "near-mint",
    priceCents: 250,
    ...overrides,
  } as StoreRequest;
}

beforeEach(() => {
  mutate.mockReset();
});

describe("StoreRequestsPage", () => {
  it("shows the condition and price the player asked for, and lets staff answer", async () => {
    items = [request({})];
    render(<StoreRequestsPage slug="hexgate" />);

    expect(screen.getByText(/Near Mint · €2\.50/u)).toBeInTheDocument();
    expect(screen.getByText("Vi wants to buy")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(mutate).toHaveBeenCalledWith({ id: "t-1", action: "decline" });
    expect(screen.queryByRole("button", { name: "Handed over" })).toBeNull();
  });

  it("offers the handover and a cancel for an agreed sale, until the store has handed over", () => {
    items = [
      request({ status: "reserved" }),
      request({ id: "t-2", status: "reserved", viewerSyncAppliedAt: "2027-01-01T10:00:00Z" }),
    ];
    render(<StoreRequestsPage slug="hexgate" />);

    expect(screen.getAllByRole("button", { name: "Handed over" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Cancel trade" })).toHaveLength(1);
    expect(screen.getByText("Waiting on Vi")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });

  it("asks staff to confirm receipt of a card the store bought, and shows who answered", () => {
    items = [request({ role: "receiver", status: "reserved", staffName: "Ekko" })];
    render(<StoreRequestsPage slug="hexgate" />);

    expect(screen.getByRole("button", { name: "Received" })).toBeInTheDocument();
    expect(screen.getByText("Vi offers to sell")).toBeInTheDocument();
    expect(screen.getByText("Last handled by Ekko")).toBeInTheDocument();
  });

  it("shows a closed request without buttons", () => {
    items = [request({ status: "declined" })];
    render(<StoreRequestsPage slug="hexgate" />);

    expect(screen.getByText("Declined")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /Accept|Decline|Cancel/u })).toHaveLength(0);
  });
});
