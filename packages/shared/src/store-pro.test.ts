import { describe, expect, it } from "vitest";

import { storeProOf, trialLastDay } from "./store-pro.js";

const store = { startsOn: "2027-03-01", managedSince: "2026-12-28", paidUntil: null };

describe("trialLastDay", () => {
  it("gives three full months, and copes with shorter ones", () => {
    expect(trialLastDay("2027-03-01")).toBe("2027-05-31");
    expect(trialLastDay("2027-11-30")).toBe("2028-02-28");
    expect(trialLastDay("2027-01-31")).toBe("2027-04-29");
  });
});

describe("storeProOf", () => {
  it("locks nobody out before the start, or without a usable one", () => {
    for (const startsOn of [
      null,
      "",
      "soon",
      "2027-13-45",
      "2027-02-20 ",
      "2026-02-30",
      "2027-03-01",
    ]) {
      expect(storeProOf({ ...store, startsOn, today: "2027-02-28" }).status).toBe("not-started");
    }
  });

  it("counts the trial from the start, or from the day the store came later", () => {
    expect(storeProOf({ ...store, today: "2027-05-31" })).toEqual({
      status: "trial",
      lastDay: "2027-05-31",
    });
    expect(storeProOf({ ...store, today: "2027-06-01" }).status).toBe("free");
    const late = { ...store, managedSince: "2027-05-10" };
    expect(storeProOf({ ...late, today: "2027-06-01" })).toEqual({
      status: "trial",
      lastDay: "2027-08-09",
    });
  });

  it("lasts through the last paid day, and never shortens the trial", () => {
    const paid = { ...store, paidUntil: "2027-07-15" };
    expect(storeProOf({ ...paid, today: "2027-07-15" })).toEqual({
      status: "paid",
      lastDay: "2027-07-15",
    });
    expect(storeProOf({ ...paid, today: "2027-07-16" }).status).toBe("free");
    expect(storeProOf({ ...store, paidUntil: "2027-04-01", today: "2027-04-01" })).toEqual({
      status: "trial",
      lastDay: "2027-05-31",
    });
  });
});
