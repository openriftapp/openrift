import { describe, expect, it } from "vitest";

import { presentPendingDetail } from "./pending-submission-detail.js";

const CARD = {
  name: "Jinx, Loose Cannon",
  types: ["unit"],
  superTypes: [],
  domains: ["fury"],
  energy: 3,
  power: null,
  might: 4,
  mightBonus: null,
  tags: [],
};

function side(overrides: Record<string, unknown> = {}) {
  return {
    id: "0198f000-0000-7000-8000-00000000000a",
    shortCode: "OGN-001",
    publicCode: null,
    setId: null,
    setName: null,
    rarity: "epic",
    finish: "normal",
    size: null,
    language: null,
    artVariant: null,
    printedName: null,
    printedYear: null,
    artist: "Fixed artist",
    isSigned: null,
    isOvernumbered: null,
    printedRulesText: null,
    printedEffectText: null,
    flavorText: null,
    markerSlugs: [],
    distributionChannelSlugs: [],
    imageUrl: null,
    linkedSides: [] as {
      shortCode: string;
      finish: string;
      markerSlugs: string[];
      language: string | null;
    }[],
    otherSide: null,
    ...overrides,
  };
}

const LINKED = { shortCode: "OGN-001", finish: "foil", markerSlugs: [], language: "EN" };

describe("presentPendingDetail", () => {
  it("lists the card and printing fields a correction changed, keyed by the linked catalog side", () => {
    const detail = presentPendingDetail({
      ...CARD,
      proposedDiff: [
        "card.might",
        "card.type",
        "printing.OGN-001:foil::EN.artist",
        "printing.OGN-001:foil::EN.image",
      ],
      printings: [side({ linkedSides: [LINKED] })],
    });

    expect(detail.card.changed).toEqual(["might", "types"]);
    expect(detail.printings[0]?.changed).toEqual(["artist", "photo"]);
  });

  it("shows a new card and a new printing in full", () => {
    const detail = presentPendingDetail({
      ...CARD,
      proposedDiff: ["card.new", "printing.OGN-001:normal::EN.new"],
      printings: [side()],
    });

    expect(detail.card.changed).toBeNull();
    expect(detail.printings[0]?.changed).toBeNull();
  });

  it("leaves a printing the correction did not touch with no fields", () => {
    const detail = presentPendingDetail({
      ...CARD,
      proposedDiff: ["card.might"],
      printings: [side({ linkedSides: [LINKED] })],
    });

    expect(detail.printings[0]?.changed).toEqual([]);
  });

  it("shows everything when no stored path matches any longer", () => {
    const detail = presentPendingDetail({
      ...CARD,
      proposedDiff: ["printing.OGN-999:foil::EN.artist"],
      printings: [side({ linkedSides: [LINKED] })],
    });

    expect(detail.card.changed).toBeNull();
    expect(detail.printings[0]?.changed).toBeNull();
  });

  it("tells uploads from links and drops other photo URLs", () => {
    const detail = presentPendingDetail({
      ...CARD,
      proposedDiff: ["card.new"],
      printings: [
        side({ imageUrl: "/media/submissions/0198f000-0000-7000-8000-00000000000a.jpg" }),
        side({ imageUrl: "https://example.test/card.png" }),
        side({ imageUrl: "http://example.test/card.png" }),
      ],
    });

    expect(detail.printings.map((printing) => printing.photo)).toEqual(["upload", "link", null]);
    expect(detail.printings[0]).not.toHaveProperty("imageUrl");
  });
});
