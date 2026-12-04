import { isSubmissionAcceptedEmailEnabled } from "@openrift/shared/types/api/preferences";

import type { Repos } from "../../../deps.js";
import type { EmailDeps } from "../../../email.js";
import { buildSubmissionAcceptedEmail } from "../../../emails/submission-accepted-emails.js";
import type {
  AcceptedSubmission,
  AcceptedSubmissionTarget,
} from "../../../emails/submission-accepted-emails.js";
import { buildSubmissionRejectedEmail } from "../../../emails/submission-rejected-emails.js";
import type { SubmissionRejectedEmailInput } from "../../../emails/submission-rejected-emails.js";
import { buildUnsubscribeUrls } from "../../../emails/unsubscribe-token.js";

export interface ViewLink {
  viewUrl: string;
  viewTarget: AcceptedSubmissionTarget;
}

type RejectedSubmission = Omit<
  SubmissionRejectedEmailInput,
  "locale" | "recipientName" | "unsubscribeUrl"
>;

/** Accepted and rejected outcomes share one opt-out. Sends only to a verified address whose owner has not opted out. */
async function sendSubmissionOutcomeEmail(
  repos: Repos,
  deps: EmailDeps,
  userId: string,
  build: (recipient: {
    locale: SubmissionRejectedEmailInput["locale"];
    recipientName: string | null;
    unsubscribeUrl: string;
  }) => { subject: string; html: string },
): Promise<void> {
  const context = await repos.userPreferences.getEmailNotificationContext(userId);
  if (
    context === undefined ||
    !context.emailVerified ||
    !isSubmissionAcceptedEmailEnabled(context.emailNotifications)
  ) {
    return;
  }

  const { pageUrl, oneClickUrl } = buildUnsubscribeUrls(
    deps.appBaseUrl,
    deps.unsubscribeSecret,
    userId,
    "submissionAccepted",
  );
  const { subject, html } = build({
    locale: context.displayLocale,
    recipientName: context.name,
    unsubscribeUrl: pageUrl,
  });

  await deps.sendEmail({
    to: context.email,
    subject,
    html,
    listUnsubscribeUrl: oneClickUrl,
  });
}

export async function sendSubmissionAcceptedEmail(
  repos: Repos,
  deps: EmailDeps,
  message: {
    userId: string;
    submission: AcceptedSubmission;
    link: ViewLink;
    submissionsUrl: string;
  },
): Promise<void> {
  await sendSubmissionOutcomeEmail(repos, deps, message.userId, (recipient) =>
    buildSubmissionAcceptedEmail({
      ...recipient,
      submission: message.submission,
      viewUrl: message.link.viewUrl,
      viewTarget: message.link.viewTarget,
      submissionsUrl: message.submissionsUrl,
    }),
  );
}

export async function sendSubmissionRejectedEmail(
  repos: Repos,
  deps: EmailDeps,
  message: { userId: string; submission: RejectedSubmission },
): Promise<void> {
  await sendSubmissionOutcomeEmail(repos, deps, message.userId, (recipient) =>
    buildSubmissionRejectedEmail({ ...recipient, ...message.submission }),
  );
}
