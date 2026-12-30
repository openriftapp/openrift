import type { QueryClient } from "@tanstack/react-query";
import { isNotFound } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sessionQueryOptions } from "@/lib/auth-session";
import { featureFlagsQueryOptions } from "@/lib/feature-flags";
import { headCanonical, headMeta, runRouteHead } from "@/test/route-head";

const { getCollectionsCollection, preload } = vi.hoisted(() => {
  const preloadFn = vi.fn(() => Promise.resolve());
  return {
    preload: preloadFn,
    getCollectionsCollection: vi.fn(() => ({ preload: preloadFn })),
  };
});

vi.mock("@/features/collections/lib/collections-collection", () => ({
  getCollectionsCollection,
}));

vi.mock("@/features/cards/lib/catalog-queries", () => ({
  catalogQueryOptions: { queryKey: ["catalog"] },
  ensureCatalogComplete: vi.fn(() => Promise.resolve()),
}));

const { Route } = await import("./scan");

type Hook = (ctx: {
  context: { queryClient: QueryClient };
  deps: { store?: string };
}) => Promise<unknown>;

function clientFor({
  session,
  scanner = true,
}: {
  session: { user: { id: string } } | null;
  scanner?: boolean;
}): QueryClient {
  const query = vi.fn(({ queryKey }: { queryKey: readonly unknown[] }) => {
    if (queryKey[0] === sessionQueryOptions().queryKey[0]) {
      return Promise.resolve(session);
    }
    if (queryKey[0] === featureFlagsQueryOptions.queryKey[0]) {
      return Promise.resolve({ scanner });
    }
    return Promise.resolve(undefined);
  });
  const getQueryState = vi.fn(() => ({ dataUpdatedAt: 1 }));
  return { query, getQueryState } as unknown as QueryClient;
}

function runBeforeLoad(queryClient: QueryClient): Promise<unknown> {
  return (Route.options.beforeLoad as unknown as Hook)({ context: { queryClient }, deps: {} });
}

function runLoader(queryClient: QueryClient): Promise<unknown> {
  return (Route.options.loader as unknown as Hook)({ context: { queryClient }, deps: {} });
}

describe("/scan route", () => {
  beforeEach(() => {
    getCollectionsCollection.mockClear();
    preload.mockClear();
  });

  it("opens for a signed-out visitor while the scanner is available", async () => {
    await expect(runBeforeLoad(clientFor({ session: null }))).resolves.toBeUndefined();
  });

  it("shows the not-found page while the scanner is unavailable", async () => {
    await expect(runBeforeLoad(clientFor({ session: null, scanner: false }))).rejects.toSatisfy(
      (value: unknown) => isNotFound(value),
    );
  });

  it("loads without touching the collections for a signed-out visitor", async () => {
    await runLoader(clientFor({ session: null }));

    expect(getCollectionsCollection).not.toHaveBeenCalled();
  });

  it("preloads the signed-in user's collections", async () => {
    const queryClient = clientFor({ session: { user: { id: "user-1" } } });

    await runLoader(queryClient);

    expect(getCollectionsCollection).toHaveBeenCalledWith(queryClient, "user-1");
    expect(preload).toHaveBeenCalledOnce();
  });
});

describe("/scan head", () => {
  it("names the canonical page while the scanner is served", () => {
    expect(headCanonical(runRouteHead(Route, {}, { served: true }))).toBe(
      "http://localhost:5173/scan",
    );
  });

  it("drops the canonical link from the not-found page while the scanner is unavailable", () => {
    const head = runRouteHead(Route, {}, undefined);

    expect(headMeta(head, "robots")).toBe("noindex, nofollow");
    expect(headCanonical(head)).toBeUndefined();
  });
});

describe("/scan/camera route", () => {
  it("asks the root shell to drop the app frame", async () => {
    const { Route: CameraRoute } = await import("./scan.camera");

    expect(CameraRoute.options.staticData).toMatchObject({ chrome: "bare" });
  });
});
