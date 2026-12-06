import { describe, expect, it } from "vitest";

import { makeAdminPrinting, makeCandidatePrinting } from "@/test/factories";

import { draftFromCandidatePrinting } from "./creation-draft";
import { placePrintingGhosts } from "./printing-ghosts";

const card = { mode: "existing", id: "card-1", slug: "buff", name: "Buff" } as const;

function source(overrides: Parameters<typeof makeCandidatePrinting>[0]) {
  const candidate = makeCandidatePrinting(overrides);
  return {
    key: candidate.id,
    draft: draftFromCandidatePrinting(card, candidate, "Source A", {}, false),
    imageUrl: "https://img.test/source.png",
    sourceName: "Source A",
  };
}

describe("placePrintingGhosts", () => {
  const english = makeAdminPrinting({ id: "p-en", setId: "set-uuid", setSlug: "ogn" });

  it("places an entry for another language into the existing design row", () => {
    const { ghosts, occupiedIds } = placePrintingGhosts(
      [source({ setId: "OGN", language: "DE" })],
      [english],
      "card-1",
    );

    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]?.printing).toMatchObject({
      setId: "set-uuid",
      shortCode: "OGN-001",
      language: "DE",
    });
    expect(occupiedIds.size).toBe(0);
  });

  it("returns the occupant instead of a placeholder when the slot is taken", () => {
    const { ghosts, occupiedIds } = placePrintingGhosts(
      [source({ setId: "ogn", language: "EN" })],
      [english],
      "card-1",
    );

    expect(ghosts).toEqual([]);
    expect([...occupiedIds]).toEqual(["p-en"]);
  });

  it("counts every pair holding the face as occupied when the source lists the face alone", () => {
    const partner = (cardSlug: string) => ({
      faceId: `face-${cardSlug}`,
      cardId: cardSlug,
      cardName: cardSlug,
      cardSlug,
      shortCode: "SFD-T01",
      publicCode: "SFD-T01",
      imageUrl: null,
    });
    const pairs = [
      makeAdminPrinting({ id: "with-buff", side: 2, language: "TC", pairedFace: partner("buff") }),
      makeAdminPrinting({ id: "with-mech", side: 2, language: "TC", pairedFace: partner("mech") }),
    ];

    const { ghosts, occupiedIds } = placePrintingGhosts(
      [source({ setId: "ogn", language: "TC" })],
      pairs,
      "card-1",
    );

    expect(ghosts).toEqual([]);
    expect([...occupiedIds]).toEqual(["with-buff", "with-mech"]);
  });

  it("keeps a different finish out of the occupied slot", () => {
    const { ghosts } = placePrintingGhosts(
      [source({ setId: "ogn", language: "EN", finish: "foil" })],
      [english],
      "card-1",
    );

    expect(ghosts[0]?.printing.finish).toBe("foil");
  });

  it("gives an unknown set its own placeholder set", () => {
    const { ghosts } = placePrintingGhosts(
      [
        source({
          setId: "SFD",
          setName: "Spiritforged",
          shortCode: "SFD-010",
          publicCode: "SFD-010/221",
        }),
      ],
      [english],
      "card-1",
    );

    expect(ghosts[0]?.printing).toMatchObject({ setId: "new-set:sfd", setName: "Spiritforged" });
  });

  it("skips an entry without a draft", () => {
    const { ghosts } = placePrintingGhosts(
      [{ key: "k", draft: null, imageUrl: null, sourceName: "Source A" }],
      [english],
      "card-1",
    );

    expect(ghosts).toEqual([]);
  });
});
