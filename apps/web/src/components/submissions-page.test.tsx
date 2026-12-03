import { fireEvent, render, screen } from "@testing-library/react";
import { FileTextIcon } from "lucide-react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/layout/page-top-bar", () => ({
  PageDescription: ({ children }: { children?: ReactNode }) => <p>{children}</p>,
  PageTopBar: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  PageTopBarActions: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  PageTopBarSticky: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  PageTopBarTitle: ({ children }: { children?: ReactNode }) => <h1>{children}</h1>,
}));

import { SubmissionStatusRow, SubmissionsPageFrame } from "./submissions-page";

function renderFrame(overrides: { count?: number; isPending?: boolean; hasNextPage?: boolean }) {
  const onLoadMore = vi.fn();
  render(
    <SubmissionsPageFrame
      back={null}
      title="Your submissions"
      description="What you sent in"
      action={<a href="/send">Send one</a>}
      empty={{ icon: FileTextIcon, title: "Nothing sent yet", description: "Send a card" }}
      isPending={overrides.isPending ?? false}
      count={overrides.count ?? 0}
      hasNextPage={overrides.hasNextPage ?? false}
      isFetchingNextPage={false}
      onLoadMore={onLoadMore}
      loadMoreLabel="Show older"
    >
      <SubmissionStatusRow title="Summoner Skirmish" badges={null} dates="Sent today" />
    </SubmissionsPageFrame>,
  );
  return onLoadMore;
}

describe("SubmissionsPageFrame", () => {
  it("shows the empty state with the action once loaded without rows", () => {
    renderFrame({ count: 0 });
    expect(screen.getByText("Nothing sent yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Send one" })).toHaveLength(2);
    expect(screen.queryByText("Summoner Skirmish")).not.toBeInTheDocument();
  });

  it("shows neither rows nor the empty state while loading", () => {
    renderFrame({ count: 0, isPending: true });
    expect(screen.queryByText("Nothing sent yet")).not.toBeInTheDocument();
    expect(screen.queryByText("Summoner Skirmish")).not.toBeInTheDocument();
  });

  it("lists rows and loads older ones on request", () => {
    const onLoadMore = renderFrame({ count: 1, hasNextPage: true });
    expect(screen.getByText("Summoner Skirmish")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(onLoadMore).toHaveBeenCalledOnce();
  });
});

describe("SubmissionStatusRow", () => {
  function renderRow(props: { explanation?: string; resolutionNote?: string }) {
    render(
      <ul>
        <SubmissionStatusRow
          title="Ahri"
          badges={null}
          dates="Sent today"
          hint="We will look at it soon"
          note="Checked against my copy"
          {...props}
        />
      </ul>,
    );
  }

  it("shows the hint while nothing explains the outcome", () => {
    renderRow({});
    expect(screen.getByText("We will look at it soon")).toBeInTheDocument();
    expect(screen.getByText("Checked against my copy")).toBeInTheDocument();
  });

  it("replaces the hint with the explanation and resolution note", () => {
    renderRow({ explanation: "Already in the catalogue", resolutionNote: "See the promo" });
    expect(screen.getByText("Already in the catalogue")).toBeInTheDocument();
    expect(screen.getByText("See the promo")).toBeInTheDocument();
    expect(screen.queryByText("We will look at it soon")).not.toBeInTheDocument();
  });

  it("drops the hint for a resolution note alone", () => {
    renderRow({ resolutionNote: "See the promo" });
    expect(screen.queryByText("We will look at it soon")).not.toBeInTheDocument();
  });
});
