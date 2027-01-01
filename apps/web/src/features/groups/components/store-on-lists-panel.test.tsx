// @vitest-environment jsdom
import type { FriendGroupDetailResponse } from "@openrift/shared/types/api/friend-group";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const askForEmails = vi.fn();
vi.mock("@/features/groups/hooks/use-friend-group-mutations", () => ({
  useUpdateGroupStoreOnLists: () => ({ mutate, isPending: false }),
  useUpdateGroupStoreStockEmails: () => ({ mutate: askForEmails, isPending: false }),
}));
vi.mock("@/hooks/use-session", () => ({ useRequiredUserId: () => "viewer-1" }));

const { StoreOnListsPanel } = await import("./store-on-lists-panel");

function detail(
  viewerShowsStoreOnLists: boolean | null,
  viewerGetsStoreStockEmails = false,
): FriendGroupDetailResponse {
  return {
    store: { slug: "hexgate", name: "Hexgate", address: null, logoUrl: null, openingHours: null },
    viewerShowsStoreOnLists,
    viewerGetsStoreStockEmails,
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

  it("asks for the store's emails, and only while the store is shown", async () => {
    const label = "Email me when Hexgate gets a card from my wishlists";
    const { unmount } = render(<StoreOnListsPanel data={detail(true)} slug="regulars" />);
    await userEvent.click(screen.getByRole("checkbox", { name: label }));
    expect(askForEmails).toHaveBeenCalledWith({
      slug: "regulars",
      userId: "viewer-1",
      enabled: true,
    });
    unmount();

    render(<StoreOnListsPanel data={detail(false, true)} slug="regulars" />);
    const hidden = screen.getByRole("checkbox", { name: label });
    expect(hidden).toHaveAttribute("aria-disabled", "true");
    expect(hidden).not.toBeChecked();
  });

  it("shows nothing to someone without the choice", () => {
    const { container } = render(<StoreOnListsPanel data={detail(null)} slug="regulars" />);
    expect(container).toBeEmptyDOMElement();
  });
});
