import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/groups/components/store-demand-note", () => ({
  StoreDemandNote: () => null,
}));
vi.mock("@/features/groups/hooks/use-friend-group-sharing", () => ({
  useFriendGroupShareableLists: () => ({
    data: {
      items: [
        {
          listId: "l1",
          listName: "My Wants",
          listIntent: "wish",
          listKind: "card",
          entryCount: 3,
          sharedAt: "2026-11-01T00:00:00.000Z",
        },
        {
          listId: "l2",
          listName: "For Trade",
          listIntent: "trade",
          listKind: "copy",
          entryCount: 7,
          sharedAt: null,
        },
      ],
    },
  }),
  useShareListWithFriendGroup: () => ({ mutate: vi.fn(), isPending: false }),
  useUnshareListFromFriendGroup: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
}));

const { ShareableListsPanel } = await import("./shareable-lists-panel");

describe("ShareableListsPanel", () => {
  it("names each share checkbox after its list", () => {
    render(<ShareableListsPanel slug="bothfeld" />);
    expect(screen.getByRole("checkbox", { name: "My Wants" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "For Trade" })).not.toBeChecked();
  });
});
