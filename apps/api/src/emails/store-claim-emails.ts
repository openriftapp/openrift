import { escapeHtml } from "@openrift/shared/strings";
import type { DisplayLocale } from "@openrift/shared/types/api/preferences";

import { emailButton, MUTED_TEXT, renderEmailLayout } from "./layout.js";
import { emailMessages } from "./messages.js";

interface Email {
  subject: string;
  html: string;
}

function paragraph(html: string): string {
  return `<p style="margin:0 0 16px;">${html}</p>`;
}

function quote(text: string): string {
  return escapeHtml(text).replaceAll("\n", "<br>");
}

export function buildStoreClaimAlertEmail(input: {
  recipientName: string | null;
  claimantName: string | null;
  claimantEmail: string;
  storeName: string;
  isNewStore: boolean;
  message: string;
  reviewUrl: string;
  unsubscribeUrl: string;
}): Email {
  const greeting = input.recipientName ? `Hi ${escapeHtml(input.recipientName)},` : "Hi,";
  const claimant = escapeHtml(input.claimantName ?? input.claimantEmail);
  const store = escapeHtml(input.storeName);
  return {
    subject: `Store claim: ${input.storeName}`,
    html: renderEmailLayout({
      locale: "en",
      heading: "New store claim",
      bodyHtml: [
        paragraph(greeting),
        paragraph(
          input.isNewStore
            ? `<strong>${claimant}</strong> wants to add and manage <strong>${store}</strong>.`
            : `<strong>${claimant}</strong> claims <strong>${store}</strong>.`,
        ),
        paragraph(`“${quote(input.message)}”`),
        `<p style="margin:0 0 20px;color:${MUTED_TEXT};font-size:12px;">${escapeHtml(input.claimantEmail)}</p>`,
        `<p style="margin:0;">${emailButton("Review claims", input.reviewUrl)}</p>`,
      ].join("\n"),
      footerNote: "You're receiving this because you're an OpenRift admin.",
      unsubscribe: { url: input.unsubscribeUrl, label: "Store claim alerts" },
    }),
  };
}

export function buildStoreConfirmationEmail(input: {
  locale: DisplayLocale;
  storeName: string;
  claimantName: string | null;
  claimantMessage: string;
  confirmUrl: string;
}): Email {
  const messages = emailMessages(input.locale);
  const store = `<strong>${escapeHtml(input.storeName)}</strong>`;
  const claimant = `<strong>${escapeHtml(input.claimantName ?? messages.someone)}</strong>`;
  return {
    subject: messages.storeConfirmSubject(input.storeName),
    html: renderEmailLayout({
      locale: input.locale,
      heading: messages.storeConfirmHeading,
      bodyHtml: [
        paragraph(messages.greeting(null)),
        paragraph(messages.storeConfirmLead(claimant, store)),
        paragraph(`“${quote(input.claimantMessage)}”`),
        paragraph(messages.storeConfirmAsk),
        `<p style="margin:0;">${emailButton(messages.storeConfirmButton, input.confirmUrl)}</p>`,
      ].join("\n"),
      footerNote: messages.storeConfirmFooter,
    }),
  };
}

export function buildStoreClaimOutcomeEmail(input: {
  locale: DisplayLocale;
  recipientName: string | null;
  storeName: string;
  isApproved: boolean;
  note: string | null;
  url: string;
}): Email {
  const messages = emailMessages(input.locale);
  const store = `<strong>${escapeHtml(input.storeName)}</strong>`;
  const note = input.note?.trim() || null;
  return {
    subject: input.isApproved
      ? messages.storeApprovedSubject(input.storeName)
      : messages.storeRejectedSubject(input.storeName),
    html: renderEmailLayout({
      locale: input.locale,
      heading: input.isApproved ? messages.storeApprovedHeading : messages.storeRejectedHeading,
      bodyHtml: [
        paragraph(
          messages.greeting(input.recipientName === null ? null : escapeHtml(input.recipientName)),
        ),
        paragraph(
          input.isApproved ? messages.storeApprovedLead(store) : messages.storeRejectedLead(store),
        ),
        note === null ? "" : paragraph(quote(note)),
        `<p style="margin:0;">${emailButton(
          input.isApproved ? messages.storeApprovedButton : messages.storeRejectedButton,
          input.url,
        )}</p>`,
      ].join("\n"),
      footerNote: messages.storeClaimFooter,
    }),
  };
}

export function buildGroupOfferEmail(input: {
  locale: DisplayLocale;
  recipientName: string | null;
  offeredBy: string | null;
  groupName: string;
  storeName: string;
  url: string;
}): Email {
  const messages = emailMessages(input.locale);
  const strong = (text: string) => `<strong>${escapeHtml(text)}</strong>`;
  return {
    subject: messages.groupOfferSubject(input.groupName),
    html: renderEmailLayout({
      locale: input.locale,
      heading: messages.groupOfferHeading,
      bodyHtml: [
        paragraph(
          messages.greeting(input.recipientName === null ? null : escapeHtml(input.recipientName)),
        ),
        paragraph(
          messages.groupOfferLead(
            input.offeredBy === null ? null : escapeHtml(input.offeredBy),
            strong(input.groupName),
            strong(input.storeName),
          ),
        ),
        `<p style="margin:0;">${emailButton(messages.groupOfferButton, input.url)}</p>`,
      ].join("\n"),
      footerNote: messages.groupOfferFooter,
    }),
  };
}
