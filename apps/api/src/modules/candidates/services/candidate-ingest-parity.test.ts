import type { IngestCard } from "@openrift/shared/contracts/admin/card-mutations";
import { USER_SUBMISSION_PROVIDER } from "@openrift/shared/contracts/card-submissions";
import type { CardSubmissionInput } from "@openrift/shared/contracts/card-submissions";
import { formatCompactUtcStamp } from "@openrift/shared/format-date";
import { resolveFinish } from "@openrift/shared/printing-accept";
import { describe, expect, it, vi } from "vitest";

import type { Repos, Transact } from "../../../deps.js";
import { ingestCandidates } from "./ingest-candidates.js";
import type { UserSubmissionCard } from "./ingest-user-submission.js";
import { buildUserSubmissionCard, ingestUserSubmission } from "./ingest-user-submission.js";

const USER_ID = "11111111-2222-3333-4444-555555555555";
const NOW = new Date("2026-07-02T09:00:00.000Z");
const LIVE_PRINTING_ID = "printing-uuid";

const LIVE_PRINTING = {
  id: LIVE_PRINTING_ID,
  cardId: "card-uuid",
  shortCode: "OGN-066",
  finish: "foil",
  markerSlugs: [],
  language: "EN",
};

function submission(printing: Record<string, unknown> = {}): CardSubmissionInput {
  return {
    slug: "ahri-alluring",
    card: {
      name: "Ahri, Alluring",
      types: ["unit"],
      super_types: ["champion"],
      domains: ["calm"],
      might: 4,
      energy: 5,
      power: 1,
      might_bonus: null,
      tags: [],
    },
    printings: [
      {
        sides: [
          {
            public_code: "OGN-066/298",
            set_id: "ogn",
            set_name: "Origins",
            rarity: "rare",
            finish: "foil",
            language: "EN",
            ...printing,
          },
        ],
      },
    ],
    submissionNote: null,
  };
}

interface Catalog {
  printings?: (typeof LIVE_PRINTING)[];
  cardNorms?: { id: string; normName: string }[];
  linkOverrides?: { externalId: string; finish: string; provider: string; printingId: string }[];
}

async function linkedPrintingIds(
  catalog: Catalog,
  run: (transact: Transact) => Promise<unknown>,
): Promise<(string | null)[]> {
  const insertCandidatePrinting = vi.fn().mockResolvedValue(undefined);
  const repos = {
    ingest: {
      allCandidateCardsForProvider: vi.fn().mockResolvedValue([]),
      candidatePrintingsByCandidateCardIds: vi.fn().mockResolvedValue([]),
      ignoredCandidateCards: vi.fn().mockResolvedValue([]),
      ignoredCandidatePrintings: vi.fn().mockResolvedValue([]),
      allCardNorms: vi
        .fn()
        .mockResolvedValue(catalog.cardNorms ?? [{ id: "card-uuid", normName: "ahrialluring" }]),
      allCardNameAliases: vi.fn().mockResolvedValue([]),
      allPrintingKeys: vi.fn().mockResolvedValue(catalog.printings ?? [LIVE_PRINTING]),
      allPrintingLinkOverrides: vi.fn().mockResolvedValue(catalog.linkOverrides ?? []),
      insertCandidateCard: vi.fn().mockResolvedValue("new-cc-id"),
      updateCandidateCard: vi.fn().mockResolvedValue(undefined),
      insertCandidatePrinting,
      updateCandidatePrinting: vi.fn().mockResolvedValue(undefined),
      deleteCandidateCards: vi.fn().mockResolvedValue(undefined),
      deleteCandidatePrintings: vi.fn().mockResolvedValue(undefined),
      lockCardAndMetaSubmissions: vi.fn().mockResolvedValue(undefined),
      countRecentSubmissionsByUser: vi.fn().mockResolvedValue(0),
    },
    cardSubmissions: {
      recentWindowByUser: vi.fn().mockResolvedValue({ count: 0, oldestAt: null }),
      hasAcceptedByUser: vi.fn().mockResolvedValue(false),
      liveSnapshot: vi.fn().mockResolvedValue({
        snapshot: { card: null, printings: new Map(), printingsById: new Map() },
        cardSlug: null,
      }),
      insert: vi.fn().mockResolvedValue("new-submission-id"),
    },
  } as unknown as Repos;

  await run(((fn: (r: Repos) => Promise<unknown>) => fn(repos)) as Transact);

  return insertCandidatePrinting.mock.calls.map(
    (call) => (call[0] as { printingId: string | null }).printingId,
  );
}

/** The same card as a provider upload: each printing's single described side, under the id ingest gives it. */
function asProviderCard(card: UserSubmissionCard): IngestCard {
  return {
    ...card,
    printings: card.printings.map((printing) => {
      const [side] = printing.sides;
      if (side === undefined || "face_id" in side) {
        throw new Error("parity cases send one described side");
      }
      const finish = resolveFinish(side.printing.finish, side.printing.rarity) ?? "normal";
      const language = (side.printing.language ?? "EN").toLowerCase();
      const { image_edit: _edit, ...fields } = side.printing;
      return { ...fields, external_id: `${printing.key}:${finish}:${language}` };
    }),
  };
}

async function bothPaths(input: CardSubmissionInput, catalog: Catalog = {}) {
  const card = buildUserSubmissionCard(input, USER_ID, formatCompactUtcStamp(NOW));

  const [submissionIds, batchIds] = await Promise.all([
    linkedPrintingIds(catalog, (transact) =>
      ingestUserSubmission(transact, { userId: USER_ID, submissionNote: null, card, now: NOW }),
    ),
    linkedPrintingIds(catalog, (transact) =>
      ingestCandidates(transact, "provider", [asProviderCard(card)]),
    ),
  ]);

  expect(submissionIds).toHaveLength(1);
  expect(batchIds).toHaveLength(1);
  return { submission: submissionIds[0], batch: batchIds[0], card };
}

describe("candidate ingest link parity", () => {
  it("links the same live printing from both entry points", async () => {
    const { submission: fromSubmission, batch } = await bothPaths(submission());
    expect(fromSubmission).toBe(LIVE_PRINTING_ID);
    expect(batch).toBe(fromSubmission);
  });

  it("links a lowercase public_code from both entry points", async () => {
    const { submission: fromSubmission, batch } = await bothPaths(
      submission({ public_code: "ogn-066/298" }),
    );
    expect(fromSubmission).toBe(LIVE_PRINTING_ID);
    expect(batch).toBe(fromSubmission);
  });

  it("links without a rarity from both entry points", async () => {
    const { submission: fromSubmission, batch } = await bothPaths(
      submission({ rarity: undefined }),
    );
    expect(fromSubmission).toBe(LIVE_PRINTING_ID);
    expect(batch).toBe(fromSubmission);
  });

  it("leaves both unlinked when the card name matches nothing", async () => {
    const { submission: fromSubmission, batch } = await bothPaths(submission(), { cardNorms: [] });
    expect(fromSubmission).toBeNull();
    expect(batch).toBeNull();
  });

  it("infers a missing finish from the rarity on both entry points", async () => {
    const { submission: fromSubmission, batch } = await bothPaths(
      submission({ finish: undefined }),
    );
    expect(fromSubmission).toBe(LIVE_PRINTING_ID);
    expect(batch).toBe(fromSubmission);
  });

  it("leaves both unlinked without a finish or a rarity", async () => {
    const { submission: fromSubmission, batch } = await bothPaths(
      submission({ finish: undefined, rarity: undefined }),
    );
    expect(fromSubmission).toBeNull();
    expect(batch).toBeNull();
  });

  it("applies a manual link override from both entry points", async () => {
    const built = buildUserSubmissionCard(submission(), USER_ID, formatCompactUtcStamp(NOW));
    const { submission: fromSubmission, batch } = await bothPaths(submission(), {
      printings: [],
      linkOverrides: [USER_SUBMISSION_PROVIDER, "provider"].map((provider) => ({
        externalId: asProviderCard(built).printings[0]!.external_id,
        finish: "foil",
        provider,
        printingId: "override-uuid",
      })),
    });
    expect(fromSubmission).toBe("override-uuid");
    expect(batch).toBe(fromSubmission);
  });
});
