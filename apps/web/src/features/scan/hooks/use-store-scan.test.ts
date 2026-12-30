import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

import { useScanSessionStore } from "@/features/scan/stores/scan-session-store";
import { stubPrinting } from "@/test/factories";
import { createStoreResetter } from "@/test/store-helpers";

import { useStoreScan } from "./use-store-scan";

const jinx = stubPrinting({ printingId: "p-jinx" });
const yasuo = stubPrinting({ printingId: "p-yasuo" });
const listed = () =>
  [...useScanSessionStore.getState().rows.values()].map((row) => row.printing.printingId);
const resetSession = createStoreResetter(useScanSessionStore);

const lost = new TypeError("Failed to fetch");
const refused = Object.assign(new Error("no"), { status: 403 });
const openScan = () => {
  const { result, unmount } = renderHook(() => useStoreScan("bandle-cards"));
  act(() => result.current.open());
  return { result, unmount };
};

describe("useStoreScan", () => {
  beforeEach(resetSession);
  afterEach(resetSession);

  it("sends the same batch after a lost answer, also from a new page, and takes only its cards", () => {
    useScanSessionStore.getState().add(jinx);
    const { result, unmount } = openScan();
    const first = result.current.batch;
    act(() => result.current.send());
    act(() => result.current.fail(lost));
    unmount();
    useScanSessionStore.getState().add(yasuo);

    const { result: again } = openScan();
    expect(again.current.batch).toEqual(first);
    act(() => again.current.send());
    act(() => again.current.fail(refused));
    act(() => again.current.close());
    act(() => again.current.open());
    expect(again.current.batch).toEqual(first);

    act(() => again.current.finish());
    expect(listed()).toEqual(["p-yasuo"]);
    expect(useScanSessionStore.getState().pendingStore).toBeNull();
  });

  it("starts a new batch after a refusal, a cancel or a cleared list", () => {
    useScanSessionStore.getState().add(jinx);
    const { result } = openScan();
    const ids = [result.current.batch?.id];
    act(() => result.current.close());
    act(() => result.current.open());
    ids.push(result.current.batch?.id);
    act(() => result.current.send());
    act(() => result.current.fail(refused));
    act(() => result.current.open());
    ids.push(result.current.batch?.id);
    act(() => result.current.send());
    act(() => result.current.fail(lost));
    useScanSessionStore.getState().clear();
    useScanSessionStore.getState().add(yasuo);
    act(() => result.current.open());
    ids.push(result.current.batch?.id);

    expect(new Set(ids).size).toBe(4);
    expect(result.current.batch?.rows).toEqual([{ printingId: "p-yasuo", count: 1 }]);
  });

  it("does not open without cards", () => {
    expect(openScan().result.current.batch).toBeNull();
  });
});
