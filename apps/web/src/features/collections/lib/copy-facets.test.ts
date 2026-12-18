import { describe, expect, it } from "vitest";

import type { CopyFacets } from "@/features/collections/lib/copy-facets";
import {
  availableCopyFilters,
  copyFacetsActive,
  matchesCopyFacets,
  narrowStacks,
  personalCopiesByPrinting,
} from "@/features/collections/lib/copy-facets";
import type { StackedEntry } from "@/features/collections/lib/stacked-entry";
import { stubCopy, stubPrinting } from "@/test/factories";

const NONE: CopyFacets = { conditions: [], altered: null, proxy: null, graded: null };

const nearMint = stubCopy({ id: "nm", condition: "near-mint" });
const alteredPlayed = stubCopy({ id: "pl", condition: "played", isAltered: true });
const graded = stubCopy({ id: "psa", grader: "psa", grade: 9 });

describe("copyFacetsActive", () => {
  it("is off with nothing chosen", () => {
    expect(copyFacetsActive(NONE)).toBe(false);
  });

  it("is on with a flag set to false", () => {
    expect(copyFacetsActive({ ...NONE, altered: false })).toBe(true);
  });
});

describe("matchesCopyFacets", () => {
  it("matches every copy with nothing chosen", () => {
    expect([nearMint, alteredPlayed, graded].every((copy) => matchesCopyFacets(copy, NONE))).toBe(
      true,
    );
  });

  it("keeps a graded copy out of a condition filter", () => {
    const facets = { ...NONE, conditions: ["near-mint", "played"] };
    expect(matchesCopyFacets(nearMint, facets)).toBe(true);
    expect(matchesCopyFacets(graded, facets)).toBe(false);
  });

  it("reads the altered and graded flags both ways", () => {
    expect(matchesCopyFacets(alteredPlayed, { ...NONE, altered: true })).toBe(true);
    expect(matchesCopyFacets(alteredPlayed, { ...NONE, altered: false })).toBe(false);
    expect(matchesCopyFacets(graded, { ...NONE, graded: true })).toBe(true);
    expect(matchesCopyFacets(nearMint, { ...NONE, graded: false })).toBe(true);
  });

  it("filters proxy copies and exposes the filter only when a proxy exists", () => {
    const proxy = { ...nearMint, isProxy: true };
    expect(matchesCopyFacets(proxy, { ...NONE, proxy: true })).toBe(true);
    expect(matchesCopyFacets(nearMint, { ...NONE, proxy: true })).toBe(false);
    expect(matchesCopyFacets(proxy, { ...NONE, proxy: false })).toBe(false);
    expect(availableCopyFilters([proxy], []).hasProxy).toBe(true);
    expect(availableCopyFilters([nearMint], []).hasProxy).toBe(false);
  });

  it("needs one copy to pass every facet", () => {
    expect(
      matchesCopyFacets(alteredPlayed, { ...NONE, conditions: ["played"], altered: false }),
    ).toBe(false);
  });
});

describe("availableCopyFilters", () => {
  it("lists the held conditions in the given order", () => {
    expect(
      availableCopyFilters([alteredPlayed, nearMint, graded], ["mint", "near-mint", "played"]),
    ).toEqual({
      conditions: ["near-mint", "played"],
      hasAltered: true,
      hasProxy: false,
      hasGraded: true,
    });
  });

  it("finds nothing in an empty collection", () => {
    expect(availableCopyFilters([], ["mint"])).toEqual({
      conditions: [],
      hasAltered: false,
      hasProxy: false,
      hasGraded: false,
    });
  });
});

describe("narrowStacks", () => {
  const copyById = new Map([nearMint, alteredPlayed, graded].map((copy) => [copy.id, copy]));
  const kept: StackedEntry = {
    printingId: "p1",
    printing: stubPrinting({ printingId: "p1" }),
    copyIds: ["nm", "pl"],
  };
  const dropped: StackedEntry = {
    printingId: "p2",
    printing: stubPrinting({ printingId: "p2" }),
    copyIds: ["psa"],
  };

  it("keeps only the matching copies and drops emptied stacks", () => {
    const narrowed = narrowStacks(
      [kept, dropped],
      copyById,
      (copy) => !copy.isAltered && copy.grader === null,
    );
    expect(narrowed.map((stack) => stack.copyIds)).toEqual([["nm"]]);
  });

  it("returns an untouched stack as the same object", () => {
    const [stack] = narrowStacks([kept], copyById, () => true);
    expect(stack).toBe(kept);
  });

  it("drops a copy it cannot find", () => {
    const orphan: StackedEntry = { ...kept, copyIds: ["gone"] };
    expect(narrowStacks([orphan], copyById, () => true)).toEqual([]);
  });
});

describe("personalCopiesByPrinting", () => {
  it("groups personal copies by printing and leaves group copies out", () => {
    const own = stubCopy({ id: "own", printingId: "p1" });
    const box = stubCopy({ id: "box", printingId: "p1", groupId: "group-1" });
    const other = stubCopy({ id: "other", printingId: "p2" });
    expect(personalCopiesByPrinting([own, box, other])).toEqual(
      new Map([
        ["p1", [own]],
        ["p2", [other]],
      ]),
    );
  });
});
