import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import { loadStorePro } from "./store-pro.js";

const statusOn = async (startsOn: string | null, paidUntil: string | null) => {
  const repos = { siteSettings: { getValue: () => Promise.resolve(startsOn) } } as unknown as Repos;
  const managedSince = new Date("2026-12-28T09:00:00Z");
  const { status } = await loadStorePro(repos, { managedSince, proPaidUntil: paidUntil });
  return status;
};

describe("loadStorePro", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2027-08-01T12:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("goes by the site setting and the paid day", async () => {
    expect(await statusOn(null, null)).toBe("not-started");
    expect(await statusOn("2027-03-01", null)).toBe("free");
    expect(await statusOn("2027-03-01", "2027-08-01")).toBe("paid");
  });
});
