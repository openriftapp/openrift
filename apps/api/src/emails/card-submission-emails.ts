import type { CardSubmissionKind } from "@openrift/shared/contracts/card-submissions";
import { escapeHtml } from "@openrift/shared/strings";

import { emailButton, MUTED_TEXT, renderEmailLayout } from "./layout.js";

const FOOTER_NOTE = "You're receiving this because you're an OpenRift admin.";

const KIND_HEADINGS: Record<CardSubmissionKind, string> = {
  new_card: "New card submission",
  correction: "Card correction",
  image: "New image",
};

export interface CardSubmissionPrintingLine {
  publicCode: string | null;
  setName: string | null;
  language: string | null;
  finish: string | null;
}

export interface CardSubmissionAlertEmailInput {
  recipientName: string | null;
  submitterName: string | null;
  submitterEmail: string;
  kind: CardSubmissionKind;
  cardName: string;
  printings: CardSubmissionPrintingLine[];
  note: string | null;
  workspaceUrl: string;
  unsubscribeUrl: string;
}

function printingLine(printing: CardSubmissionPrintingLine): string {
  const parts = [printing.publicCode, printing.setName, printing.finish, printing.language].filter(
    (part): part is string => Boolean(part),
  );
  const label = parts.length > 0 ? parts.join(" · ") : "Printing with no details";
  return `<li style="margin:0 0 4px;">${escapeHtml(label)}</li>`;
}

export function buildCardSubmissionAlertEmail(input: CardSubmissionAlertEmailInput): {
  subject: string;
  html: string;
} {
  const submitter = input.submitterName ?? input.submitterEmail;
  const greeting = input.recipientName ? `Hi ${escapeHtml(input.recipientName)},` : "Hi,";
  const heading = KIND_HEADINGS[input.kind];
  const subject = `${heading}: ${input.cardName}`;

  const printingsHtml =
    input.printings.length > 0
      ? `<ul style="margin:0 0 16px;padding-left:20px;">${input.printings.map((printing) => printingLine(printing)).join("")}</ul>`
      : "";

  const noteHtml = input.note
    ? `<p style="margin:0 0 16px;">Their note: “${escapeHtml(input.note)}”</p>`
    : "";

  const bodyHtml = `
    <p style="margin:0 0 12px;">${greeting}</p>
    <p style="margin:0 0 16px;"><strong>${escapeHtml(submitter)}</strong> submitted <strong>${escapeHtml(input.cardName)}</strong> for review.</p>
    ${printingsHtml}
    ${noteHtml}
    <p style="margin:0 0 20px;color:${MUTED_TEXT};font-size:12px;">Submitted by ${escapeHtml(input.submitterEmail)}</p>
    <p style="margin:0;">${emailButton("Open in workspace", input.workspaceUrl)}</p>
  `;

  return {
    subject,
    html: renderEmailLayout({
      locale: "en",
      heading,
      bodyHtml,
      footerNote: FOOTER_NOTE,
      unsubscribe: { url: input.unsubscribeUrl, label: "Card submission alerts" },
    }),
  };
}
