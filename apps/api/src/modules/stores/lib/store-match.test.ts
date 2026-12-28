import { describe, expect, it } from "vitest";

import type { StoreRecord } from "./store-match.js";
import { matchStoreRecords } from "./store-match.js";

const noYield = () => Promise.resolve();

let nextId = 1;

function record(overrides: Partial<StoreRecord> & Pick<StoreRecord, "name">): StoreRecord {
  return {
    source: "playriftbound",
    sourceId: String(nextId++),
    storeId: null,
    address: null,
    city: null,
    country: null,
    latitude: null,
    longitude: null,
    website: null,
    email: null,
    ...overrides,
  };
}

const old = (overrides: Partial<StoreRecord> & Pick<StoreRecord, "name">) =>
  record({ source: "uvsgames", ...overrides });

const PILTOVER = { latitude: 52.37, longitude: 9.73 };
const NEXT_STREET = { latitude: 52.38, longitude: 9.75 };
const ZAUN = { latitude: 37.98, longitude: 23.72 };

async function matchedNames(left: StoreRecord[], right: StoreRecord[]) {
  const pairs = await matchStoreRecords(left, right, noYield);
  return pairs.map(([a, b]) => [a.name, b.name]);
}

describe("matchStoreRecords", () => {
  it("matches one address in two layouts, with another spelling and no coordinates", async () => {
    const pairs = await matchedNames(
      [old({ name: "HEXTECH HOBBIES GmbH", address: "35 Calenberger Esplanade\n30169 HANNOVER" })],
      [record({ name: "Hextech-Hobbies", address: "Calenberger Esplanade 35, 30169 Hannover" })],
    );
    expect(pairs).toEqual([["HEXTECH HOBBIES GmbH", "Hextech-Hobbies"]]);
  });

  it("matches the same name in the same town, where the store may have moved", async () => {
    const pairs = await matchedNames(
      [old({ name: "Bandle Cards", ...PILTOVER })],
      [record({ name: "Bandle Cards", ...NEXT_STREET })],
    );
    expect(pairs).toHaveLength(1);
  });

  it("does not match one name in two countries", async () => {
    const pairs = await matchedNames(
      [old({ name: "Game HQ", ...PILTOVER })],
      [record({ name: "Game HQ", ...ZAUN })],
    );
    expect(pairs).toEqual([]);
  });

  it("does not match two branches of a chain in the same town", async () => {
    const pairs = await matchedNames(
      [old({ name: "Hex & Company East", ...PILTOVER })],
      [record({ name: "Hex & Company West", ...NEXT_STREET })],
    );
    expect(pairs).toEqual([]);
  });

  it("matches each branch of a chain to itself", async () => {
    const pairs = await matchedNames(
      [
        old({ name: "Good Games Piltover", ...PILTOVER }),
        old({ name: "Good Games Zaun", ...ZAUN }),
      ],
      [
        record({ name: "Good Games - Zaun", ...ZAUN }),
        record({ name: "Good Games - Piltover", ...PILTOVER }),
      ],
    );
    expect(pairs).toEqual([
      ["Good Games Piltover", "Good Games - Piltover"],
      ["Good Games Zaun", "Good Games - Zaun"],
    ]);
  });

  it("does not match different stores at one address", async () => {
    const pairs = await matchedNames(
      [old({ name: "Shurima Comics", ...PILTOVER })],
      [record({ name: "Freljord Miniatures", ...PILTOVER })],
    );
    expect(pairs).toEqual([]);
  });

  it("matches a renamed store at one address by its website", async () => {
    const website = "https://shurima.example/riftbound";
    const right = record({ name: "Freljord Miniatures", ...PILTOVER, website });
    expect(
      await matchedNames(
        [old({ name: "Sun Disc", ...PILTOVER, website: "https://www.shurima.example/" })],
        [right],
      ),
    ).toHaveLength(1);
    expect(
      await matchedNames(
        [old({ name: "Sun Disc", ...PILTOVER, website: "https://facebook.com/sundisc" })],
        [{ ...right, website: "https://facebook.com/freljord" }],
      ),
    ).toEqual([]);
  });

  it("leaves two equally good candidates unmatched", async () => {
    const pairs = await matchedNames(
      [old({ name: "Bandle Cards", ...PILTOVER })],
      [
        record({ name: "Bandle Cards North", ...PILTOVER }),
        record({ name: "Bandle Cards South", ...PILTOVER }),
      ],
    );
    expect(pairs).toEqual([]);
  });

  it("joins a platform's double registration and still matches it", async () => {
    const twins = [
      record({ name: "Bandle Cards", ...PILTOVER }),
      record({ name: "Bandle Cards", ...PILTOVER }),
    ];
    const pairs = await matchedNames([old({ name: "Bandle Cards", ...PILTOVER })], twins);
    expect(pairs).toHaveLength(2);
  });

  it.each([
    [
      "another highway number",
      "4747 Highway 6, Piltover, TX 77459",
      "6302 Hwy 6, Piltover, TX 77459",
    ],
    [
      "another street and postal code",
      "5 High Street, London SE1 7AB",
      "88 Borough Road, London N1 7CD",
    ],
    [
      "the same unit number only",
      "10 Harbour Avenue Unit 4, Piltover",
      "95 Harbour Avenue Unit 4, Piltover",
    ],
  ])("does not take two branches for one address: %s", async (_label, address, other) => {
    const pairs = await matchedNames(
      [old({ name: "Hex & Company East", address, city: "Piltover", ...PILTOVER })],
      [record({ name: "Hex & Company West", address: other, city: "Piltover", ...NEXT_STREET })],
    );
    expect(pairs).toEqual([]);
  });

  it("never matches names without letters or digits", async () => {
    const pairs = await matchedNames(
      [old({ name: "★★★", ...PILTOVER })],
      [record({ name: "!!!", ...PILTOVER })],
    );
    expect(pairs).toEqual([]);
  });

  it("trusts the address over coordinates on another continent", async () => {
    const hall = (address: string) => ({ name: "Bilgewater Hall", address, city: "Houston" });
    const here = old({ ...hall("1632 Harbour Avenue, Houston, TX 77001"), ...ZAUN });
    const same = record({ ...hall("1632 HARBOUR AVE\nHOUSTON, TX 77001"), ...PILTOVER });
    const next = record({ ...hall("1999 HARBOUR AVE\nHOUSTON, TX 77001"), ...PILTOVER });
    expect(await matchedNames([here], [same])).toHaveLength(1);
    expect(await matchedNames([here], [next])).toEqual([]);
  });
});
