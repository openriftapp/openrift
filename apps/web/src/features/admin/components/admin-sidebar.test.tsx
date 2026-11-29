import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  workspaceEnabled: false,
  queueEnabled: [] as boolean[],
  printings: 4,
}));

function Passthrough({ children }: { children?: ReactNode }) {
  return <div>{children}</div>;
}

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search,
    "aria-label": label,
  }: {
    children?: ReactNode;
    to?: string;
    search?: Record<string, string>;
    "aria-label"?: string;
  }) => (
    <a href={search ? `${to}?${new URLSearchParams(search).toString()}` : to} aria-label={label}>
      {children}
    </a>
  ),
  useMatches: () => [{ fullPath: "/admin" }],
}));

vi.mock("@/components/ui/sidebar", () => ({
  NestedSidebar: Passthrough,
  SidebarContent: Passthrough,
  SidebarGroup: Passthrough,
  SidebarGroupLabel: Passthrough,
  SidebarMenu: Passthrough,
  SidebarMenuItem: Passthrough,
  SidebarMenuButton: Passthrough,
}));

vi.mock("@/components/ui/collapsible", () => ({
  Collapsible: Passthrough,
  CollapsibleContent: Passthrough,
  CollapsibleTrigger: Passthrough,
}));

vi.mock("@/features/admin/hooks/use-admin", () => ({
  useAdminAccess: () => ({ data: { isAdmin: true, sections: [] } }),
}));

vi.mock("@/features/admin/hooks/use-catalog-review", () => ({
  useReviewQueueWhen: (enabled: boolean) => {
    state.queueEnabled.push(enabled);
    return { data: enabled ? { counts: { open: 7 } } : undefined };
  },
}));

vi.mock("@/features/catalog-workspace/hooks/use-workspace-work-counts", () => ({
  useWorkspaceWorkCounts: ({ enabled }: { enabled: boolean }) =>
    enabled ? { cards: 3, printings: state.printings, listings: 2, faces: 5 } : undefined,
}));

vi.mock("@/hooks/use-feature-flags", () => ({
  useFeatureEnabled: () => state.workspaceEnabled,
}));

const { AdminSidebar } = await import("./admin-sidebar");

beforeEach(() => {
  state.queueEnabled = [];
  state.printings = 4;
});

describe("AdminSidebar review counts", () => {
  it("shows the old review queue's count without the workspace", () => {
    state.workspaceEnabled = false;
    render(<AdminSidebar />);

    expect(state.queueEnabled.every(Boolean)).toBe(true);
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.queryByText("3")).toBeNull();
  });

  it("links each workspace level's own count to its filtered list", () => {
    state.workspaceEnabled = true;
    render(<AdminSidebar />);

    expect(state.queueEnabled.length).toBeGreaterThan(0);
    expect(state.queueEnabled.some(Boolean)).toBe(false);
    expect(screen.getByRole("link", { name: "3 cards to review" })).toHaveAttribute(
      "href",
      "/admin/workspace/cards?queue=review",
    );
    expect(screen.getByRole("link", { name: "4 printings to review" })).toHaveAttribute(
      "href",
      "/admin/workspace/printings?filter=needs-review",
    );
    expect(screen.getByRole("link", { name: "2 cards with listings to map" })).toHaveAttribute(
      "href",
      "/admin/workspace/printings?queue=listings",
    );
    expect(screen.getByRole("link", { name: "5 faces to review" })).toHaveAttribute(
      "href",
      "/admin/workspace/faces?filter=needs-review",
    );
    expect(screen.queryByText("7")).toBeNull();
  });

  it("leaves out a level's count when it has no work", () => {
    state.workspaceEnabled = true;
    state.printings = 0;
    render(<AdminSidebar />);

    expect(screen.queryByRole("link", { name: /printings to review/u })).toBeNull();
    expect(screen.getByRole("link", { name: "2 cards with listings to map" })).toBeInTheDocument();
  });
});
