import type { Printing } from "@openrift/shared/types/catalog";
import { describe, expect, it } from "vitest";

import { artFallback } from "@/features/cards/lib/tile-art";
import { stubPrinting } from "@/test/factories";

describe("artFallback", () => {
  it("caches each face of a same-card double-sided printing separately", () => {
    const front = stubPrinting({
      printingId: "p-fr",
      cardId: "card-1",
      language: "FR",
      isOvernumbered: true,
      images: [],
    });
    const pairedSide = {
      faceId: "face-2",
      cardId: "card-1",
      cardName: front.card.name,
      cardSlug: front.card.slug,
      shortCode: front.shortCode,
    };
    const frontSide = { ...front, side: 1 as const, pairedSide };
    const backSide = { ...front, side: 2 as const, pairedSide };
    const enFront = {
      ...frontSide,
      printingId: "p-en",
      language: "EN",
      images: [{ imageId: "img-front" }],
    };
    const enBack = { ...enFront, side: 2 as const, images: [{ imageId: "img-back" }] };
    const candidates: Printing[] = [frontSide, backSide, enFront, enBack];
    const byCard = new Map([["card-1", candidates]]);

    expect(artFallback(frontSide, byCard)?.image.imageId).toBe("img-front");
    expect(artFallback(backSide, byCard)?.image.imageId).toBe("img-back");
  });
});
