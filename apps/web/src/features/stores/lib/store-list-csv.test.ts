import { describe, expect, it } from "vitest";

import { stubPrinting } from "@/test/factories";

import { demandCsv } from "./store-list-csv";

const jinx = stubPrinting({
  printingId: "jinx-foil",
  shortCode: "OGN-030",
  card: { name: "Jinx" },
});

describe("demandCsv", () => {
  it("writes a row for each version with its players, and no card number for any version", () => {
    const catalog = {
      sidesByPrinting: new Map([["jinx-foil", [jinx]]]),
      printingsByCardId: new Map([["jinx", [jinx]]]),
    };
    const counts = { cardId: "jinx", addedAt: null, isNew: false, players: 3, copies: 6 };
    const versions = [
      { printingId: null, isLimited: false, players: 2, copies: 5 },
      { printingId: "jinx-foil", isLimited: false, players: 1, copies: 1 },
    ];
    const [header, anyVersion, foil] = demandCsv([{ ...counts, versions }], catalog, ",")
      .split("\n")
      .map((line) => line.split(";"));

    expect(header?.at(-1)).toBe("Players");
    expect([anyVersion?.[0], anyVersion?.[1], anyVersion?.[10], anyVersion?.at(-1)]).toEqual([
      "",
      "Jinx",
      "5",
      "2",
    ]);
    expect([foil?.[0], foil?.[10], foil?.at(-1)]).toEqual(["OGN-030", "1", "1"]);
  });
});
