import { QueryClient, QueryClientProvider, queryOptions } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";

import { createAdminEnumHooks } from "./create-admin-enum-hooks";

const listKey = ["admin", "widgets"] as const;
const initKey = ["init"] as const;
const promosKey = ["promos"] as const;

function makeClient() {
  const client = new QueryClient({
    // Suspense floors staleTime at 1 s, so a slow run would refetch on mount.
    defaultOptions: { queries: { retry: false, staleTime: "static" } },
  });
  const invalidateSpy = vi.spyOn(client, "invalidateQueries");
  return { client, invalidateSpy };
}

function wrap(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <Suspense fallback={null}>{children}</Suspense>
      </QueryClientProvider>
    );
  };
}

function makeHooks(overrides?: { reorderInvalidates?: readonly string[][] }) {
  const list = vi.fn(() => Promise.resolve([{ slug: "foil" }]));
  const create = vi.fn((_vars: { slug: string; label: string }) => Promise.resolve());
  const update = vi.fn((_vars: { slug: string; label?: string }) => Promise.resolve());
  const reorder = vi.fn((_slugs: string[]) => Promise.resolve());
  const remove = vi.fn((_slug: string) => Promise.resolve());

  const hooks = createAdminEnumHooks({
    listQueryOptions: queryOptions({ queryKey: listKey, queryFn: list }),
    invalidates: [listKey, initKey],
    create,
    update,
    reorder,
    remove,
    ...overrides,
  });

  return { hooks, list, create, update, reorder, remove };
}

describe("createAdminEnumHooks", () => {
  it("suspends on the list query options it was given and exposes their data", async () => {
    const { hooks, list } = makeHooks();
    const { client } = makeClient();

    const { result } = renderHook(() => hooks.useList(), { wrapper: wrap(client) });

    await waitFor(() => expect(result.current?.data).toEqual([{ slug: "foil" }]));
    expect(list).toHaveBeenCalledTimes(1);
  });

  it("passes mutation variables straight through to create, update and remove", async () => {
    const { hooks, create, update, remove } = makeHooks();
    const { client } = makeClient();
    const wrapper = wrap(client);

    const created = renderHook(() => hooks.useCreate(), { wrapper });
    await act(async () => {
      await created.result.current.mutateAsync({ slug: "foil", label: "Foil" });
    });
    expect(create.mock.calls[0]?.[0]).toEqual({ slug: "foil", label: "Foil" });

    const updated = renderHook(() => hooks.useUpdate(), { wrapper });
    await act(async () => {
      await updated.result.current.mutateAsync({ slug: "foil", label: "Shiny" });
    });
    expect(update.mock.calls[0]?.[0]).toEqual({ slug: "foil", label: "Shiny" });

    const removed = renderHook(() => hooks.useDelete(), { wrapper });
    await act(async () => {
      await removed.result.current.mutateAsync("foil");
    });
    expect(remove.mock.calls[0]?.[0]).toBe("foil");
  });

  it("invalidates every configured key after a mutation succeeds", async () => {
    const { hooks } = makeHooks();
    const { client, invalidateSpy } = makeClient();

    const { result } = renderHook(() => hooks.useCreate(), { wrapper: wrap(client) });
    await act(async () => {
      await result.current.mutateAsync({ slug: "foil", label: "Foil" });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [...listKey] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [...initKey] });
  });

  it("reorder falls back to the shared invalidate keys", async () => {
    const { hooks, reorder } = makeHooks();
    const { client, invalidateSpy } = makeClient();

    const { result } = renderHook(() => hooks.useReorder(), { wrapper: wrap(client) });
    await act(async () => {
      await result.current.mutateAsync(["foil", "matte"]);
    });

    expect(reorder.mock.calls[0]?.[0]).toEqual(["foil", "matte"]);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [...listKey] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [...initKey] });
  });

  it("reorder uses reorderInvalidates when given, replacing the shared keys", async () => {
    const { hooks } = makeHooks({ reorderInvalidates: [[...listKey], [...promosKey]] });
    const { client, invalidateSpy } = makeClient();

    const { result } = renderHook(() => hooks.useReorder(), { wrapper: wrap(client) });
    await act(async () => {
      await result.current.mutateAsync(["foil", "matte"]);
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [...promosKey] });
    expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: [...initKey] });
  });
});
