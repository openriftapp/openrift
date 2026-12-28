import { describe, expect, it } from "vitest";

import { fromAdminFacts } from "./store-admin-presenters.js";

describe("fromAdminFacts", () => {
  const facts = { name: "Lantern Lane", country: "DE", website: null };

  it("unfolds the position and stores blank text as none", () => {
    expect(
      fromAdminFacts({
        ...facts,
        address: "",
        city: "Hannover",
        position: { latitude: 52.4, longitude: 9.7 },
      }),
    ).toEqual({ ...facts, address: null, city: "Hannover", latitude: 52.4, longitude: 9.7 });
  });

  it("clears both coordinates without a position", () => {
    expect(fromAdminFacts({ ...facts, address: null, city: null, position: null })).toMatchObject({
      latitude: null,
      longitude: null,
    });
  });
});
