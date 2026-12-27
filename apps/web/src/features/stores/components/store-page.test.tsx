// @vitest-environment jsdom
import type { StoreDetailResponse, StoreUpcomingEvent } from "@openrift/shared/types/api/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { storeKeys } from "@/features/stores/lib/store-queries";

vi.mock("@tanstack/react-router", async () => {
  const fixtures = await import("@/test/meta-event-fixtures");
  return { Link: fixtures.StubLink };
});

vi.mock("@/hooks/use-enums", () => ({
  useDeckFormatList: () => ({ formats: [], labels: { constructed: "Constructed" } }),
}));

const { StorePage } = await import("./store-page");

function upcoming(index: number): StoreUpcomingEvent {
  return {
    name: `Nexus Night ${index}`,
    startsAtLocal: `2027-01-${String(index).padStart(2, "0")}T18:30`,
    eventFormat: null,
    entryFee: null,
    registeredCount: null,
    capacity: null,
    url: `https://example.test/events/${index}`,
  };
}

function renderStore(overrides: Partial<StoreDetailResponse> = {}) {
  const data: StoreDetailResponse = {
    store: {
      slug: "bandle-cards",
      name: "Bandle Cards",
      address: "1 Yordle Lane, Hannover",
      city: "Hannover",
      country: "DE",
      website: "https://www.bandle.example/shop",
    },
    upcoming: [],
    past: { items: [], total: 0 },
    ...overrides,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(storeKeys.store("bandle-cards"), data);
  render(
    <QueryClientProvider client={client}>
      <StorePage slug="bandle-cards" />
    </QueryClientProvider>,
  );
}

describe("StorePage", () => {
  it("shows where the store is and links its website", () => {
    renderStore();
    expect(screen.getByRole("heading", { level: 1, name: "Bandle Cards" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 Yordle Lane, Hannover" })).toHaveAttribute(
      "href",
      expect.stringContaining("Bandle%20Cards%2C%201%20Yordle%20Lane"),
    );
    expect(screen.getByRole("link", { name: "bandle.example" })).toBeInTheDocument();
  });

  it("says when nothing is listed and leaves the past events out", () => {
    renderStore();
    expect(screen.getByText("No upcoming Riftbound events listed.")).toBeInTheDocument();
    expect(screen.queryByText("Past events")).toBeNull();
  });

  it("shows only the town of a store whose address is hidden", () => {
    renderStore({
      store: {
        slug: "bandle-cards",
        name: "Bandle Cards",
        address: null,
        city: "Hannover",
        country: "DE",
        website: null,
      },
    });
    expect(screen.getByText("Hannover")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("opens with the next six events and shows the rest on request", async () => {
    renderStore({ upcoming: Array.from({ length: 8 }, (_, index) => upcoming(index + 1)) });
    expect(screen.getByRole("link", { name: /Nexus Night 6/u })).toHaveAttribute(
      "href",
      "https://example.test/events/6",
    );
    expect(screen.queryByText("Nexus Night 7")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 8" }));
    expect(screen.getByText("Nexus Night 8")).toBeInTheDocument();
  });

  it("links past events to the archive and offers more only when there are more", () => {
    renderStore({
      past: {
        items: [
          {
            slug: "summoner-skirmish",
            name: "Summoner Skirmish",
            eventDate: "2026-11-01",
            format: "constructed",
            playerCount: 24,
          },
        ],
        total: 1,
      },
    });
    expect(screen.getByRole("link", { name: /Summoner Skirmish/u })).toHaveAttribute(
      "href",
      "/meta/summoner-skirmish",
    );
    expect(screen.getByText(/Constructed · 24 players/u)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("gives the store's calendar link", async () => {
    renderStore();
    await userEvent.click(screen.getByRole("button", { name: "Add to calendar" }));
    const field = await screen.findByRole<HTMLInputElement>("textbox", { name: "Calendar link" });
    expect(field.value).toMatch(/\/api\/v1\/stores\/bandle-cards\.ics$/u);
  });
});
