import { describe, expect, it } from "vitest";

import { computeFilterCounts } from "./filters-counts.js";
import { emptyFilters, makeFilterPrinting } from "./filters-test-helpers.js";
import { filterCards } from "./filters.js";
import { testSearchContext } from "./test-factories.js";

describe("computeFilterCounts", () => {
  const sample = [
    makeFilterPrinting({
      printingId: "p1",
      cardId: "c1",
      language: "EN",
      rarity: "common",
      card: { slug: "c1", domains: ["fury"] },
    }),
    makeFilterPrinting({
      printingId: "p2",
      cardId: "c1",
      language: "DE",
      rarity: "common",
      card: { slug: "c1", domains: ["fury"] },
    }),
    makeFilterPrinting({
      printingId: "p3",
      cardId: "c2",
      language: "EN",
      rarity: "rare",
      card: { slug: "c2", domains: ["calm"] },
    }),
    makeFilterPrinting({
      printingId: "p4",
      cardId: "c3",
      language: "JA",
      rarity: "rare",
      card: { slug: "c3", domains: ["mind", "body"] },
    }),
  ];

  it("counts a double-sided printing once when both sides match", () => {
    const pairedSide = {
      faceId: "f9",
      cardId: "c9",
      cardName: "Gold",
      cardSlug: "gold",
      shortCode: "T09",
    };
    const pair = [
      makeFilterPrinting({ printingId: "p9", side: 1, cardId: "c8", rarity: "common", pairedSide }),
      makeFilterPrinting({ printingId: "p9", side: 2, cardId: "c9", rarity: "common", pairedSide }),
    ];
    const counts = computeFilterCounts([...sample, ...pair], emptyFilters(), {
      countBy: "printing",
    });
    expect(counts.rarities.get("common")).toBe(3);
  });

  it("counts printings per option when no filters are active", () => {
    const counts = computeFilterCounts(sample, emptyFilters(), { countBy: "printing" });
    expect(counts.languages.get("EN")).toBe(2);
    expect(counts.languages.get("DE")).toBe(1);
    expect(counts.languages.get("JA")).toBe(1);
    expect(counts.rarities.get("common")).toBe(2);
    expect(counts.rarities.get("rare")).toBe(2);
    expect(counts.domains.get("fury")).toBe(2);
    expect(counts.domains.get("mind")).toBe(1);
  });

  it("excludes the dim's own filter so multi-select still widens", () => {
    const counts = computeFilterCounts(sample, emptyFilters({ languages: ["EN"] }), {
      countBy: "printing",
    });
    expect(counts.languages.get("EN")).toBe(2);
    expect(counts.languages.get("DE")).toBe(1);
    expect(counts.languages.get("JA")).toBe(1);
  });

  it("narrows other dims based on the active filter", () => {
    const counts = computeFilterCounts(sample, emptyFilters({ languages: ["EN"] }), {
      countBy: "printing",
    });
    expect(counts.rarities.get("common")).toBe(1);
    expect(counts.rarities.get("rare")).toBe(1);
  });

  it("ignores both the include and exclude of the faceted dimension", () => {
    const counts = computeFilterCounts(sample, emptyFilters({ languagesExclude: ["EN"] }), {
      countBy: "printing",
    });
    expect(counts.languages.get("EN")).toBe(2);
    expect(counts.languages.get("DE")).toBe(1);
  });

  it("a dimension's exclude narrows other dimensions' counts", () => {
    const counts = computeFilterCounts(sample, emptyFilters({ languagesExclude: ["EN"] }), {
      countBy: "printing",
    });
    expect(counts.rarities.get("common")).toBe(1);
    expect(counts.rarities.get("rare")).toBe(1);
  });

  it("counts the standard flag over the matching subset", () => {
    const cards = [
      makeFilterPrinting({ printingId: "s1", cardId: "s1", rarity: "common", finish: "normal" }),
      makeFilterPrinting({ printingId: "s2", cardId: "s2", rarity: "common", finish: "foil" }),
    ];
    const counts = computeFilterCounts(cards, emptyFilters(), { countBy: "printing" });
    expect(counts.flags.standard).toBe(1);
  });

  it("returns 0 (missing) for options with no matches under current filters", () => {
    const counts = computeFilterCounts(sample, emptyFilters({ languages: ["DE"] }), {
      countBy: "printing",
    });
    expect(counts.rarities.get("common")).toBe(1);
    expect(counts.rarities.get("rare") ?? 0).toBe(0);
    expect(counts.domains.get("fury")).toBe(1);
    expect(counts.domains.get("calm") ?? 0).toBe(0);
  });

  it("counts unique cards (not printings) when countBy='card'", () => {
    const counts = computeFilterCounts(sample, emptyFilters(), { countBy: "card" });
    expect(counts.domains.get("fury")).toBe(1);
    expect(counts.rarities.get("common")).toBe(1);
    expect(counts.rarities.get("rare")).toBe(2);
  });

  it("counts each domain of a multi-domain card", () => {
    const counts = computeFilterCounts(sample, emptyFilters(), { countBy: "card" });
    expect(counts.domains.get("mind")).toBe(1);
    expect(counts.domains.get("body")).toBe(1);
  });

  describe("markers and channels", () => {
    const channelStore = {
      id: "ch1",
      slug: "store",
      label: "Store",
      description: null,
      kind: "event" as const,
      parentId: null,
      childrenLabel: null,
    };
    const channelEvent = {
      id: "ch2",
      slug: "event",
      label: "Event",
      description: null,
      kind: "event" as const,
      parentId: null,
      childrenLabel: null,
    };
    const markerChannelSample = [
      makeFilterPrinting({
        printingId: "p1",
        cardId: "c1",
        rarity: "common",
        markers: [{ id: "m1", slug: "promo", label: "Promo", description: null }],
        distributionChannels: [
          { channel: channelStore, distributionNote: null, ancestorLabels: [], ancestorSlugs: [] },
        ],
      }),
      makeFilterPrinting({
        printingId: "p2",
        cardId: "c2",
        rarity: "rare",
        markers: [
          { id: "m1", slug: "promo", label: "Promo", description: null },
          { id: "m2", slug: "top-8", label: "Top 8", description: null },
        ],
        distributionChannels: [
          { channel: channelEvent, distributionNote: null, ancestorLabels: [], ancestorSlugs: [] },
        ],
      }),
      makeFilterPrinting({
        printingId: "p3",
        cardId: "c3",
        rarity: "rare",
        markers: [],
        distributionChannels: [],
      }),
    ];

    it("counts printings per marker and per channel", () => {
      const counts = computeFilterCounts(markerChannelSample, emptyFilters(), {
        countBy: "printing",
      });
      expect(counts.markers.get("promo")).toBe(2);
      expect(counts.markers.get("top-8")).toBe(1);
      expect(counts.channels.get("store")).toBe(1);
      expect(counts.channels.get("event")).toBe(1);
    });

    it("excludes the marker dim's own filter so multi-select still widens", () => {
      const counts = computeFilterCounts(
        markerChannelSample,
        emptyFilters({ markerSlugs: ["top-8"] }),
        { countBy: "printing" },
      );
      expect(counts.markers.get("promo")).toBe(2);
      expect(counts.markers.get("top-8")).toBe(1);
    });

    it("narrows channels based on an active marker filter", () => {
      const counts = computeFilterCounts(
        markerChannelSample,
        emptyFilters({ markerSlugs: ["top-8"] }),
        { countBy: "printing" },
      );
      expect(counts.channels.get("event")).toBe(1);
      expect(counts.channels.get("store") ?? 0).toBe(0);
    });
  });

  describe("flags", () => {
    const flagSample = [
      makeFilterPrinting({
        printingId: "p-signed",
        cardId: "c-signed",
        isSigned: true,
        card: { slug: "c-signed", bans: [], errata: [] },
      }),
      makeFilterPrinting({
        printingId: "p-plain",
        cardId: "c-plain",
        isSigned: false,
        card: {
          slug: "c-plain",
          bans: [
            {
              formatId: "f1",
              formatName: "Standard",
              bannedAt: "2026-01-01",
              reason: "test",
            },
          ],
          errata: [
            {
              language: "EN",
              correctedRulesText: "x",
              correctedEffectText: null,
              source: "test",
              sourceUrl: null,
              effectiveDate: null,
            },
          ],
        },
      }),
      makeFilterPrinting({
        printingId: "p-promo",
        cardId: "c-promo",
        isSigned: false,
        images: [],
        markers: [{ id: "m1", slug: "promo-stamp", label: "Promo", description: null }],
        card: { slug: "c-promo", bans: [], errata: [] },
      }),
    ];

    it("counts flags at their primary-on state when the chip is null/true", () => {
      const counts = computeFilterCounts(flagSample, emptyFilters(), { countBy: "printing" });
      expect(counts.flags.signed).toBe(1);
      expect(counts.presence.markers.any).toBe(1);
      expect(counts.flags.banned).toBe(1);
      expect(counts.flags.errata).toBe(1);
      expect(counts.flags.noImage).toBe(1);
    });

    it("counts flags at their false state when the chip is in 'Not X' mode", () => {
      const counts = computeFilterCounts(flagSample, emptyFilters({ isSigned: false }), {
        countBy: "printing",
      });
      expect(counts.flags.signed).toBe(2);
    });

    it("counts the printings that have an image when noImage is in 'Not X' mode", () => {
      const counts = computeFilterCounts(flagSample, emptyFilters({ hasNoImage: false }), {
        countBy: "printing",
      });
      expect(counts.flags.noImage).toBe(2);
    });

    it("flag counts respect other active filters", () => {
      const counts = computeFilterCounts(flagSample, emptyFilters({ domains: ["calm"] }), {
        countBy: "printing",
      });
      expect(counts.flags.signed).toBe(0);
      expect(counts.presence.markers.any).toBe(0);
      expect(counts.flags.banned).toBe(0);
      expect(counts.flags.errata).toBe(0);
      expect(counts.flags.noImage).toBe(0);
    });
  });

  describe("tag group counts", () => {
    const groupOf = (tag: string) => (tag === "Piltover" || tag === "Zaun" ? "region" : "species");
    const groupSample = [
      makeFilterPrinting({
        printingId: "g1",
        cardId: "c1",
        card: { slug: "c1", tags: ["Piltover", "Zaun", "Yordle"] },
      }),
      makeFilterPrinting({
        printingId: "g2",
        cardId: "c1",
        card: { slug: "c1", tags: ["Piltover"] },
      }),
      makeFilterPrinting({
        printingId: "g3",
        cardId: "c3",
        card: { slug: "c3", tags: ["Yordle"] },
      }),
      makeFilterPrinting({ printingId: "g4", cardId: "c4", card: { slug: "c4", tags: [] } }),
    ];

    it("counts a match once per group even with several tags in it", () => {
      const counts = computeFilterCounts(groupSample, emptyFilters(), {
        countBy: "printing",
        tagGroup: groupOf,
      });
      expect(counts.tagGroups).toEqual(
        new Map([
          ["region", 2],
          ["species", 2],
        ]),
      );
    });

    it("counts distinct cards in card mode", () => {
      const counts = computeFilterCounts(groupSample, emptyFilters(), {
        countBy: "card",
        tagGroup: groupOf,
      });
      expect(counts.tagGroups?.get("region")).toBe(1);
      expect(counts.tagGroups?.get("species")).toBe(2);
    });

    it("ignores tag selections and respects other filters", () => {
      const counts = computeFilterCounts(
        groupSample,
        emptyFilters({ tags: ["Yordle"], presence: { tags: "any" }, sets: ["nope"] }),
        { countBy: "printing", tagGroup: groupOf },
      );
      expect(counts.tagGroups?.size).toBe(0);
      const widened = computeFilterCounts(
        groupSample,
        emptyFilters({ tags: ["Yordle"], presence: { tags: "none" } }),
        { countBy: "printing", tagGroup: groupOf },
      );
      expect(widened.tagGroups?.get("region")).toBe(2);
    });

    it("counts custom tag categories and skips slugs without one", () => {
      const counts = computeFilterCounts(groupSample, emptyFilters(), {
        countBy: "card",
        customTagAssignments: { c1: ["deck-a", "loose"], c3: ["deck-b"] },
        customTagGroup: (slug) => (slug.startsWith("deck-") ? "decks" : undefined),
      });
      expect(counts.customTagGroups).toEqual(new Map([["decks", 2]]));
    });

    it("leaves the group maps out when no resolver is passed", () => {
      const counts = computeFilterCounts(groupSample, emptyFilters(), { countBy: "printing" });
      expect(counts.tagGroups).toBeUndefined();
      expect(counts.customTagGroups).toBeUndefined();
    });
  });

  describe("presence counts", () => {
    const presenceSample = [
      makeFilterPrinting({
        printingId: "pm1",
        cardId: "cm1",
        markers: [{ id: "1", slug: "promo", label: "Promo", description: null }],
        card: { slug: "cm1", keywords: ["Shield"] },
      }),
      makeFilterPrinting({
        printingId: "pm2",
        cardId: "cm2",
        markers: [{ id: "2", slug: "top-8", label: "Top 8", description: null }],
        card: { slug: "cm2", keywords: [] },
      }),
      makeFilterPrinting({
        printingId: "pm3",
        cardId: "cm3",
        markers: [],
        card: { slug: "cm3", keywords: [] },
      }),
    ];

    it("partitions each dimension into any / none", () => {
      const counts = computeFilterCounts(presenceSample, emptyFilters(), { countBy: "printing" });
      expect(counts.presence.markers).toEqual({ any: 2, none: 1 });
      expect(counts.presence.keywords).toEqual({ any: 1, none: 2 });
    });

    it("ignores the dimension's own presence selection so counts still widen", () => {
      const counts = computeFilterCounts(
        presenceSample,
        emptyFilters({ presence: { markers: "none" } }),
        { countBy: "printing" },
      );
      expect(counts.presence.markers).toEqual({ any: 2, none: 1 });
    });

    it("ignores the dimension's own value selection when counting presence", () => {
      const counts = computeFilterCounts(presenceSample, emptyFilters({ markerSlugs: ["promo"] }), {
        countBy: "printing",
      });
      expect(counts.presence.markers).toEqual({ any: 2, none: 1 });
    });

    it("respects other active filters", () => {
      const counts = computeFilterCounts(
        presenceSample,
        emptyFilters({ presence: { keywords: "any" } }),
        { countBy: "printing" },
      );
      expect(counts.presence.markers).toEqual({ any: 1, none: 0 });
    });
  });

  describe("ranges", () => {
    const rangeSample = [
      makeFilterPrinting({
        printingId: "rp1",
        cardId: "rc1",
        rarity: "common",
        card: { slug: "rc1", energy: 1, might: 2, power: 3 },
      }),
      makeFilterPrinting({
        printingId: "rp2",
        cardId: "rc2",
        rarity: "rare",
        card: { slug: "rc2", energy: 5, might: 4, power: 7 },
      }),
      makeFilterPrinting({
        printingId: "rp3",
        cardId: "rc3",
        rarity: "rare",
        card: { slug: "rc3", energy: null, might: null, power: null },
      }),
    ];

    it("returns the full bounds when no filters narrow the set", () => {
      const counts = computeFilterCounts(rangeSample, emptyFilters(), { countBy: "printing" });
      expect(counts.ranges.energy).toEqual({ min: 1, max: 5, hasNullStat: true });
      expect(counts.ranges.might).toEqual({ min: 2, max: 4, hasNullStat: true });
      expect(counts.ranges.power).toEqual({ min: 3, max: 7, hasNullStat: true });
    });

    it("narrows bounds based on other active filters", () => {
      const counts = computeFilterCounts(rangeSample, emptyFilters({ rarities: ["common"] }), {
        countBy: "printing",
      });
      expect(counts.ranges.energy).toEqual({ min: 1, max: 1, hasNullStat: false });
      expect(counts.ranges.might).toEqual({ min: 2, max: 2, hasNullStat: false });
    });

    it("ignores its own filter so the slider can still drag outward", () => {
      const counts = computeFilterCounts(
        rangeSample,
        emptyFilters({ energy: { min: 1, max: 1 } }),
        { countBy: "printing" },
      );
      expect(counts.ranges.energy).toEqual({ min: 1, max: 5, hasNullStat: true });
    });

    it("returns 0..0 price bounds when no getPrice resolver is supplied", () => {
      const counts = computeFilterCounts(rangeSample, emptyFilters(), { countBy: "printing" });
      expect(counts.ranges.price).toEqual({ min: 0, max: 0 });
    });
  });

  describe("with a language filter and a search a hidden printing answers", () => {
    const card = { name: "Royal Guard" };
    const printings = [
      makeFilterPrinting({
        printingId: "en",
        cardId: "guard",
        language: "EN",
        rarity: "rare",
        card,
      }),
      makeFilterPrinting({
        printingId: "fr",
        cardId: "guard",
        language: "FR",
        rarity: "epic",
        shortCode: "OGN-210",
        printedName: "Garde royal",
        card,
      }),
      makeFilterPrinting({
        printingId: "scout",
        cardId: "scout",
        language: "EN",
        card: { name: "Scout" },
      }),
    ];

    it.each(["garde royal", "OGN-210"])("counts what the grid shows for %s", (search) => {
      const filters = emptyFilters({ search, languages: ["EN"] });
      const counts = computeFilterCounts(printings, filters, { countBy: "card" });
      const shown = filterCards(printings, filters, testSearchContext());

      expect(shown.map((printing) => printing.printingId)).toEqual(["en"]);
      expect(counts.rarities.get("rare")).toBe(1);
      expect(counts.rarities.get("epic")).toBeUndefined();
    });
  });
});
