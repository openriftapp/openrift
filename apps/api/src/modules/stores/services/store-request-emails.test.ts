import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";

const sendChannelEmail = vi.hoisted(() =>
  vi.fn(
    async (
      _deps: unknown,
      _to: { userId: string; email: string },
      _channel: string,
      _build: (links: { unsubscribeUrl: string }) => { subject: string; html: string },
    ) => true,
  ),
);
vi.mock("../../../email.js", () => ({ sendChannelEmail }));

const { flushStoreRequestEmails } = await import("./store-request-emails.js");

const MINUTE = 60_000;
const row = (id: string, ageMinutes: number, event: "request" | "cancelled" = "request") => ({
  id,
  storeId: "store-1",
  storeSlug: "hexgate",
  storeName: "Hexgate",
  printingId: "p-jinx",
  quantity: 2,
  condition: "Near Mint",
  priceCents: 250,
  createdAt: new Date(Date.now() - ageMinutes * MINUTE),
  currency: "EUR",
  isSale: true,
  playerUserId: "player-1",
  event,
});

function makeDeps(rows: object[], isSwitchedOff = false) {
  const claimRequestEmails = vi.fn(async (ids: string[]) => ids);
  const claimStatusEmails = vi.fn(async (_marker: string, ids: string[]) => ids);
  const repos = {
    siteSettings: { getBool: async () => (isSwitchedOff ? false : undefined) },
    storeRequests: {
      unannounced: async () => rows,
      staffUserIds: async () => ["staff-on", "staff-off", "staff-unverified"],
    },
    cardTrades: { claimRequestEmails, claimStatusEmails },
    catalog: { printingNamesByIds: async () => new Map([["p-jinx", "Jinx"]]) },
    users: { getById: async () => ({ name: "Vi" }) },
    userPreferences: {
      getEmailNotificationContext: async (userId: string) => ({
        email: `${userId}@example.invalid`,
        name: userId,
        displayLocale: "en",
        emailVerified: userId !== "staff-unverified",
        emailNotifications: userId === "staff-off" ? { storeRequests: false } : {},
      }),
    },
  } as unknown as Repos;
  const deps = {
    repos,
    appBaseUrl: "https://example.invalid",
    log: { error: vi.fn() },
  } as unknown as EmailDeps & { repos: Repos };
  return { deps, claimRequestEmails, claimStatusEmails };
}

function sentEmail() {
  const build = sendChannelEmail.mock.calls[0]?.[3];
  if (build === undefined) {
    throw new Error("No email was sent");
  }
  return build({ unsubscribeUrl: "https://example.invalid/unsubscribe" });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("flushStoreRequestEmails", () => {
  it("leaves a burst that is still growing for a later run", async () => {
    const made = makeDeps([row("t-1", 1)]);

    expect(await flushStoreRequestEmails(made.deps)).toEqual({
      emailsSent: 0,
      requests: 0,
      failed: 0,
    });
    expect(made.claimRequestEmails).not.toHaveBeenCalled();
  });

  it("sends one email for a settled burst, to verified staff who kept the emails on", async () => {
    const made = makeDeps([row("t-1", 8), row("t-2", 6)]);

    expect(await flushStoreRequestEmails(made.deps)).toEqual({
      emailsSent: 1,
      requests: 2,
      failed: 0,
    });
    expect(sendChannelEmail).toHaveBeenCalledTimes(1);
    expect(sendChannelEmail.mock.calls[0]?.[1]).toEqual({
      userId: "staff-on",
      email: "staff-on@example.invalid",
    });
    const email = sentEmail();
    expect(email.subject).toBe("Requests for Hexgate");
    expect(email.html).toContain("Near Mint · €2.50");
    expect(email.html).toContain("https://example.invalid/stores/hexgate/cards/requests");
    expect(email.html.match(/would like to buy/gu)).toHaveLength(2);
  });

  it("tells staff at once that a player cancelled an agreed request", async () => {
    const made = makeDeps([row("t-3", 0, "cancelled")]);

    await flushStoreRequestEmails(made.deps);

    expect(made.claimStatusEmails).toHaveBeenCalledWith("closedEmailSentAt", ["t-3"]);
    expect(sentEmail().html).toContain("cancelled the agreed request");
  });

  it("sends and claims nothing while request emails are switched off", async () => {
    const made = makeDeps([row("t-1", 8), row("t-3", 0, "cancelled")], true);

    expect(await flushStoreRequestEmails(made.deps)).toEqual({
      emailsSent: 0,
      requests: 0,
      failed: 0,
    });
    expect(made.claimRequestEmails).not.toHaveBeenCalled();
    expect(made.claimStatusEmails).not.toHaveBeenCalled();
    expect(sendChannelEmail).not.toHaveBeenCalled();
  });

  it("sends nothing for rows another run has claimed", async () => {
    const made = makeDeps([row("t-1", 8)]);
    made.claimRequestEmails.mockResolvedValueOnce([]);

    await flushStoreRequestEmails(made.deps);

    expect(sendChannelEmail).not.toHaveBeenCalled();
  });
});
