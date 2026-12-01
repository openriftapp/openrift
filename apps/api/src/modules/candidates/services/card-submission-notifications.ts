import type { IngestCard } from "@openrift/shared/contracts/admin/card-mutations";

import type { Repos } from "../../../deps.js";
import { sendChannelEmail } from "../../../email.js";
import type { EmailDeps } from "../../../email.js";
import { buildCardSubmissionAlertEmail } from "../../../emails/card-submission-emails.js";
import type { CardSubmissionPrintingLine } from "../../../emails/card-submission-emails.js";
import type { SubmissionReviewTarget } from "./ingest-user-submission.js";

export interface CardSubmissionAlert {
  submitterUserId: string;
  card: IngestCard;
  note: string | null;
  target: SubmissionReviewTarget;
}

export function submissionReviewUrl(
  appBaseUrl: string,
  cardName: string,
  target: SubmissionReviewTarget,
): string {
  const workspace = `${appBaseUrl}/admin/workspace`;
  const cards = `${workspace}/cards`;
  const name = encodeURIComponent(cardName);
  if (target.kind === "new_card") {
    return `${cards}/new/${name}`;
  }
  if (target.kind === "image" && target.printingId !== null) {
    return `${workspace}/printings/${target.printingId}`;
  }
  if (target.cardSlug !== null) {
    return `${cards}/${encodeURIComponent(target.cardSlug)}`;
  }
  return `${cards}?queue=review&q=${name}`;
}

function printingLines(card: IngestCard): CardSubmissionPrintingLine[] {
  return card.printings.map((printing) => ({
    publicCode: printing.public_code,
    setName: printing.set_name,
    language: printing.language,
    finish: printing.finish,
  }));
}

/**
 * Emails every admin who opted into the card-submission channel that a new
 * in-app submission is waiting for review.
 *
 * Opt-in per admin and default off, so promoting a second admin never starts
 * mailing them someone else's review queue — the toggle lives in their profile.
 *
 * Best-effort and side-effect-only: it never throws, and a failed send to one
 * admin does not stop the others. The caller invokes it after the candidate row
 * has committed and outside any transaction, so a mail failure can never roll
 * back or 500 the submission.
 */
export async function notifyAdminsOfCardSubmission(
  repos: Repos,
  submission: CardSubmissionAlert,
  deps?: EmailDeps,
): Promise<void> {
  // No SMTP wired (tests, an SMTP-less env): nothing to send.
  if (deps === undefined) {
    return;
  }

  try {
    const recipients = await repos.userPreferences.listCardSubmissionRecipients();
    if (recipients.length === 0) {
      return;
    }

    const submitter = await repos.users.getById(submission.submitterUserId);
    const url = submissionReviewUrl(deps.appBaseUrl, submission.card.name, submission.target);
    const printings = printingLines(submission.card);

    for (const recipient of recipients) {
      await sendChannelEmail(deps, recipient, "cardSubmissions", ({ unsubscribeUrl }) =>
        buildCardSubmissionAlertEmail({
          recipientName: recipient.name,
          submitterName: submitter?.name ?? null,
          submitterEmail: submitter?.email ?? submission.submitterUserId,
          kind: submission.target.kind,
          cardName: submission.card.name,
          printings,
          note: submission.note,
          workspaceUrl: url,
          unsubscribeUrl,
        }),
      );
    }
  } catch (error) {
    deps.log.error(
      { err: error, submitterUserId: submission.submitterUserId },
      "Failed to notify admins of a card submission",
    );
  }
}
