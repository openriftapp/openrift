import { beforeEach, describe, expect, it } from "vitest";

import { makeCandidatePrinting, resetIdCounter } from "@/test/factories";

import { confirmAddStep, startAddStep } from "./pair-add-steps";

beforeEach(() => {
  resetIdCounter();
});

const complete = () =>
  makeCandidatePrinting({
    shortCode: "RAD-T02",
    publicCode: "RAD-T02",
    setId: "RAD",
    rarity: "common",
    artist: "Kudos",
    language: "FR",
  });

const noArtist = (shortCode: string) =>
  makeCandidatePrinting({
    shortCode,
    publicCode: shortCode,
    setId: "RAD",
    rarity: "common",
    artist: null,
    language: "FR",
  });

describe("pair add steps", () => {
  it("submits at once when both sides are complete", () => {
    const front = complete();
    const back = { cardId: "gold", candidate: complete(), candidatePrintingIds: ["cp-b"] };

    const step = startAddStep(front, back);

    expect(step).toMatchObject({
      kind: "submit",
      candidate: front,
      secondSide: { cardId: "gold", candidatePrintingIds: ["cp-b"] },
    });
  });

  it("submits an existing face without asking about it", () => {
    expect(startAddStep(complete(), { faceId: "face-gold" })).toMatchObject({
      kind: "submit",
      secondSide: { faceId: "face-gold" },
    });
  });

  it("asks for side one, then side two, and keeps side one's answers", () => {
    const front = noArtist("RAD-T02");
    const back = { cardId: "gold", candidate: noArtist("RAD-T05"), candidatePrintingIds: [] };

    const first = startAddStep(front, back);
    expect(first).toMatchObject({ kind: "ask", pending: { stage: "first", missing: ["artist"] } });
    if (first.kind !== "ask") {
      throw new Error("expected a question");
    }

    const second = confirmAddStep(first.pending, { artist: "Front Artist" });
    expect(second).toMatchObject({
      kind: "ask",
      pending: { stage: "second", missing: ["artist"], firstOverrides: { artist: "Front Artist" } },
    });
    if (second.kind !== "ask") {
      throw new Error("expected a question");
    }

    expect(confirmAddStep(second.pending, { artist: "Back Artist" })).toMatchObject({
      kind: "submit",
      candidate: front,
      overrides: { artist: "Front Artist" },
      secondSide: { cardId: "gold", printingFields: { artist: "Back Artist" } },
    });
  });

  it("asks only about side two when side one is complete", () => {
    const back = { cardId: "gold", candidate: noArtist("RAD-T05"), candidatePrintingIds: [] };

    expect(startAddStep(complete(), back)).toMatchObject({
      kind: "ask",
      pending: { stage: "second", missing: ["artist"], firstOverrides: undefined },
    });
  });
});
