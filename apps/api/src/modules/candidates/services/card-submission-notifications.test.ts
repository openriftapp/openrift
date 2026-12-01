import type { IngestCard } from "@openrift/shared/contracts/admin/card-mutations";
import type { Logger } from "@openrift/shared/logger";
import { describe, expect, it, vi } from "vitest";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import type { CardSubmissionAlert } from "./card-submission-notifications.js";
import {
  notifyAdminsOfCardSubmission,
  submissionReviewUrl,
} from "./card-submission-notifications.js";

const ADMIN = { userId: "admin-1", email: "admin@example.com", name: "Riven" };

const CARD = {
  name: "Azir, Emperor of the Sands",
  printings: [
    {
      public_code: "OGN-123/298",
      set_name: "Origins",
      language: "en",
      finish: "foil",
    },
  ],
} as unknown as IngestCard;

const SUBMISSION: CardSubmissionAlert = {
  submitterUserId: "user-1",
  card: CARD,
  note: "The art is from the alternate printing",
  target: { kind: "correction", cardSlug: "azir-emperor-of-the-sands", printingId: null },
};

function makeRepos(recipients: { userId: string; email: string; name: string | null }[]) {
  const listCardSubmissionRecipients = vi.fn().mockResolvedValue(recipients);
  const getById = vi
    .fn()
    .mockResolvedValue({ id: "user-1", name: "Garen", email: "contributor@example.com" });
  const repos = {
    userPreferences: { listCardSubmissionRecipients },
    users: { getById },
  } as unknown as Repos;
  return { repos, listCardSubmissionRecipients, getById };
}

function makeDeps(sendEmail = vi.fn().mockResolvedValue(undefined)): {
  deps: EmailDeps;
  sendEmail: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
} {
  const error = vi.fn();
  const deps = {
    sendEmail,
    appBaseUrl: "https://openrift.app",
    unsubscribeSecret: "test-secret-key",
    log: { error } as unknown as Logger,
  } as EmailDeps;
  return { deps, sendEmail, error };
}

describe("notifyAdminsOfCardSubmission", () => {
  it("emails each opted-in admin separately, so addresses are never shared", async () => {
    const { repos } = makeRepos([
      ADMIN,
      { userId: "admin-2", email: "second@example.com", name: null },
    ]);
    const { deps, sendEmail } = makeDeps();

    await notifyAdminsOfCardSubmission(repos, SUBMISSION, deps);

    expect(sendEmail).toHaveBeenCalledTimes(2);
    const [first, second] = sendEmail.mock.calls.map(([args]) => args);
    expect(first.to).toBe("admin@example.com");
    expect(second.to).toBe("second@example.com");
    expect(first.subject).toContain("Azir, Emperor of the Sands");
    expect(first.html).toContain("Garen");
    expect(first.html).toContain("The art is from the alternate printing");
    expect(first.listUnsubscribeUrl).not.toBe(second.listUnsubscribeUrl);
  });

  it("links to the submission's workspace page", async () => {
    const { repos } = makeRepos([ADMIN]);
    const { deps, sendEmail } = makeDeps();

    await notifyAdminsOfCardSubmission(repos, SUBMISSION, deps);

    expect(sendEmail.mock.calls[0]![0].html).toContain(
      "https://openrift.app/admin/workspace/cards/azir-emperor-of-the-sands",
    );
  });

  it("sends nothing when no admin has opted in", async () => {
    const { repos, getById } = makeRepos([]);
    const { deps, sendEmail } = makeDeps();

    await notifyAdminsOfCardSubmission(repos, SUBMISSION, deps);

    expect(sendEmail).not.toHaveBeenCalled();
    expect(getById).not.toHaveBeenCalled();
  });

  it("sends nothing when no email deps are wired (SMTP-less env)", async () => {
    const { repos, listCardSubmissionRecipients } = makeRepos([ADMIN]);

    await notifyAdminsOfCardSubmission(repos, SUBMISSION);

    expect(listCardSubmissionRecipients).not.toHaveBeenCalled();
  });

  it("keeps mailing the other admins when one send throws", async () => {
    const { repos } = makeRepos([
      ADMIN,
      { userId: "admin-2", email: "second@example.com", name: null },
    ]);
    const sendEmail = vi
      .fn()
      .mockRejectedValueOnce(new Error("smtp down"))
      .mockResolvedValueOnce(undefined);
    const { deps, error } = makeDeps(sendEmail);

    await notifyAdminsOfCardSubmission(repos, SUBMISSION, deps);

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("never throws when the recipient lookup fails", async () => {
    const repos = {
      userPreferences: {
        listCardSubmissionRecipients: vi.fn().mockRejectedValue(new Error("db down")),
      },
      users: { getById: vi.fn() },
    } as unknown as Repos;
    const { deps, sendEmail, error } = makeDeps();

    await expect(notifyAdminsOfCardSubmission(repos, SUBMISSION, deps)).resolves.toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
  });

  it("falls back to the submitter id when their account row is gone", async () => {
    const { repos, getById } = makeRepos([ADMIN]);
    getById.mockResolvedValue(undefined);
    const { deps, sendEmail } = makeDeps();

    await notifyAdminsOfCardSubmission(repos, SUBMISSION, deps);

    expect(sendEmail.mock.calls[0]![0].html).toContain("user-1");
  });
});

describe("submissionReviewUrl", () => {
  const BASE_URL = "https://openrift.app";
  const NAME = "Azir / 100%";
  const ENCODED = "Azir%20%2F%20100%25";

  it.each([
    {
      name: "a new card to its new-card pass",
      target: { kind: "new_card" as const, cardSlug: null, printingId: null },
      url: `${BASE_URL}/admin/workspace/cards/new/${ENCODED}`,
    },
    {
      name: "a correction to the card's pass",
      target: { kind: "correction" as const, cardSlug: "azir", printingId: "p-1" },
      url: `${BASE_URL}/admin/workspace/cards/azir`,
    },
    {
      name: "an image for one linked printing to that printing's record",
      target: { kind: "image" as const, cardSlug: "azir", printingId: "p-1" },
      url: `${BASE_URL}/admin/workspace/printings/p-1`,
    },
    {
      name: "images for several or unlinked printings to the card's pass",
      target: { kind: "image" as const, cardSlug: "azir", printingId: null },
      url: `${BASE_URL}/admin/workspace/cards/azir`,
    },
    {
      name: "a submission without a live card slug to the review queue",
      target: { kind: "correction" as const, cardSlug: null, printingId: null },
      url: `${BASE_URL}/admin/workspace/cards?queue=review&q=${ENCODED}`,
    },
  ])("links $name", ({ target, url }) => {
    expect(submissionReviewUrl(BASE_URL, NAME, target)).toBe(url);
  });
});
