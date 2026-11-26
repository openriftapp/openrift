import type { CardSubmissionSummaryResponse } from "@openrift/shared/contracts/card-submissions";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

const summary = vi.hoisted(() => ({
  data: undefined as CardSubmissionSummaryResponse | undefined,
  isPending: false,
}));

vi.mock("@/features/contribute/hooks/use-card-submission-summary", () => ({
  useCardSubmissionSummary: () => summary,
}));

import { YourSubmissionsCard } from "@/features/contribute/components/your-submissions-card";
import { makeSubmissionSummary } from "@/test/factories";

function renderCard(state: {
  data?: CardSubmissionSummaryResponse;
  isPending?: boolean;
  className?: string;
}) {
  summary.data = state.data;
  summary.isPending = state.isPending ?? false;
  return render(<YourSubmissionsCard className={state.className} />);
}

describe("YourSubmissionsCard", () => {
  it("shows the pending and applied counts", () => {
    renderCard({ data: makeSubmissionSummary({ pending: 2, accepted: 5 }) });

    expect(screen.getByText("Waiting for review")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Applied")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
  });

  it("shows a skeleton instead of the counts while the query is pending", () => {
    const { container } = renderCard({ isPending: true });

    expect(container.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
    expect(screen.queryByText(/waiting for review/iu)).not.toBeInTheDocument();
  });

  it("keeps only the link when the query errored", () => {
    renderCard({});

    expect(screen.queryByText(/waiting for review/iu)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all" })).toBeInTheDocument();
  });

  it("passes className to the section", () => {
    const { container } = renderCard({
      data: makeSubmissionSummary({ pending: 1, accepted: 1 }),
      className: "lg:mt-10",
    });

    expect(container.querySelector("section")).toHaveClass("lg:mt-10");
  });

  it("links to the submissions page", () => {
    renderCard({ data: makeSubmissionSummary({ pending: 0, accepted: 0 }) });

    expect(screen.getByRole("link", { name: "See all" })).toHaveAttribute(
      "href",
      "/contribute/submissions",
    );
  });
});
