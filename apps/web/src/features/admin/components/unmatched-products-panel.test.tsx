import { labelMap } from "@openrift/shared/enum-label";
import { MARKETPLACE_LINKS } from "@openrift/shared/marketplace";
import type { StagedProductResponse } from "@openrift/shared/types/api/admin";
import type * as Router from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  unmatched: {} as Record<string, StagedProductResponse[]>,
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof Router>()),
  useNavigate: () => () => Promise.resolve(),
}));

const mutation = { isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() };
const byMarketplace = {
  tcgplayer: mutation,
  cardmarket: mutation,
  cardtrader: mutation,
  cardnexus: mutation,
};

vi.mock("@/features/admin/hooks/use-unified-mappings", () => ({
  useUnifiedMappings: () => ({ data: { unmatchedProducts: state.unmatched, allCards: [] } }),
  useAssignToCardByMarketplace: () => byMarketplace,
  useIgnoreVariantsByMarketplace: () => byMarketplace,
  useIgnoreProductsByMarketplace: () => byMarketplace,
}));

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({ labels: { finishes: labelMap([]) } }),
}));

vi.mock("@/features/cards/hooks/use-card-search", () => ({
  useAssignableCardSearch: () => [],
}));

vi.mock("@/features/cards/components/card-search-dropdown", () => ({
  CardSearchDropdown: () => <input aria-label="Card search" />,
}));

vi.mock("@/features/admin/components/marketplace-product-cells", () => ({
  ListingPrice: () => null,
}));

const { UnmatchedProductsPanel, buildAssignSuccessNavigation } =
  await import("./unmatched-products-panel");

function product(externalId: number, productName: string): StagedProductResponse {
  return {
    externalId,
    productName,
    finish: "normal",
    language: null,
    marketCents: null,
    lowCents: null,
    zeroLowCents: null,
    currency: "USD",
    recordedAt: "2026-04-01T12:00:00.000Z",
    midCents: null,
    highCents: null,
    trendCents: null,
    avg1Cents: null,
    avg7Cents: null,
    avg30Cents: null,
  };
}

function setUnmatched(rows: Partial<Record<string, StagedProductResponse[]>>) {
  state.unmatched = { tcgplayer: [], cardmarket: [], cardtrader: [], cardnexus: [], ...rows };
}

describe("UnmatchedProductsPanel", () => {
  it("groups products under their marketplace", () => {
    setUnmatched({
      tcgplayer: [product(1, "Jinx Booster")],
      cardmarket: [product(2, "Vi Booster")],
    });
    render(<UnmatchedProductsPanel />);
    expect(screen.getByText(MARKETPLACE_LINKS.tcgplayer.label)).toBeInTheDocument();
    expect(screen.getByText(MARKETPLACE_LINKS.cardmarket.label)).toBeInTheDocument();
    expect(screen.getByText("Jinx Booster")).toBeInTheDocument();
    expect(screen.getByText("Vi Booster")).toBeInTheDocument();
  });

  it("opens the card search under one row at a time", async () => {
    setUnmatched({ tcgplayer: [product(1, "Jinx Booster"), product(2, "Vi Booster")] });
    render(<UnmatchedProductsPanel />);
    const [first, second] = screen.getAllByRole("button", { name: /Assign/u });
    expect(screen.queryByLabelText("Card search")).not.toBeInTheDocument();

    await userEvent.click(first!);
    expect(screen.getAllByLabelText("Card search")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Cancel/u })).toBeInTheDocument();

    await userEvent.click(second!);
    expect(screen.getAllByLabelText("Card search")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /Cancel/u })).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: /Cancel/u }));
    expect(screen.queryByLabelText("Card search")).not.toBeInTheDocument();
  });

  it("shows the full set name on hover", () => {
    setUnmatched({
      tcgplayer: [{ ...product(1, "Jinx Booster"), groupName: "Origins: Proving Grounds" }],
    });
    render(<UnmatchedProductsPanel />);
    expect(screen.getByText("Origins: Proving Grounds")).toHaveAttribute(
      "title",
      "Origins: Proving Grounds",
    );
  });

  it("says when nothing is unmatched", () => {
    setUnmatched({});
    render(<UnmatchedProductsPanel />);
    expect(screen.getByText("No unmatched products.")).toBeInTheDocument();
  });
});

describe("buildAssignSuccessNavigation", () => {
  it("uses the card slug, not the cardId, in route params", () => {
    const nav = buildAssignSuccessNavigation(
      "cardtrader",
      { finish: "normal", language: "EN" },
      { cardSlug: "garen-might-of-demacia" },
    );

    expect(nav.params).toEqual({ cardSlug: "garen-might-of-demacia" });
    expect(nav.params.cardSlug).not.toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu,
    );
  });

  it("forwards marketplace, finish, and language to focus search params", () => {
    const nav = buildAssignSuccessNavigation(
      "tcgplayer",
      { finish: "foil", language: "JP" },
      { cardSlug: "any-card" },
    );

    expect(nav.to).toBe("/admin/cards/$cardSlug");
    expect(nav.search).toEqual({
      focusMarketplace: "tcgplayer",
      focusFinish: "foil",
      focusLanguage: "JP",
    });
  });
});
