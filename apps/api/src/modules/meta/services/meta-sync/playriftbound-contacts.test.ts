import { createLogger } from "@openrift/shared/logger";
import { describe, expect, it } from "vitest";

import type { Repos } from "../../../../deps.js";
import type { PlayriftboundOrganizerContact } from "../../lib/playriftbound-catalog.js";
import { PlayriftboundBlockedError, PlayriftboundRefusedError } from "./playriftbound-client.js";
import { readOrganizerContacts } from "./playriftbound-contacts.js";
import type { PlayriftboundSyncDeps } from "./playriftbound-deps.js";

const NOW = new Date("2026-12-26T12:00:00Z");

function fake(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const written = new Map<string, PlayriftboundOrganizerContact>();
  const due = new Map<string, string>();
  const deps = {
    client: {
      blocked: false,
      requests: 0,
      query: (_name: string, variables: Record<string, unknown>) => {
        const id = String(variables.id);
        asked.push(id);
        const answer = answers[id];
        return answer instanceof Error
          ? Promise.reject(answer)
          : Promise.resolve({ organizerSummary: answer });
      },
    },
    repos: {
      playriftboundEvents: {
        organizersDueForContact: () => Promise.resolve(Object.keys(answers)),
        setOrganizerContact: (id: string, contact: PlayriftboundOrganizerContact, at: Date) => {
          written.set(id, contact);
          due.set(id, at.toISOString().slice(0, 10));
          return Promise.resolve();
        },
        deferOrganizerContact: (id: string, at: Date) => {
          due.set(id, at.toISOString().slice(0, 10));
          return Promise.resolve();
        },
      },
    } as unknown as Repos,
    log: createLogger("test"),
    now: () => NOW,
  } as unknown as PlayriftboundSyncDeps;
  return { deps, asked, written, due };
}

const RETRY_DAY = "2027-01-02";
const REFRESH_DAY = "2027-03-26";

describe("readOrganizerContacts", () => {
  it("stores each contact and reads it again after 90 days", async () => {
    const { deps, written, due } = fake({
      a: { id: "a", email: "a@shop.example" },
      b: { id: "b" },
    });
    const errors: string[] = [];

    expect(await readOrganizerContacts(deps, errors, () => true)).toEqual({ read: 2, block: null });
    expect(errors).toEqual([]);
    expect(written.get("a")?.email).toBe("a@shop.example");
    expect(written.get("b")?.email).toBeNull();
    expect([...due]).toEqual([
      ["a", REFRESH_DAY],
      ["b", REFRESH_DAY],
    ]);
  });

  it.each([
    ["a refusal", new PlayriftboundRefusedError("OrganizerSummary: INTERNAL_SERVER_ERROR")],
    ["an empty answer", null],
    ["another organizer's record", { id: "z", email: "z@shop.example" }],
    ["a failed request", new Error("HTTP 503")],
  ])("keeps the stored contact on %s and retries in a week", async (_label, answer) => {
    const { deps, written, due } = fake({ a: answer, b: { id: "b" } });
    const errors: string[] = [];

    expect(await readOrganizerContacts(deps, errors, () => true)).toEqual({ read: 1, block: null });
    expect(written.has("a")).toBe(false);
    expect(due.get("a")).toBe(RETRY_DAY);
    expect(errors).toHaveLength(1);
  });

  it("gives up after five failures in a row, and moves those five out of the way", async () => {
    const { deps, asked, due } = fake(
      Object.fromEntries(["a", "b", "c", "d", "e", "f"].map((id) => [id, null])),
    );

    await readOrganizerContacts(deps, [], () => true);
    expect(asked).toEqual(["a", "b", "c", "d", "e"]);
    expect([...due.keys()]).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("reports a block, asks for nothing more and leaves the organizer due", async () => {
    const block = new PlayriftboundBlockedError("https://source.invalid", "HTTP 403");
    const { deps, asked, due } = fake({ a: block, b: { id: "b" } });

    expect(await readOrganizerContacts(deps, [], () => true)).toEqual({ read: 0, block });
    expect(asked).toEqual(["a"]);
    expect(due.size).toBe(0);
  });

  it("stops at a refused query without reporting a block, and defers the organizer", async () => {
    const { deps, asked, due } = fake({
      a: new PlayriftboundRefusedError("OrganizerSummary: ValidationError", true),
      b: { id: "b" },
    });

    expect(await readOrganizerContacts(deps, [], () => true)).toEqual({ read: 0, block: null });
    expect(asked).toEqual(["a"]);
    expect(due.get("a")).toBe(RETRY_DAY);
  });

  it("stops when the run's budget is spent", async () => {
    const { deps, asked } = fake({ a: { id: "a" }, b: { id: "b" } });
    await readOrganizerContacts(deps, [], () => asked.length === 0);
    expect(asked).toEqual(["a"]);
  });
});
