import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UseEmailNotificationsResult } from "@/features/account/hooks/use-email-notifications";

import { GroupNotificationsSection } from "./group-notifications-section";

const setChannel = vi.fn();
let hookValue: UseEmailNotificationsResult;

vi.mock("@/features/account/hooks/use-email-notifications", () => ({
  useEmailNotifications: () => hookValue,
}));

let stores: { slug: string }[];
vi.mock("@/features/stores/hooks/use-store-management", () => ({
  useMyStores: () => ({ data: { stores } }),
}));

beforeEach(() => {
  stores = [];
  setChannel.mockReset();
  hookValue = {
    gates: {
      tradeMatches: false,
      tradeRequests: true,
      tradeStatus: true,
      tradeRequestCadence: "5min",
      cardSubmissions: false,
      metaSubmissions: false,
      storeClaims: false,
      storeRequests: true,
      storeStock: true,
      groupJoinRequests: true,
      groupApprovals: true,
      submissionAccepted: true,
    },
    isLoading: false,
    isSaving: false,
    setChannel,
    setCadence: vi.fn(),
  };
});

describe("GroupNotificationsSection", () => {
  it("renders the join-request switch on, since the channel is opt-out", () => {
    render(<GroupNotificationsSection />);
    expect(screen.getByRole("switch", { name: "Join requests" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("turning it off calls setChannel with groupJoinRequests", async () => {
    render(<GroupNotificationsSection />);
    await userEvent.click(screen.getByRole("switch", { name: "Join requests" }));
    expect(setChannel).toHaveBeenCalledWith("groupJoinRequests", false);
  });

  it("turning it back on calls setChannel with true", async () => {
    hookValue = { ...hookValue, gates: { ...hookValue.gates, groupJoinRequests: false } };
    render(<GroupNotificationsSection />);
    await userEvent.click(screen.getByRole("switch", { name: "Join requests" }));
    expect(setChannel).toHaveBeenCalledWith("groupJoinRequests", true);
  });

  it("disables the switch while the saved values are loading", () => {
    hookValue = { ...hookValue, isLoading: true };
    render(<GroupNotificationsSection />);
    expect(screen.getByRole("switch", { name: "Join requests" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("disables the switch while saving", () => {
    hookValue = { ...hookValue, isSaving: true };
    render(<GroupNotificationsSection />);
    expect(screen.getByRole("switch", { name: "Join requests" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("renders the welcome switch on, since that channel is opt-out too", () => {
    render(<GroupNotificationsSection />);
    expect(screen.getByRole("switch", { name: "Welcome to a group" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("turning the welcome off calls setChannel with groupApprovals", async () => {
    render(<GroupNotificationsSection />);
    await userEvent.click(screen.getByRole("switch", { name: "Welcome to a group" }));
    expect(setChannel).toHaveBeenCalledWith("groupApprovals", false);
  });

  it("the two switches move independently", async () => {
    hookValue = { ...hookValue, gates: { ...hookValue.gates, groupApprovals: false } };
    render(<GroupNotificationsSection />);

    expect(screen.getByRole("switch", { name: "Join requests" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("switch", { name: "Welcome to a group" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("offers the store request switch only to people who manage a store", async () => {
    const { unmount } = render(<GroupNotificationsSection />);
    expect(screen.queryByRole("switch", { name: "Requests to your store" })).toBeNull();
    unmount();

    stores = [{ slug: "hexgate" }];
    render(<GroupNotificationsSection />);
    await userEvent.click(screen.getByRole("switch", { name: "Requests to your store" }));
    expect(setChannel).toHaveBeenCalledWith("storeRequests", false);
  });
});
