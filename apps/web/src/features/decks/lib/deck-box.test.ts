import { deckCardKey } from "@openrift/shared/deck-cards";
import { labelMapOf } from "@openrift/shared/enum-label";
import { formatPrintingVariantLabelParts } from "@openrift/shared/printing-label";
import type { CopyResponse } from "@openrift/shared/types/api/collection";
import type { Printing } from "@openrift/shared/types/catalog";
import { beforeEach, describe, expect, it } from "vitest";

import type {
  DeckBoxCollection,
  DeckBoxCopy,
  DeckBoxInput,
  DeckBoxPlan,
} from "@/features/decks/lib/deck-box";
import {
  computeDeckBoxPlan,
  creditedPrintings,
  groupBoxSlotsBySet,
} from "@/features/decks/lib/deck-box";
import { resetIdCounter, stubCopy, stubDeckBuilderCard, stubPrinting } from "@/test/factories";

function missingSlots(plan: DeckBoxPlan): number {
  return plan.slots.filter((slot) => slot.state === "missing").length;
}

const BOX = "box-collection";
const BINDER = "binder-collection";
const SHOEBOX = "shoebox-collection";

const CONDITIONS = ["mint", "near-mint", "excellent", "good", "light-played", "played", "poor"];

const COLLECTIONS: DeckBoxCollection[] = [
  { id: BOX, name: "Deckbox 1", availableForDeckbuilding: true },
  { id: BINDER, name: "Binder A", availableForDeckbuilding: true },
  { id: SHOEBOX, name: "Shoebox", availableForDeckbuilding: true },
];

beforeEach(() => {
  resetIdCounter();
});

function inputFor({
  printings,
  copies,
  quantity = 1,
  cardId = "card-1",
  cardName = "Fire Dragon",
  preferredPrintingId = null,
  zone = "main",
  picks = {},
  otherDeckNeeds,
}: {
  printings: Printing[];
  copies: CopyResponse[];
  quantity?: number;
  cardId?: string;
  cardName?: string;
  preferredPrintingId?: string | null;
  zone?: string;
  picks?: Record<number, string>;
  otherDeckNeeds?: ReadonlyMap<string, number>;
}): DeckBoxInput {
  const card = stubDeckBuilderCard({
    cardId,
    cardName,
    quantity,
    preferredPrintingId,
    zone: zone as never,
  });
  return {
    cards: [card],
    copies,
    homeCollectionId: BOX,
    printingsByCardId: new Map([[cardId, printings]]),
    printingsById: Object.fromEntries(printings.map((printing) => [printing.printingId, printing])),
    collections: COLLECTIONS,
    otherDeckNeeds,
    languageOrder: ["EN", "DE"],
    conditionOrder: CONDITIONS,
    slotCopyIds: new Map(
      Object.entries(picks).map(([index, copyId]) => [`${deckCardKey(card)}:${index}`, copyId]),
    ),
  };
}

describe("computeDeckBoxPlan", () => {
  it("stands a copy already in the box up as a settled slot", () => {
    const printing = stubPrinting({ cardId: "card-1", shortCode: "OGS-005" });
    const copy = stubCopy({ printingId: printing.printingId, collectionId: BOX });
    const plan = computeDeckBoxPlan(inputFor({ printings: [printing], copies: [copy] }));
    expect(plan.neededTotal).toBe(1);
    expect(plan.inBoxTotal).toBe(1);
    expect(plan.slots.map((slot) => slot.state)).toEqual(["in-box"]);
    expect(plan.slots[0]?.copy?.copyId).toBe(copy.id);
    expect(missingSlots(plan)).toBe(0);
  });

  it("files a double-sided box copy under the deck's card when that card is side 2", () => {
    const bird = stubPrinting({ printingId: "pair", side: 1, cardId: "bird" });
    const gold = stubPrinting({ printingId: "pair", side: 2, cardId: "gold" });
    const copy = stubCopy({ printingId: "pair", collectionId: BOX });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [gold], copies: [copy], cardId: "gold", cardName: "Gold" }),
      printingsById: { pair: bird },
    });
    expect(plan.slots.map((slot) => slot.state)).toEqual(["in-box"]);
    expect(missingSlots(plan)).toBe(0);
  });

  it("names the collection each copy waits in", () => {
    const printing = stubPrinting({ cardId: "card-1", shortCode: "OGS-005" });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
          stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX }),
        ],
      }),
    );
    expect(plan.slots.map((slot) => slot.state)).toEqual(["available", "available"]);
    expect(plan.slots.map((slot) => slot.copy?.collectionName)).toEqual(["Binder A", "Shoebox"]);
    expect(plan.inBoxTotal).toBe(0);
    expect(missingSlots(plan)).toBe(0);
  });

  it("offers a real copy and a proxy of the same printing in the same collection", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const primary = stubCopy({ printingId: printing.printingId, collectionId: BINDER });
    const original = stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX });
    const proxy = stubCopy({ ...original, id: "0-proxy", isProxy: true });
    const plan = computeDeckBoxPlan(
      inputFor({ printings: [printing], copies: [primary, original, proxy] }),
    );

    expect(plan.slots[0]?.alternatives.map(({ copy }) => [copy.copyId, copy.isProxy])).toEqual([
      [original.id, false],
      [proxy.id, true],
    ]);
  });

  it("takes a real copy before a proxy from an earlier collection", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const proxy = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      isProxy: true,
    });
    const original = stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX });
    const plan = computeDeckBoxPlan(inputFor({ printings: [printing], copies: [proxy, original] }));

    expect(plan.slots[0]?.copy?.copyId).toBe(original.id);
  });

  it("lists slots in the deck's own card order, one per copy", () => {
    const first = stubPrinting({ cardId: "card-1", shortCode: "OGS-005" });
    const second = stubPrinting({ cardId: "card-2", shortCode: "OGS-001" });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [first], copies: [] }),
      cards: [
        stubDeckBuilderCard({ cardId: "card-1", cardName: "Fire Dragon", quantity: 2 }),
        stubDeckBuilderCard({ cardId: "card-2", cardName: "Ice Golem" }),
      ],
      printingsByCardId: new Map([
        ["card-1", [first]],
        ["card-2", [second]],
      ]),
      copies: [
        stubCopy({ printingId: first.printingId, collectionId: BINDER }),
        stubCopy({ printingId: first.printingId, collectionId: BINDER }),
        stubCopy({ printingId: second.printingId, collectionId: BINDER }),
      ],
    });
    expect(plan.slots.map((slot) => slot.copy?.shortCode)).toEqual([
      "OGS-005",
      "OGS-005",
      "OGS-001",
    ]);
    expect(plan.slots[0]?.cardKey).toBe(plan.slots[1]?.cardKey);
    expect(new Set(plan.slots.map((slot) => slot.key)).size).toBe(3);
  });

  it("splits a card's slots across the zones that call for it", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [printing], copies: [] }),
      cards: [
        stubDeckBuilderCard({ cardId: "card-1", quantity: 2, zone: "main" }),
        stubDeckBuilderCard({ cardId: "card-1", quantity: 1, zone: "sideboard" }),
      ],
      copies: [stubCopy({ printingId: printing.printingId, collectionId: BOX })],
    });
    expect(plan.neededTotal).toBe(3);
    expect(plan.slots.map((slot) => slot.state)).toEqual(["in-box", "missing", "missing"]);
    expect(new Set(plan.slots.map((slot) => slot.cardKey)).size).toBe(2);
  });

  it("prefers the deck's pinned printing, then the viewer's language", () => {
    const pinned = stubPrinting({ cardId: "card-1", shortCode: "OGS-005", language: "DE" });
    const english = stubPrinting({ cardId: "card-1", shortCode: "OGS-005b", language: "EN" });
    const german = stubPrinting({ cardId: "card-1", shortCode: "OGS-005c", language: "DE" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [pinned, english, german],
        preferredPrintingId: pinned.printingId,
        copies: [
          stubCopy({ printingId: german.printingId, collectionId: BINDER }),
          stubCopy({ printingId: english.printingId, collectionId: BINDER }),
          stubCopy({ printingId: pinned.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(plan.slots[0]?.copy?.printingId).toBe(pinned.printingId);
    expect(plan.slots[0]?.alternatives[0]?.copy.printingId).toBe(english.printingId);
  });

  it("plays the beaters: never a graded copy, worst condition first", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({
            printingId: printing.printingId,
            collectionId: BINDER,
            grader: "psa",
            grade: 9,
          }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, condition: "mint" }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, condition: "played" }),
        ],
      }),
    );
    const picked = plan.slots[0]?.copy;
    expect(picked?.condition).toBe("played");
    expect(picked?.grade).toBeNull();
    expect(plan.slots[0]?.alternatives.at(-1)?.copy.grade).toBe(9);
  });

  it("passes over a copy marked mint for one with no condition recorded", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, condition: "mint" }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(plan.slots[0]?.copy?.condition).toBeNull();
  });

  it("reports a lent-out copy as blocked rather than missing", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const copy = stubCopy({ printingId: printing.printingId, collectionId: BINDER, onLoan: true });
    const plan = computeDeckBoxPlan(inputFor({ printings: [printing], copies: [copy] }));
    expect(plan.slots).toHaveLength(1);
    expect(plan.slots[0]?.state).toBe("blocked");
    expect(plan.slots[0]?.reason).toBe("loan");
    expect(plan.slots[0]?.copy?.copyId).toBe(copy.id);
    expect(missingSlots(plan)).toBe(0);
  });

  it("treats a copy in the box but out on loan as a gap in the box", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [stubCopy({ printingId: printing.printingId, collectionId: BOX, onLoan: true })],
      }),
    );
    expect(plan.inBoxTotal).toBe(0);
    expect(plan.slots[0]?.state).toBe("blocked");
    expect(plan.slots[0]?.reason).toBe("loan");
  });

  it("reports a trade-reserved copy separately from a lent one", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, onLoan: true }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, reserved: true }),
        ],
      }),
    );
    expect(plan.slots.map((slot) => slot.reason)).toEqual(["loan", "trade"]);
  });

  it("never picks a group binder's copies", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX, groupId: "group-1" }),
        ],
      }),
    );
    expect(plan.slots.map((slot) => slot.state)).toEqual(["missing"]);
    expect(missingSlots(plan)).toBe(1);
  });

  it("counts copies it owns nowhere as missing", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(inputFor({ quantity: 3, printings: [printing], copies: [] }));
    expect(missingSlots(plan)).toBe(3);
    expect(plan.neededTotal).toBe(3);
    expect(plan.slots.map((slot) => slot.state)).toEqual(["missing", "missing", "missing"]);
  });

  it("leaves Overflow cards out of the box entirely", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        zone: "overflow",
        printings: [printing],
        copies: [stubCopy({ printingId: printing.printingId, collectionId: BINDER })],
      }),
    );
    expect(plan.neededTotal).toBe(0);
    expect(plan.slots).toEqual([]);
    expect(missingSlots(plan)).toBe(0);
  });

  it("honours a hand-picked copy over the ranking", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [worn, mint],
        picks: { 0: mint.id },
      }),
    );
    expect(plan.slots[0]?.copy?.copyId).toBe(mint.id);
  });

  it("falls back to the ranking when a hand-picked copy is gone", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [worn],
        picks: { 0: "a-copy-that-moved-away" },
      }),
    );
    expect(plan.slots[0]?.copy?.copyId).toBe(worn.id);
  });

  it("only asks for the copies the box is still short of", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 3,
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(plan.inBoxTotal).toBe(1);
    expect(plan.slots.map((slot) => slot.state)).toEqual(["in-box", "available", "available"]);
    expect(plan.slots[1]?.alternatives).toEqual([]);
  });

  it("offers copies that are the same choice as a single entry", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const shelf = [
      stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX }),
      stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX }),
      stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX }),
    ];
    const plan = computeDeckBoxPlan(inputFor({ printings: [printing], copies: [worn, ...shelf] }));
    expect(plan.slots[0]?.copy?.copyId).toBe(worn.id);
    expect(plan.slots[0]?.alternatives).toHaveLength(1);
    expect(plan.slots[0]?.alternatives[0]?.count).toBe(3);
    expect(plan.slots[0]?.alternatives[0]?.copy.copyId).toBe(shelf[0]?.id);
  });

  it("keeps copies apart when a mark tells them apart", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const other = stubPrinting({ cardId: "card-1", shortCode: "OGS-005b" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing, other],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, condition: "played" }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER, condition: "good" }),
          stubCopy({ printingId: printing.printingId, collectionId: SHOEBOX, condition: "good" }),
          stubCopy({ printingId: other.printingId, collectionId: BINDER, condition: "good" }),
        ],
      }),
    );
    expect(plan.slots[0]?.alternatives).toHaveLength(3);
    expect(plan.slots[0]?.alternatives.map((entry) => entry.count)).toEqual([1, 1, 1]);
  });

  it("doesn't offer a swap for a copy the slot already holds the like of", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(plan.slots[0]?.state).toBe("available");
    expect(plan.slots[0]?.alternatives).toEqual([]);
  });

  it("never offers a slot the copy another slot of the same card holds", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const good = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "good",
    });
    const plan = computeDeckBoxPlan(
      inputFor({ quantity: 2, printings: [printing], copies: [worn, good] }),
    );
    expect(plan.slots.map((slot) => slot.copy?.copyId)).toEqual([worn.id, good.id]);
    expect(plan.slots.flatMap((slot) => slot.alternatives)).toEqual([]);
  });

  it("takes a hand-picked copy alongside the best of the rest", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const good = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "good",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [printing],
        copies: [worn, good, mint],
        picks: { 1: mint.id },
      }),
    );
    expect(plan.slots.map((slot) => slot.copy?.copyId)).toEqual([worn.id, mint.id]);
  });

  it("keeps a hand-picked copy once another copy of the card is in the box", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const good = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "good",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "mint",
    });
    const boxed = stubCopy({
      printingId: printing.printingId,
      collectionId: BOX,
      condition: "good",
    });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 3,
        printings: [printing],
        copies: [worn, good, mint, boxed],
        picks: { 2: mint.id },
      }),
    );
    expect(plan.slots.map((slot) => slot.state)).toEqual(["in-box", "available", "available"]);
    expect(plan.slots.map((slot) => slot.copy?.copyId)).toEqual([boxed.id, worn.id, mint.id]);
  });

  it("ignores a box holding more copies than the deck runs", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
        ],
      }),
    );
    expect(plan.inBoxTotal).toBe(1);
    expect(plan.slots.map((slot) => slot.state)).toEqual(["in-box"]);
  });

  it("returns an empty plan for a deck with no cards", () => {
    const plan = computeDeckBoxPlan({
      cards: [],
      copies: [],
      homeCollectionId: BOX,
      printingsByCardId: new Map(),
      printingsById: {},
      collections: COLLECTIONS,
      languageOrder: ["EN"],
      conditionOrder: CONDITIONS,
    });
    expect(plan).toEqual({
      neededTotal: 0,
      inBoxTotal: 0,
      slots: [],
      extras: [],
      extraCount: 0,
      siblingPrintingsByCardId: new Map(),
    });
  });
});

describe("creditedPrintings", () => {
  const bird = stubPrinting({ printingId: "pair", side: 1, cardId: "bird" });
  const gold = stubPrinting({ printingId: "pair", side: 2, cardId: "gold" });
  const goldSolo = stubPrinting({ printingId: "gold-solo", side: 1, cardId: "gold" });
  const printingsByCardId = new Map([
    ["bird", [bird]],
    ["gold", [gold, goldSolo]],
  ]);
  const birdCard = stubDeckBuilderCard({ cardId: "bird" });
  const goldCard = stubDeckBuilderCard({ cardId: "gold" });

  it("drops a side-2 printing whose side-1 card is also in the deck", () => {
    expect(creditedPrintings([birdCard, goldCard], "gold", printingsByCardId)).toEqual([goldSolo]);
  });

  it("keeps a side-2 printing when its side-1 card is not in the deck", () => {
    expect(creditedPrintings([goldCard], "gold", printingsByCardId)).toEqual([gold, goldSolo]);
  });

  it("keeps the side-1 card's own printing", () => {
    expect(creditedPrintings([birdCard, goldCard], "bird", printingsByCardId)).toEqual([bird]);
  });

  it("ignores a side-1 card parked in Overflow", () => {
    const parked = stubDeckBuilderCard({ cardId: "bird", zone: "overflow" as never });
    expect(creditedPrintings([parked, goldCard], "gold", printingsByCardId)).toEqual([
      gold,
      goldSolo,
    ]);
  });

  it("matches the plan: a copy of a kept printing fills the side-2 card's slot", () => {
    const copy = stubCopy({ printingId: "gold-solo", collectionId: BOX });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [], copies: [copy] }),
      cards: [birdCard, goldCard],
      printingsByCardId,
      printingsById: { pair: bird, "gold-solo": goldSolo },
    });
    const goldSlots = plan.slots.filter((slot) => slot.cardId === "gold");
    expect(goldSlots.map((slot) => slot.state)).toEqual(["in-box"]);
  });
});

describe("computeDeckBoxPlan rows", () => {
  it("keeps a ticked copy in the row that was ticked", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const good = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "good",
    });
    const ticked = stubCopy({
      printingId: printing.printingId,
      collectionId: BOX,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 3,
        printings: [printing],
        copies: [worn, good, ticked],
        picks: { 0: worn.id, 1: good.id, 2: ticked.id },
      }),
    );
    expect(plan.slots.map((slot) => slot.copy?.copyId)).toEqual([worn.id, good.id, ticked.id]);
    expect(plan.slots.map((slot) => slot.state)).toEqual(["available", "available", "in-box"]);
  });

  it("keeps an unticked copy in its row", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const unticked = stubCopy({ printingId: printing.printingId, collectionId: BINDER });
    const kept = stubCopy({ printingId: printing.printingId, collectionId: BOX });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [printing],
        copies: [unticked, kept],
        picks: { 0: unticked.id, 1: kept.id },
      }),
    );
    expect(plan.slots.map((slot) => slot.state)).toEqual(["available", "in-box"]);
  });

  it("swaps only the row a copy was picked for", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const good = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "good",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [printing],
        copies: [worn, good, mint],
        picks: { 0: mint.id, 1: good.id },
      }),
    );
    expect(plan.slots.map((slot) => slot.copy?.copyId)).toEqual([mint.id, good.id]);
  });
});

describe("computeDeckBoxPlan collections", () => {
  it("takes copies from collections in sidebar order", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [printing], copies: [worn, mint] }),
      collections: [COLLECTIONS[0], COLLECTIONS[2], COLLECTIONS[1]].filter((c) => c !== undefined),
    });
    expect(plan.slots[0]?.copy?.copyId).toBe(mint.id);
  });

  it("offers copies from collections kept out of deckbuilding last", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const traded = stubCopy({
      printingId: printing.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: SHOEBOX,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [printing], copies: [traded, mint] }),
      collections: COLLECTIONS.map((collection) =>
        collection.id === BINDER ? { ...collection, availableForDeckbuilding: false } : collection,
      ),
    });
    expect(plan.slots[0]?.copy?.copyId).toBe(mint.id);
    expect(plan.slots[0]?.alternatives.map((entry) => entry.copy.copyId)).toEqual([traded.id]);
  });

  it("still prefers the deck's pinned printing over an earlier collection", () => {
    const plain = stubPrinting({ cardId: "card-1" });
    const pinned = stubPrinting({ cardId: "card-1", shortCode: "OGS-005b" });
    const wanted = stubCopy({ printingId: pinned.printingId, collectionId: SHOEBOX });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [plain, pinned],
        preferredPrintingId: pinned.printingId,
        copies: [stubCopy({ printingId: plain.printingId, collectionId: BINDER }), wanted],
      }),
    );
    expect(plan.slots[0]?.copy?.copyId).toBe(wanted.id);
  });
});

describe("computeDeckBoxPlan finish", () => {
  it("builds the deck from the plain copies and sweeps the foil", () => {
    const plain = stubPrinting({ cardId: "card-1", finish: "normal" });
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const first = stubCopy({ printingId: plain.printingId, collectionId: BOX });
    const second = stubCopy({ printingId: plain.printingId, collectionId: BOX });
    const shiny = stubCopy({ printingId: foil.printingId, collectionId: BOX });
    const plan = computeDeckBoxPlan(
      inputFor({ quantity: 2, printings: [plain, foil], copies: [shiny, first, second] }),
    );
    expect(plan.slots.map((slot) => slot.copy?.copyId)).toEqual([first.id, second.id]);
    expect(plan.extras[0]?.copies.map((copy) => copy.copyId)).toEqual([shiny.id]);
  });

  it("prefers the plain copy over a foil in better condition", () => {
    const plain = stubPrinting({ cardId: "card-1", finish: "normal" });
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const worn = stubCopy({
      printingId: plain.printingId,
      collectionId: BINDER,
      condition: "played",
    });
    const mint = stubCopy({ printingId: foil.printingId, collectionId: BINDER, condition: "mint" });
    const plan = computeDeckBoxPlan(inputFor({ printings: [plain, foil], copies: [mint, worn] }));
    expect(plan.slots[0]?.copy?.copyId).toBe(worn.id);
  });

  it("passes a foil over for a metal one only once no plainer copy is left", () => {
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const metal = stubPrinting({ cardId: "card-1", finish: "metal" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [foil, metal],
        copies: [
          stubCopy({ printingId: metal.printingId, collectionId: BINDER }),
          stubCopy({ printingId: foil.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(plan.slots[0]?.copy?.printingId).toBe(foil.printingId);
    expect(plan.slots[0]?.alternatives[0]?.copy.printingId).toBe(metal.printingId);
  });

  it("still honours the deck's pinned printing when it is the premium one", () => {
    const plain = stubPrinting({ cardId: "card-1", finish: "normal" });
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const shiny = stubCopy({ printingId: foil.printingId, collectionId: BINDER });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [plain, foil],
        preferredPrintingId: foil.printingId,
        copies: [stubCopy({ printingId: plain.printingId, collectionId: BINDER }), shiny],
      }),
    );
    expect(plan.slots[0]?.copy?.copyId).toBe(shiny.id);
  });
});

describe("computeDeckBoxPlan settled slots", () => {
  it("offers the box's spare copies as a swap for a settled row", () => {
    const plain = stubPrinting({ cardId: "card-1", finish: "normal" });
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const kept = stubCopy({ printingId: plain.printingId, collectionId: BOX });
    const shiny = stubCopy({ printingId: foil.printingId, collectionId: BOX });
    const plan = computeDeckBoxPlan(inputFor({ printings: [plain, foil], copies: [kept, shiny] }));
    expect(plan.slots[0]?.state).toBe("in-box");
    expect(plan.slots[0]?.copy?.copyId).toBe(kept.id);
    expect(plan.slots[0]?.alternatives.map((entry) => entry.copy.copyId)).toEqual([shiny.id]);
  });

  it("offers a settled row nothing when the box holds no copy to spare", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [stubCopy({ printingId: printing.printingId, collectionId: BOX })],
      }),
    );
    expect(plan.slots[0]?.alternatives).toEqual([]);
  });

  it("keeps another deck's copy in a shared box out of the swap list", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
        ],
        otherDeckNeeds: new Map([["card-1", 1]]),
      }),
    );
    expect(plan.slots[0]?.alternatives).toEqual([]);
  });

  it("hands the deck a hand-picked copy and sweeps the one it displaces", () => {
    const plain = stubPrinting({ cardId: "card-1", finish: "normal" });
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const kept = stubCopy({ printingId: plain.printingId, collectionId: BOX });
    const shiny = stubCopy({ printingId: foil.printingId, collectionId: BOX });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [plain, foil],
        copies: [kept, shiny],
        picks: { 0: shiny.id },
      }),
    );
    expect(plan.slots[0]?.copy?.copyId).toBe(shiny.id);
    expect(plan.extras[0]?.copies.map((copy) => copy.copyId)).toEqual([kept.id]);
  });
});

describe("computeDeckBoxPlan extras", () => {
  it("reports a card in the box that the deck doesn't run", () => {
    const deckPrinting = stubPrinting({ cardId: "card-1" });
    const strayPrinting = stubPrinting({ cardId: "card-2", card: { name: "Ice Golem" } });
    const stray = stubCopy({ printingId: strayPrinting.printingId, collectionId: BOX });
    const plan = computeDeckBoxPlan({
      ...inputFor({
        printings: [deckPrinting],
        copies: [stubCopy({ printingId: deckPrinting.printingId, collectionId: BOX }), stray],
      }),
      printingsById: {
        [deckPrinting.printingId]: deckPrinting,
        [strayPrinting.printingId]: strayPrinting,
      },
    });
    expect(plan.extraCount).toBe(1);
    expect(plan.extras).toEqual([
      {
        card: expect.objectContaining({ cardId: "card-2", name: "Ice Golem" }),
        copies: [expect.objectContaining({ copyId: stray.id })],
      },
    ]);
  });

  it("reports copies past what the deck needs, offering the nicest ones", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const worn = stubCopy({
      printingId: printing.printingId,
      collectionId: BOX,
      condition: "played",
    });
    const mint = stubCopy({
      printingId: printing.printingId,
      collectionId: BOX,
      condition: "mint",
    });
    const plan = computeDeckBoxPlan(inputFor({ printings: [printing], copies: [worn, mint] }));
    expect(plan.slots[0]?.copy?.copyId).toBe(worn.id);
    expect(plan.extras[0]?.copies.map((copy) => copy.copyId)).toEqual([mint.id]);
  });

  it("leaves a second deck's cards in a shared box alone", () => {
    const printing = stubPrinting({ cardId: "card-1" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
        ],
        otherDeckNeeds: new Map([["card-1", 1]]),
      }),
    );
    expect(plan.extras).toEqual([]);
  });

  it("never sweeps a lent-out copy, which isn't in the box to begin with", () => {
    const deckPrinting = stubPrinting({ cardId: "card-1" });
    const strayPrinting = stubPrinting({ cardId: "card-2" });
    const plan = computeDeckBoxPlan({
      ...inputFor({
        printings: [deckPrinting],
        copies: [
          stubCopy({ printingId: strayPrinting.printingId, collectionId: BOX, onLoan: true }),
        ],
      }),
      printingsById: {
        [deckPrinting.printingId]: deckPrinting,
        [strayPrinting.printingId]: strayPrinting,
      },
    });
    expect(plan.extras).toEqual([]);
    expect(plan.extraCount).toBe(0);
  });
});

describe("computeDeckBoxPlan sibling printings", () => {
  const VARIANT_LABELS = {
    artVariants: labelMapOf({}),
    finishes: labelMapOf({ foil: "Foil" }),
    cardSizes: labelMapOf({}),
  };

  function labelFor(plan: DeckBoxPlan, cardId: string) {
    const copy = plan.slots.find((slot) => slot.cardId === cardId)?.copy;
    const siblings = plan.siblingPrintingsByCardId.get(cardId) ?? [];
    return formatPrintingVariantLabelParts(copy as DeckBoxCopy, siblings, VARIANT_LABELS);
  }

  it("gathers one printing when every copy of a card is that printing", () => {
    const printing = stubPrinting({ cardId: "card-1", language: "EN" });
    const plan = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [printing],
        copies: [
          stubCopy({ printingId: printing.printingId, collectionId: BOX }),
          stubCopy({ printingId: printing.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(plan.siblingPrintingsByCardId.get("card-1")).toEqual([printing]);
    expect(labelFor(plan, "card-1")).toEqual({
      language: null,
      rest: [],
      code: printing.shortCode,
      paired: false,
    });
  });

  it("gathers both printings when a card's copies span two languages", () => {
    const french = stubPrinting({ cardId: "card-1", language: "FR" });
    const german = stubPrinting({ cardId: "card-1", language: "DE" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [french, german],
        copies: [
          stubCopy({ printingId: french.printingId, collectionId: BINDER }),
          stubCopy({ printingId: german.printingId, collectionId: SHOEBOX }),
        ],
      }),
    );
    expect(plan.siblingPrintingsByCardId.get("card-1")).toEqual([french, german]);
    expect(labelFor(plan, "card-1").language).toBe("FR");
  });

  it("counts a blocked copy's printing, since the box lists it too", () => {
    const english = stubPrinting({ cardId: "card-1", language: "EN" });
    const german = stubPrinting({ cardId: "card-1", language: "DE" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [english, german],
        copies: [
          stubCopy({ printingId: english.printingId, collectionId: BOX }),
          stubCopy({ printingId: german.printingId, collectionId: BINDER, onLoan: true }),
        ],
      }),
    );
    expect(plan.siblingPrintingsByCardId.get("card-1")).toEqual([english, german]);
  });

  it("keeps a foil unnamed where it is the only copy, and named beside a plain one", () => {
    const foil = stubPrinting({ cardId: "card-1", finish: "foil" });
    const plain = stubPrinting({ cardId: "card-1", finish: "normal" });
    const alone = computeDeckBoxPlan(
      inputFor({
        printings: [foil, plain],
        copies: [stubCopy({ printingId: foil.printingId, collectionId: BINDER })],
      }),
    );
    expect(labelFor(alone, "card-1").rest).toEqual([]);

    const beside = computeDeckBoxPlan(
      inputFor({
        quantity: 2,
        printings: [foil, plain],
        copies: [
          stubCopy({ printingId: foil.printingId, collectionId: BINDER }),
          stubCopy({ printingId: plain.printingId, collectionId: BINDER }),
        ],
      }),
    );
    expect(beside.siblingPrintingsByCardId.get("card-1")).toEqual([foil, plain]);
  });

  it("scopes siblings to each card", () => {
    const french = stubPrinting({ cardId: "card-1", language: "FR" });
    const german = stubPrinting({ cardId: "card-1", language: "DE" });
    const plain = stubPrinting({ cardId: "card-2", language: "EN" });
    const plan = computeDeckBoxPlan({
      ...inputFor({ printings: [french, german], copies: [] }),
      cards: [
        stubDeckBuilderCard({ cardId: "card-1", cardName: "Fire Dragon" }),
        stubDeckBuilderCard({ cardId: "card-2", cardName: "Ice Golem" }),
      ],
      printingsByCardId: new Map([
        ["card-1", [french, german]],
        ["card-2", [plain]],
      ]),
      printingsById: Object.fromEntries(
        [french, german, plain].map((printing) => [printing.printingId, printing]),
      ),
      copies: [
        stubCopy({ printingId: french.printingId, collectionId: BINDER }),
        stubCopy({ printingId: german.printingId, collectionId: BINDER }),
        stubCopy({ printingId: plain.printingId, collectionId: BINDER }),
      ],
    });
    expect(plan.siblingPrintingsByCardId.get("card-2")).toEqual([plain]);
    expect(labelFor(plan, "card-1").language).toBe("DE");
    expect(labelFor(plan, "card-2").language).toBeNull();
  });

  it("gathers the printings of a card the deck doesn't run", () => {
    const deckPrinting = stubPrinting({ cardId: "card-1", language: "EN" });
    const strayEnglish = stubPrinting({ cardId: "card-2", language: "EN" });
    const strayGerman = stubPrinting({ cardId: "card-2", language: "DE" });
    const plan = computeDeckBoxPlan({
      ...inputFor({
        printings: [deckPrinting],
        copies: [
          stubCopy({ printingId: strayEnglish.printingId, collectionId: BOX }),
          stubCopy({ printingId: strayGerman.printingId, collectionId: BOX }),
        ],
      }),
      printingsById: Object.fromEntries(
        [deckPrinting, strayEnglish, strayGerman].map((printing) => [
          printing.printingId,
          printing,
        ]),
      ),
    });
    expect(plan.extraCount).toBe(2);
    expect(plan.siblingPrintingsByCardId.get("card-2")).toEqual([strayEnglish, strayGerman]);
  });
});

describe("groupBoxSlotsBySet", () => {
  const SETS = [
    { id: "origins", name: "Origins" },
    { id: "spiritforged", name: "Spiritforged" },
  ];

  function slotsAcrossSets() {
    const origins = stubPrinting({ cardId: "card-1", setId: "origins", shortCode: "OGN-001" });
    const forged = stubPrinting({ cardId: "card-1", setId: "spiritforged", shortCode: "SFD-001" });
    const plan = computeDeckBoxPlan(
      inputFor({
        printings: [origins, forged],
        copies: [
          stubCopy({ printingId: forged.printingId, collectionId: BOX }),
          stubCopy({ printingId: origins.printingId, collectionId: BOX }),
        ],
        quantity: 3,
      }),
    );
    return plan.slots.map((slot) => ({ slot }));
  }

  it("groups slots by their copy's set in catalogue order, copyless slots last", () => {
    const groups = groupBoxSlotsBySet(slotsAcrossSets(), SETS, "asc");
    expect(groups.map((group) => [group.set?.name ?? null, group.entries.length])).toEqual([
      ["Origins", 1],
      ["Spiritforged", 1],
      [null, 1],
    ]);
  });

  it("reverses the whole order for descending", () => {
    const groups = groupBoxSlotsBySet(slotsAcrossSets(), SETS, "desc");
    expect(groups.map((group) => group.key)).toEqual([
      "set-none",
      "set-spiritforged",
      "set-origins",
    ]);
  });

  it("appends a set missing from the order after the known ones", () => {
    const groups = groupBoxSlotsBySet(
      slotsAcrossSets(),
      [{ id: "spiritforged", name: "Spiritforged" }],
      "asc",
    );
    expect(groups.map((group) => group.key)).toEqual([
      "set-spiritforged",
      "set-origins",
      "set-none",
    ]);
  });
});
