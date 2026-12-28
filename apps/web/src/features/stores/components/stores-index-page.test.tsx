// @vitest-environment jsdom
import type { StoreSearchResult } from "@openrift/shared/types/api/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type * as ReactRouter from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  nearbyStoresQueryOptions,
  storeSearchQueryOptions,
} from "@/features/stores/lib/store-management-queries";
import type { PositionResult } from "@/features/stores/lib/visitor-position";

vi.mock("@tanstack/react-router", async () => {
  const fixtures = await import("@/test/meta-event-fixtures");
  const actual = await vi.importActual<typeof ReactRouter>("@tanstack/react-router");
  return { Link: fixtures.StubLink, CatchBoundary: actual.CatchBoundary };
});

vi.mock("@/hooks/use-session", () => ({
  useUserId: () => null,
  useRequiredUserId: () => "",
}));

const readVisitorPosition = vi.hoisted(() => vi.fn<() => Promise<PositionResult>>());
vi.mock("@/features/stores/lib/visitor-position", () => ({ readVisitorPosition }));

const storeMap = vi.hoisted(() => vi.fn<() => null>());
vi.mock("@/features/stores/components/store-map", () => ({ default: storeMap }));

const { StoresIndexPage } = await import("./stores-index-page");

const POSITION = { latitude: 52.38, longitude: 9.73 };

function store(overrides: Partial<StoreSearchResult> = {}): StoreSearchResult {
  return {
    slug: "bandle-cards",
    name: "Bandle Cards",
    address: "1 Yordle Lane, Hannover",
    country: "DE",
    position: POSITION,
    distanceKm: null,
    nextEvent: { name: "Nexus Night", startsAtLocal: "2027-01-04T18:30" },
    ...overrides,
  };
}

function renderPage(nearby: StoreSearchResult[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(nearbyStoresQueryOptions(POSITION).queryKey, { items: nearby });
  client.setQueryData(storeSearchQueryOptions("zaun").queryKey, {
    items: [store({ slug: "zaun-games", name: "Zaun Games", nextEvent: null })],
  });
  render(
    <QueryClientProvider client={client}>
      <StoresIndexPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  readVisitorPosition.mockReset();
  storeMap.mockReset().mockReturnValue(null);
});

describe("StoresIndexPage", () => {
  it("lists the closest stores with distance and next event", async () => {
    readVisitorPosition.mockResolvedValue({ status: "ok", position: POSITION });
    renderPage([store({ distanceKm: 3.5 })]);
    expect(screen.queryByText("Bandle Cards")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Stores near me" }));
    const row = await screen.findByRole("link", { name: /Bandle Cards/u });
    expect(row).toHaveAttribute("href", "/stores/bandle-cards");
    expect(row).toHaveTextContent("Jan 4 · 18:30 · Nexus Night");
    expect(row).toHaveTextContent("2.2 mi");
  });

  it("keeps the list when the map cannot be drawn", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    storeMap.mockImplementation(() => {
      throw new Error("no WebGL");
    });
    readVisitorPosition.mockResolvedValue({ status: "ok", position: POSITION });
    renderPage([store()]);
    await userEvent.click(screen.getByRole("button", { name: "Stores near me" }));
    expect(await screen.findByRole("link", { name: /Bandle Cards/u })).toBeInTheDocument();
    expect(storeMap).toHaveBeenCalled();
  });

  it("says why there is no result when the browser gives no location", async () => {
    readVisitorPosition.mockResolvedValue({ status: "failed", reason: "denied" });
    renderPage([store()]);
    await userEvent.click(screen.getByRole("button", { name: "Stores near me" }));
    expect(await screen.findByText(/Your browser blocks the location/u)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Bandle Cards/u })).toBeNull();
  });

  it("puts a typed search in place of the closest stores", async () => {
    readVisitorPosition.mockResolvedValue({ status: "ok", position: POSITION });
    renderPage([store()]);
    await userEvent.click(screen.getByRole("button", { name: "Stores near me" }));
    await screen.findByRole("link", { name: /Bandle Cards/u });
    await userEvent.type(screen.getByPlaceholderText("Search by store or town"), "zaun");
    expect(await screen.findByRole("link", { name: /Zaun Games/u })).toHaveTextContent(
      "No upcoming events listed",
    );
    expect(screen.queryByRole("link", { name: /Bandle Cards/u })).toBeNull();
  });
});
