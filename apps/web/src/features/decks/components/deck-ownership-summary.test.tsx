// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { stubCardOwnership } from "@/test/factories";

import { DeckOwnershipSummary } from "./deck-ownership-summary";

describe("DeckOwnershipSummary", () => {
  it("lists every copy the deck needs exactly once", () => {
    render(
      <DeckOwnershipSummary
        entry={stubCardOwnership({
          needed: 6,
          owned: 1,
          borrowed: 2,
          shortfall: 3,
          locked: 1,
          lockedLoaned: 1,
          incoming: 1,
        })}
        lenders={[
          { name: "Alice", count: 1 },
          { name: "Bob", count: 3 },
        ]}
      />,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Owned×1",
      "Borrowed from Alice×1",
      "Borrowed from Bob×1",
      "Out on loan×1",
      "On the way from a trade×1",
      "Missing×1",
    ]);
  });

  it("caps incoming copies at the ones no proxy covers", () => {
    render(
      <DeckOwnershipSummary
        entry={stubCardOwnership({
          needed: 2,
          owned: 0,
          shortfall: 2,
          unowned: 2,
          incoming: 2,
          proxies: 1,
        })}
        lenders={[]}
      />,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Proxy×1",
      "On the way from a trade×1",
    ]);
  });
});
