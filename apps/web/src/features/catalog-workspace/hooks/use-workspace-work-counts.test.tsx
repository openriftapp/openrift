import type { ReviewCard } from "@openrift/shared/contracts/admin/catalog-workspace";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminKeys } from "@/features/admin/lib/admin-query-keys";

const state = vi.hoisted(() => ({
  access: { isAdmin: true, sections: [] as string[] },
  fetchListings: vi.fn(),
}));

vi.mock("@/features/admin/hooks/use-admin", () => ({
  useAdminAccess: () => ({ data: state.access }),
}));

vi.mock("@/features/catalog-workspace/lib/listings-queries", () => ({
  listingsQueryOptions: () => ({
    queryKey: ["workspace-listings"],
    queryFn: state.fetchListings,
  }),
}));

const { useWorkspaceWorkCounts } = await import("./use-workspace-work-counts");

function reviewCard(key: string, pending: Partial<ReviewCard["pending"]>): ReviewCard {
  return {
    key,
    cardSlug: key,
    cardName: key,
    hasContribution: false,
    providers: [],
    waitingSince: "2026-11-20T09:00:00.000Z",
    pending: {
      cardItems: 0,
      cardFields: [],
      newPrintings: 0,
      faces: 0,
      printings: 0,
      newImages: 0,
      failedImages: 0,
      ...pending,
    },
  };
}

let client: QueryClient;

function render(options?: Parameters<typeof useWorkspaceWorkCounts>[0]) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  return renderHook(() => useWorkspaceWorkCounts(options), { wrapper }).result;
}

beforeEach(() => {
  client = new QueryClient();
  client.setQueryData(adminKeys.workspaceReview, {
    cards: [reviewCard("vi", { cardItems: 1 }), reviewCard("jinx", { newImages: 1 })],
    counts: { printings: 2, faces: 3 },
  });
  client.setQueryData(["workspace-listings"], { cards: [{ cardSlug: "ahri" }], noCardCount: 0 });
  state.access = { isAdmin: true, sections: [] };
  state.fetchListings.mockReset();
});

describe("useWorkspaceWorkCounts", () => {
  it("counts card-level cards and takes the printing and face counts from the response", () => {
    expect(render().current).toEqual({ cards: 1, printings: 2, faces: 3, listings: undefined });
  });

  it("adds the listings count for an admin who asks for it", () => {
    expect(render({ listings: true }).current?.listings).toBe(1);
  });

  it("leaves listings out for a reviewer without the admin role", () => {
    state.access = { isAdmin: false, sections: ["card-review"] };
    client.removeQueries({ queryKey: ["workspace-listings"] });
    expect(render({ listings: true }).current?.listings).toBeUndefined();
    expect(state.fetchListings).not.toHaveBeenCalled();
  });

  it("returns nothing when disabled or without the review grant", () => {
    expect(render({ enabled: false }).current).toBeUndefined();
    state.access = { isAdmin: false, sections: ["printing-desk"] };
    expect(render().current).toBeUndefined();
  });
});
