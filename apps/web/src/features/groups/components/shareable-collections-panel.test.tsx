import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/groups/hooks/use-friend-group-sharing", () => ({
  useFriendGroupShareableCollections: () => ({
    data: {
      items: [
        {
          collectionId: "c1",
          collectionName: "Binder",
          sharedAt: "2026-11-01T00:00:00.000Z",
        },
        { collectionId: "c2", collectionName: "Bulk Box", sharedAt: null },
      ],
    },
  }),
  useShareCollectionWithFriendGroup: () => ({ mutate: vi.fn(), isPending: false }),
  useUnshareCollectionFromFriendGroup: () => ({ mutate: vi.fn(), isPending: false }),
}));

const { ShareableCollectionsPanel } = await import("./shareable-collections-panel");

describe("ShareableCollectionsPanel", () => {
  it("names each share checkbox after its collection", () => {
    render(<ShareableCollectionsPanel slug="bothfeld" />);
    expect(screen.getByRole("checkbox", { name: "Binder" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Bulk Box" })).not.toBeChecked();
  });
});
