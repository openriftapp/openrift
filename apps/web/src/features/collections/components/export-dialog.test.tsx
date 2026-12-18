import { describe, expect, it } from "vitest";

import { stubCopy, stubPrinting } from "@/test/factories";

import { payloadForFormat } from "./export-dialog";

describe("payloadForFormat", () => {
  const real = stubCopy({ id: "real" });
  const proxy = stubCopy({ id: "proxy", isProxy: true });
  const payload = {
    mode: "printings" as const,
    stacks: [{ printingId: "p1", printing: stubPrinting(), copyIds: ["real", "proxy"] }],
    copiesById: new Map([real, proxy].map((copy) => [copy.id, copy])),
  };
  const copyIds = (format: Parameters<typeof payloadForFormat>[1]) => {
    const exported = payloadForFormat(payload, format);
    return exported.mode === "printings" ? exported.stacks.flatMap((stack) => stack.copyIds) : [];
  };

  it("keeps proxies only in the OpenRift CSV", () => {
    expect(copyIds("openrift")).toEqual(["real", "proxy"]);
    expect(copyIds("text")).toEqual(["real"]);
    expect(copyIds("cardmarket")).toEqual(["real"]);
  });
});
