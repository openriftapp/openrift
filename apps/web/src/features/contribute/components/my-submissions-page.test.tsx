import type {
  CardSubmissionStatusResponse,
  PendingCardSubmissionResponse,
} from "@openrift/shared/contracts/card-submissions";
import { labelMapOf } from "@openrift/shared/enum-label";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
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
const withdraw = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock("@/features/contribute/hooks/use-card-submission", () => ({
  useWithdrawPendingSubmission: () => withdraw,
}));

vi.mock("@/hooks/use-session", () => ({ useRequiredUserId: () => "user-1" }));
vi.mock("@/features/contribute/lib/card-submissions-queries", () => ({
  pendingSubmissionQueryOptions: () => ({ queryKey: ["pending"], queryFn: fetchDetails }),
}));
vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({
    labels: {
      cardTypes: labelMapOf({ unit: "Unit" }),
      superTypes: labelMapOf({}),
      domains: labelMapOf({ fury: "Fury" }),
      rarities: labelMapOf({ epic: "Epic" }),
      finishes: labelMapOf({ foil: "Foil" }),
      cardSizes: labelMapOf({}),
      artVariants: labelMapOf({}),
    },
  }),
  useLanguageLabels: () => labelMapOf({ EN: "English" }),
  useMarkerList: () => [],
  useChannelRegistry: () => [],
}));
vi.mock("@/features/cards/components/card-text", () => ({
  CardText: ({ text }: { text: string }) => <span>{text}</span>,
}));

const EMPTY_CARD = {
  name: "Jinx, Loose Cannon",
  types: [],
  superTypes: [],
  domains: [],
  energy: null,
  power: null,
  might: null,
  mightBonus: null,
  tags: [],
};

const EMPTY_PRINTING = {
  shortCode: "OGN-001",
  publicCode: null,
  setId: null,
  setName: null,
  rarity: null,
  finish: null,
  size: null,
  language: null,
  artVariant: null,
  printedName: null,
  printedYear: null,
  artist: null,
  isSigned: null,
  isOvernumbered: null,
  printedRulesText: null,
  printedEffectText: null,
  flavorText: null,
  markerSlugs: [],
  distributionChannelSlugs: [],
  photo: null,
  otherSide: null,
};

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MySubmissionsPage />
    </QueryClientProvider>,
  );
}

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
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
    const user = userEvent.setup();
    const sideId = "0198f000-0000-7000-8000-00000000000b";
    state.items = [
      submission({ status: "pending", resolvedAt: null, note: "From my physical card" }),
    ];
    const details: PendingCardSubmissionResponse = {
      withdrawable: false,
      card: { ...EMPTY_CARD, types: ["unit"], domains: ["fury"], energy: 0 },
      printings: [
        {
          ...EMPTY_PRINTING,
          id: sideId,
          artist: "Proposed artist",
          rarity: "epic",
          finish: "foil",
          language: "EN",
          photo: "upload",
        },
      ],
    };
    fetchDetails.mockResolvedValue(details);
    renderPage();

    expect(fetchDetails).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "View submission" }));
    expect(await screen.findByText("Proposed artist")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("Unit")).toBeInTheDocument();
    expect(screen.getByText("Fury")).toBeInTheDocument();
    expect(screen.getByText("Epic")).toBeInTheDocument();
    expect(screen.getByText("Foil")).toBeInTheDocument();
    expect(screen.getByText("English")).toBeInTheDocument();
    expect(screen.getByText("From my physical card")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Submitted photo" })).toHaveAttribute(
      "src",
      `/api/v1/card-submissions/s-1/pending-photo/${sideId}`,
    );
    vi.restoreAllMocks();
  });

  it("deletes a pending entry after the contributor confirms", async () => {
    const user = userEvent.setup();
    state.items = [submission({ status: "pending", resolvedAt: null })];
    fetchDetails.mockResolvedValue({ withdrawable: true, card: EMPTY_CARD, printings: [] });
    withdraw.mutateAsync.mockResolvedValue(undefined);

    renderPage();

    await user.click(screen.getByRole("button", { name: "View submission" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(withdraw.mutateAsync).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this contribution?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(withdraw.mutateAsync).toHaveBeenCalledWith("s-1");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  });

  it("offers no delete once review has started", async () => {
    const user = userEvent.setup();
    state.items = [submission({ status: "pending", resolvedAt: null })];
    fetchDetails.mockResolvedValue({ withdrawable: false, card: EMPTY_CARD, printings: [] });

    renderPage();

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
