import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { stubPrinting } from "@/test/factories";

vi.mock("@/hooks/use-enums", () => ({
  useEnumOrders: () => ({
    labels: {
      artVariants: { normal: "Normal", altart: "Alt Art" },
      finishes: { normal: "Normal", foil: "Foil" },
      cardSizes: { standard: "Standard" },
    },
  }),
}));

import { usePrintingVariantText } from "./use-printing-variant-text";

function pairedSide(shortCode: string) {
  return {
    faceId: `face-${shortCode}`,
    cardId: "recruit",
    cardName: "Recruit",
    cardSlug: "recruit",
    shortCode,
  };
}

describe("usePrintingVariantText", () => {
  it("names a plain printing by its code", () => {
    const { result } = renderHook(() => usePrintingVariantText());
    expect(result.current(stubPrinting({ shortCode: "OGN-042" }))).toBe("OGN-042");
  });

  it("adds the parts that tell siblings apart", () => {
    const normal = stubPrinting({ shortCode: "OGN-042", finish: "normal", language: "EN" });
    const foil = stubPrinting({ shortCode: "OGN-042", finish: "foil", language: "FR" });
    const { result } = renderHook(() => usePrintingVariantText());

    expect(result.current(foil, [normal, foil])).toBe("OGN-042 · FR · Foil");
  });

  it("tells two tokens apart by their other side's code", () => {
    const first = stubPrinting({ shortCode: "OGN", pairedSide: pairedSide("OGN-271") });
    const second = stubPrinting({ shortCode: "OGN", pairedSide: pairedSide("OGN-272") });
    const { result } = renderHook(() => usePrintingVariantText());

    expect(result.current(second, [first, second])).toBe("OGN // OGN-272");
  });
});
