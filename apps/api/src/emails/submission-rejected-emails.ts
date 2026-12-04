import type { CardSubmissionReason } from "@openrift/shared/contracts/card-submissions";
import { escapeHtml } from "@openrift/shared/strings";
import type { DisplayLocale } from "@openrift/shared/types/api/preferences";

import { BRAND, emailButton, renderEmailLayout } from "./layout.js";
import { emailMessages } from "./messages.js";

export interface SubmissionRejectedEmailInput {
  locale: DisplayLocale;
  recipientName: string | null;
  cardName: string;
  reason: CardSubmissionReason | null;
  note: string | null;
  resubmitUrl: string;
  submissionsUrl: string;
  unsubscribeUrl: string;
}

const RESUBMITTABLE_REASONS: ReadonlySet<CardSubmissionReason> = new Set([
  "bad_image",
  "unverified",
  "other",
]);

export function buildSubmissionRejectedEmail(input: SubmissionRejectedEmailInput): {
  subject: string;
  html: string;
} {
  const messages = emailMessages(input.locale);
  const greeting = messages.greeting(
    input.recipientName === null ? null : escapeHtml(input.recipientName),
  );
  const note = input.note?.trim() || null;
  // The `other` sentence points at the note, so it only makes sense when there is one.
  const reasonSentence =
    input.reason === null || (input.reason === "other" && note === null)
      ? null
      : messages.rejectedReasons[input.reason];

  const fixable =
    (input.reason === null || RESUBMITTABLE_REASONS.has(input.reason)) &&
    (reasonSentence !== null || note !== null);

  const paragraph = (html: string, margin = 16) =>
    `<p style="margin:0 0 ${margin.toString()}px;">${html}</p>`;
  const bodyHtml = [
    paragraph(greeting, 12),
    paragraph(messages.rejectedCardLead(`<strong>${escapeHtml(input.cardName)}</strong>`)),
    reasonSentence === null ? "" : paragraph(reasonSentence),
    note === null
      ? ""
      : paragraph(`${messages.rejectedNoteIntro}<br>${escapeHtml(note).replaceAll("\n", "<br>")}`),
    fixable ? paragraph(messages.rejectedResubmit) : "",
    fixable
      ? paragraph(
          messages.submissionsNote(
            `<a href="${escapeHtml(input.submissionsUrl)}" style="color:${BRAND};">${messages.submissionsLinkLabel}</a>`,
          ),
          20,
        )
      : "",
    `<p style="margin:0;">${
      fixable
        ? emailButton(messages.resubmitButton, input.resubmitUrl)
        : emailButton(messages.viewSubmissionsButton, input.submissionsUrl)
    }</p>`,
  ].join("\n");

  return {
    subject: messages.rejectedCardSubject(input.cardName),
    html: renderEmailLayout({
      locale: input.locale,
      heading: messages.rejectedHeading,
      bodyHtml,
      footerNote: messages.footerContribution,
      unsubscribe: {
        url: input.unsubscribeUrl,
        label: messages.unsubscribeLabel("submissionAccepted"),
      },
    }),
  };
}
