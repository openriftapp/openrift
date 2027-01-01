// @vitest-environment jsdom
import type { StoreCardListsResponse } from "@openrift/shared/types/api/store-cards";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { storeCardListsQueryOptions } from "@/features/stores/lib/store-card-lists-queries";

vi.mock("@tanstack/react-router", async () => {
  const fixtures = await import("@/test/meta-event-fixtures");
  return { Link: fixtures.StubLink };
});

const session = vi.hoisted(() => ({ userId: "user-1" as string | null }));
vi.mock("@/hooks/use-session", () => ({ useUserId: () => session.userId }));

const { StoreCardTiles } = await import("./store-card-tiles");

const card = {
  printingId: "p-1",
  condition: null,
  priceCents: 250,
  quantity: 3,
  isMatch: true,
  request: null,
};

function renderTiles(lists: Partial<StoreCardListsResponse>) {
  const client = new QueryClient();
  client.setQueryData(storeCardListsQueryOptions("hexgate", session.userId).queryKey, {
    storeName: "Hexgate",
    currency: "EUR",
    requestGroup: null,
    accountUserId: null,
    selling: null,
    buying: null,
    ...lists,
  });
  return render(
    <QueryClientProvider client={client}>
      <StoreCardTiles slug="hexgate" />
    </QueryClientProvider>,
  );
}

describe("StoreCardTiles", () => {
  it("shows only the lists the viewer may see, with their own matches", () => {
    session.userId = "user-1";
    renderTiles({ selling: [card] });
    expect(screen.getByRole("link", { name: /Cards for sale/u })).toHaveTextContent("3");
    expect(screen.getByText("1 is on your wishlist")).toBeInTheDocument();
    expect(screen.queryByText("Cards we buy")).toBeNull();
  });

  it("says nothing about matches to signed-out visitors, and nothing at all without cards", () => {
    session.userId = null;
    const { container, unmount } = renderTiles({ selling: [{ ...card, isMatch: false }] });
    expect(container).toHaveTextContent("Cards for sale");
    expect(screen.queryByText(/wishlist/u)).toBeNull();
    unmount();
    expect(renderTiles({ selling: [], buying: null }).container).toBeEmptyDOMElement();
  });
});
