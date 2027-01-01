// @vitest-environment jsdom
import type { FriendGroupDetailResponse } from "@openrift/shared/types/api/friend-group";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
vi.mock("@/features/groups/hooks/use-friend-group-mutations", () => ({
  useUpdateGroupStoreOnLists: () => ({ mutate, isPending: false }),
}));
vi.mock("@/hooks/use-session", () => ({ useRequiredUserId: () => "viewer-1" }));

const { StoreOnListsPanel } = await import("./store-on-lists-panel");

function detail(viewerShowsStoreOnLists: boolean | null): FriendGroupDetailResponse {
  return {
    store: { slug: "hexgate", name: "Hexgate", address: null, logoUrl: null, openingHours: null },
    viewerShowsStoreOnLists,
  } as FriendGroupDetailResponse;
}

describe("StoreOnListsPanel", () => {
  it("turns the store's marks off for the viewer", async () => {
    render(<StoreOnListsPanel data={detail(true)} slug="regulars" />);
    const box = screen.getByRole("checkbox", { name: "Show Hexgate on my lists" });
    expect(box).toBeChecked();

    await userEvent.click(box);
    expect(mutate).toHaveBeenCalledWith({ slug: "regulars", userId: "viewer-1", show: false });
  });

  it("shows nothing to someone without the choice", () => {
    const { container } = render(<StoreOnListsPanel data={detail(null)} slug="regulars" />);
    expect(container).toBeEmptyDOMElement();
  });
});
