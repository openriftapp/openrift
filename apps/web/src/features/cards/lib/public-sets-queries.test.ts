import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createServerFn: () => {
    const chain = {
      handler: (fn: (...args: unknown[]) => unknown) => fn,
      validator: () => chain,
      middleware: () => chain,
    };
    return chain;
  },
}));

vi.mock("@/lib/server-cache", async () => {
  const { QueryClient } = await import("@tanstack/react-query");
  return { serverCache: new QueryClient({ defaultOptions: { queries: { retry: false } } }) };
});

const { serverCache } = await import("@/lib/server-cache");
const { publicSetDetailQueryOptions } = await import("./public-sets-queries");
const { publicPromoListQueryOptions } = await import("./public-promos-queries");
const { productDetailQueryOptions } = await import("./products-queries");

describe("publicSetDetailQueryOptions", () => {
  beforeEach(() => {
    serverCache.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    serverCache.clear();
  });

  it("throws Error('NOT_FOUND') when the API returns 404", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { defined: true, code: "NOT_FOUND", status: 404, message: "Not Found" },
          { status: 404 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const { queryFn } = publicSetDetailQueryOptions("missing");
    await expect((queryFn as () => Promise<unknown>)()).rejects.toThrow("NOT_FOUND");

    // oRPC's fetch link may call fetch(url, init) or fetch(request); read the URL
    // from whichever shape so the assertion isn't coupled to the convention.
    const [first] = fetchMock.mock.calls[0] as [string | Request];
    const calledUrl = first instanceof Request ? first.url : String(first);
    expect(calledUrl).toBe("http://localhost:3000/api/v1/sets/missing");
  });
});

describe("pages that join the wire's printing entries", () => {
  const set = { id: "set-1", slug: "ogn", name: "Origins", releases: {} };
  const cards = { "card-1": { name: "Gold", slug: "gold", bans: [] } };
  const paired = {
    faceId: "face-2",
    cardId: "card-2",
    cardName: "Buff",
    cardSlug: "buff",
    shortCode: "OGN-T02",
  };
  const entry = {
    printingId: "p-1",
    faceId: "face-1",
    side: 1,
    cardId: "card-1",
    setId: "set-1",
    language: "EN",
    images: [],
    otherSide: paired,
  };

  function pairedSideOf(printings: { pairedSide?: unknown }[]) {
    return printings[0]?.pairedSide;
  }

  it("keeps a set page printing's paired side", () => {
    const select = publicSetDetailQueryOptions("ogn").select!;
    const detail = select({ set, cards, printings: [entry] } as never);
    expect(pairedSideOf(detail.printings)).toEqual(paired);
  });

  it("keeps a promo page printing's paired side", () => {
    const select = publicPromoListQueryOptions("EN").select!;
    const list = select({
      channels: [],
      sets: [set],
      cards,
      printings: [entry],
      languages: ["EN"],
      languageCounts: {},
    } as never);
    expect(pairedSideOf(list.printings)).toEqual(paired);
  });

  it("keeps a product page printing's paired side", () => {
    const select = productDetailQueryOptions("starter").select!;
    const detail = select({
      product: {},
      contents: [],
      sets: [set],
      cards,
      printings: [entry],
      variantSiblings: [],
    } as never);
    expect(pairedSideOf(detail.printings)).toEqual(paired);
  });
});
