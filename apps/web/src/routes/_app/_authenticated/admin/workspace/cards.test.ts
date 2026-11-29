import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { Route } from "./cards";

type BeforeLoad = (args: {
  search: { queue?: string; q?: string };
  location: { pathname: string };
}) => void;

const beforeLoad = Route.options.beforeLoad as unknown as BeforeLoad;

function thrownBy(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("/admin/workspace/cards listings redirect", () => {
  it("sends the old listings segment to Printings with the query", () => {
    const thrown = thrownBy(() =>
      beforeLoad({
        search: { queue: "listings", q: "ahri" },
        location: { pathname: "/admin/workspace/cards" },
      }),
    );
    expect(isRedirect(thrown)).toBe(true);
    expect((thrown as { options: unknown }).options).toMatchObject({
      to: "/admin/workspace/printings",
      search: { q: "ahri", queue: "listings" },
    });
  });

  it("leaves a card page inside the listings walk alone", () => {
    expect(
      thrownBy(() =>
        beforeLoad({
          search: { queue: "listings" },
          location: { pathname: "/admin/workspace/cards/ahri-alluring" },
        }),
      ),
    ).toBeUndefined();
  });

  it("leaves the other segments alone", () => {
    expect(
      thrownBy(() =>
        beforeLoad({
          search: { queue: "review" },
          location: { pathname: "/admin/workspace/cards" },
        }),
      ),
    ).toBeUndefined();
  });
});
