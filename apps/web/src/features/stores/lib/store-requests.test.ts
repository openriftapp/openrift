import { describe, expect, it } from "vitest";

import { requestSections } from "./store-requests";

describe("requestSections", () => {
  it("splits requests by what the store still has to do", () => {
    const requests = ["pending", "reserved", "completed", "declined", "pending"].map(
      (status, index) => ({ id: index, status }),
    );

    const sections = requestSections(requests);

    expect(sections.open.map((request) => request.id)).toEqual([0, 4]);
    expect(sections.agreed.map((request) => request.id)).toEqual([1]);
    expect(sections.closed.map((request) => request.id)).toEqual([2, 3]);
  });

  it("shows the 20 closed requests that changed last", () => {
    const requests = Array.from({ length: 25 }, (_, id) => ({ id, status: "cancelled" }));

    expect(requestSections(requests).closed.map((request) => request.id)).toEqual(
      Array.from({ length: 20 }, (_, id) => id),
    );
  });
});
