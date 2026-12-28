import type { StoreDetailResponse } from "@openrift/shared/types/api/store";
import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { headCanonical, headMeta, headTitle, loadedHead, runRouteLoader } from "@/test/route-head";

import { Route } from "./stores_.$slug";

const PARAMS = { slug: "bandle-cards" };

function detail(overrides: Partial<StoreDetailResponse["store"]> = {}, past = 3) {
  return {
    store: {
      slug: "bandle-cards",
      name: "Bandle Cards",
      address: "1 Yordle Lane, Hannover",
      city: "Hannover",
      country: "DE",
      website: null,
      ...overrides,
    },
    profile: null,
    upcoming: [],
    past: { items: [], total: past },
  } satisfies StoreDetailResponse;
}

describe("/stores/$slug", () => {
  it("titles the page with the store and its town", async () => {
    const head = await loadedHead(Route, PARAMS, detail());
    expect(headTitle(head)).toBe("Bandle Cards, Hannover - OpenRift");
    expect(headCanonical(head)).toMatch(/\/stores\/bandle-cards$/u);
    expect(headMeta(head, "robots")).toBeUndefined();
  });

  it("does not repeat a town the name already holds", async () => {
    const head = await loadedHead(Route, PARAMS, detail({ name: "Bandle Cards Hannover" }));
    expect(headTitle(head)).toBe("Bandle Cards Hannover - OpenRift");
  });

  it("keeps a store without any event out of search engines", async () => {
    const head = await loadedHead(Route, PARAMS, detail({}, 0));
    expect(headMeta(head, "robots")).toBe("noindex, nofollow");
  });

  it("redirects the slug of a merged store to the current one", async () => {
    const failure = await runRouteLoader(Route, { slug: "bandle-cards-2" }, detail()).catch(
      (error: unknown) => error,
    );
    expect(isRedirect(failure)).toBe(true);
    expect(failure).toMatchObject({ options: { params: { slug: "bandle-cards" } } });
  });
});
