import type {
  CardSubmissionStatusResponse,
  PendingCardSubmissionResponse,
} from "@openrift/shared/contracts/card-submissions";
import { labelMapOf } from "@openrift/shared/enum-label";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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
    const user = userEvent.setup();
    const sideId = "0198f000-0000-7000-8000-00000000000b";
    state.items = [
      submission({ status: "pending", resolvedAt: null, note: "From my physical card" }),
    ];
    const details: PendingCardSubmissionResponse = {
      card: { ...EMPTY_CARD, types: ["unit"], domains: ["fury"], energy: 0, changed: null },
      printings: [
        {
          ...EMPTY_PRINTING,
          id: sideId,
          artist: "Proposed artist",
          rarity: "epic",
          finish: "foil",
          language: "EN",
          photo: "upload",
          changed: null,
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
  });

  it("shows only the fields a correction changed, next to the printing's code", async () => {
    const user = userEvent.setup();
    state.items = [submission({ status: "pending", resolvedAt: null })];
    const details: PendingCardSubmissionResponse = {
      card: { ...EMPTY_CARD, energy: 3, might: 4, changed: ["might"] },
      printings: [
        {
          ...EMPTY_PRINTING,
          id: "0198f000-0000-7000-8000-00000000000c",
          artist: "Fixed artist",
          flavorText: "Unchanged flavor",
          photo: "upload",
          changed: ["artist"],
        },
        {
          ...EMPTY_PRINTING,
          id: "0198f000-0000-7000-8000-00000000000d",
          shortCode: "OGN-002",
          artist: "Untouched printing",
          changed: [],
        },
      ],
    };
    fetchDetails.mockResolvedValue(details);
    renderPage();

    await user.click(screen.getByRole("button", { name: "View submission" }));
    expect(await screen.findByText("Fixed artist")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("OGN-001")).toBeInTheDocument();
    expect(screen.queryByText("3")).not.toBeInTheDocument();
    expect(screen.queryByText("Unchanged flavor")).not.toBeInTheDocument();
    expect(screen.queryByText("Untouched printing")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Submitted photo" })).not.toBeInTheDocument();
  });

  it("shows a neutral line for a rejection that has no reason", () => {
    state.items = [submission({})];
    render(<MySubmissionsPage />);

    expect(
      screen.getByText("We did not use this one. Thank you for sending it in."),
    ).toBeInTheDocument();
  });
});
