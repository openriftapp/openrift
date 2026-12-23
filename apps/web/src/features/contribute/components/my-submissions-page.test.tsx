import type { CardSubmissionStatusResponse } from "@openrift/shared/contracts/card-submissions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/layout/page-top-bar", () => ({
  PageDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  PageTopBar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  PageTopBarActions: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  PageTopBarBack: () => null,
  PageTopBarSticky: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  PageTopBarTitle: ({ children }: { children: ReactNode }) => <h1>{children}</h1>,
}));

const state = vi.hoisted(() => ({ items: [] as CardSubmissionStatusResponse[] }));

vi.mock("@/features/contribute/hooks/use-card-submissions", () => ({
  useCardSubmissions: () => ({
    data: { pages: [{ items: state.items, nextCursor: null }] },
    isPending: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
}));

const fetchDetails = vi.hoisted(() => vi.fn());
const withdraw = vi.hoisted(() => ({ mutate: vi.fn(), isError: false }));

vi.mock("@/features/contribute/hooks/use-card-submission", () => ({
  useWithdrawPendingSubmission: () => ({ ...withdraw, isPending: false, reset: vi.fn() }),
}));

vi.mock("@/hooks/use-session", () => ({ useRequiredUserId: () => "user-1" }));
vi.mock("@/features/contribute/lib/card-submissions-queries", () => ({
  pendingSubmissionQueryOptions: () => ({ queryKey: ["pending"], queryFn: fetchDetails }),
}));

import { MySubmissionsPage } from "@/features/contribute/components/my-submissions-page";

function submission(
  overrides: Partial<CardSubmissionStatusResponse>,
): CardSubmissionStatusResponse {
  return {
    id: "s-1",
    kind: "correction",
    cardName: "Jinx, Loose Cannon",
    cardSlug: null,
    status: "rejected",
    note: null,
    reason: null,
    resolutionNote: null,
    createdAt: "2026-11-01T10:00:00.000Z",
    resolvedAt: "2026-11-02T10:00:00.000Z",
    ...overrides,
  };
}

describe("MySubmissionsPage", () => {
  it("shows the reason and the reviewer's note together", () => {
    state.items = [submission({ reason: "duplicate", resolutionNote: "It went in last week." })];
    render(<MySubmissionsPage />);

    expect(screen.getByText("Someone had already sent this one in.")).toBeInTheDocument();
    expect(screen.getByText("It went in last week.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View submission" })).not.toBeInTheDocument();
  });

  it("loads the submitted values and photo when the contributor opens a pending entry", async () => {
    const user = userEvent.setup();
    const sideId = "0198f000-0000-7000-8000-00000000000b";
    state.items = [
      submission({ status: "pending", resolvedAt: null, note: "From my physical card" }),
    ];
    fetchDetails.mockResolvedValue({
      card: { name: "Jinx, Loose Cannon", types: ["unit"], energy: 0 },
      printings: [{ id: sideId, shortCode: "OGN-001", artist: "Proposed artist", photo: "upload" }],
    });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MySubmissionsPage />
      </QueryClientProvider>,
    );

    expect(fetchDetails).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "View submission" }));
    expect(await screen.findByText("Proposed artist")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("From my physical card")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Submitted photo" })).toHaveAttribute(
      "src",
      `/api/v1/card-submissions/s-1/pending-photo/${sideId}`,
    );
  });

  it("deletes a pending entry after the contributor confirms", async () => {
    const user = userEvent.setup();
    state.items = [submission({ status: "pending", resolvedAt: null })];
    fetchDetails.mockResolvedValue({ withdrawable: true, card: { name: "Jinx" }, printings: [] });
    withdraw.isError = false;

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MySubmissionsPage />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("button", { name: "View submission" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(withdraw.mutate).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this contribution?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(withdraw.mutate).toHaveBeenCalledWith("s-1", expect.anything());
  });

  it("offers no delete once review has started", async () => {
    const user = userEvent.setup();
    state.items = [submission({ status: "pending", resolvedAt: null })];
    fetchDetails.mockResolvedValue({ withdrawable: false, card: { name: "Jinx" }, printings: [] });

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MySubmissionsPage />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole("button", { name: "View submission" }));
    expect(
      await screen.findByText("Review has started. You can still view what you submitted."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("shows a neutral line for a rejection that has no reason", () => {
    state.items = [submission({})];
    render(<MySubmissionsPage />);

    expect(
      screen.getByText("We did not use this one. Thank you for sending it in."),
    ).toBeInTheDocument();
  });
});
