import type { Transact } from "../../../deps.js";

/** Keep an empty ledger entry so withdrawal does not reset the daily allowance. */
export function withdrawPendingSubmission(
  transact: Transact,
  userId: string,
  id: string,
  now: Date,
) {
  return transact(async (repos) => {
    const row = await repos.cardSubmissions.lockForUser(userId, id);
    if (!row) {
      return { status: "missing" } as const;
    }
    if (row.status !== "pending" || row.candidateCardId === null) {
      return { status: "unavailable" } as const;
    }
    const stagingIds = await repos.cardSubmissions.lockSubmissionStaging(row.candidateCardId);
    const staged = await repos.cardSubmissions.pendingDetailForUser(userId, id);
    if (!staged?.withdrawable) {
      return { status: "unavailable" } as const;
    }
    await repos.cardSubmissions.withdraw(id, now);
    await repos.ingest.deleteCandidateCards(stagingIds);
    return { status: "ok" } as const;
  });
}
