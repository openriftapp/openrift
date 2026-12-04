import { describe, expect, it } from "vitest";

import type { SubmissionRejectedEmailInput } from "./submission-rejected-emails.js";
import { buildSubmissionRejectedEmail } from "./submission-rejected-emails.js";

const INPUT: SubmissionRejectedEmailInput = {
  locale: "en",
  recipientName: "Garen",
  cardName: "Ekko, Revolutionary",
  reason: "bad_image",
  note: "This photo shows Ekko, Ingenious.",
  resubmitUrl: "https://openrift.app/contribute/image",
  submissionsUrl: "https://openrift.app/contribute/submissions",
  unsubscribeUrl: "https://openrift.app/unsubscribe?token=abc",
};

describe("buildSubmissionRejectedEmail", () => {
  it("names the card, gives the reason and note, and links a resubmit", () => {
    const { subject, html } = buildSubmissionRejectedEmail(INPUT);

    expect(subject).toBe("Your submission for Ekko, Revolutionary couldn't be used");
    expect(html).toContain("Hi Garen,");
    expect(html).toContain("<strong>Ekko, Revolutionary</strong>");
    expect(html).toContain("The image was not usable");
    expect(html).toContain("This photo shows Ekko, Ingenious.");
    expect(html).toContain("Send it again");
    expect(html).toContain('href="https://openrift.app/contribute/image"');
    expect(html).toContain('href="https://openrift.app/contribute/submissions"');
    expect(html).toContain('href="https://openrift.app/unsubscribe?token=abc"');
    expect(html).toContain("Emails about your submissions");
  });

  it("escapes the card name and the reviewer's note", () => {
    const { html } = buildSubmissionRejectedEmail({
      ...INPUT,
      cardName: "<b>Jinx</b>",
      note: "Use <i>this</i>\nnext time",
    });

    expect(html).toContain("&lt;b&gt;Jinx&lt;/b&gt;");
    expect(html).toContain("Use &lt;i&gt;this&lt;/i&gt;<br>next time");
  });

  it("drops the 'other' sentence when there is no note to point at", () => {
    const { html } = buildSubmissionRejectedEmail({ ...INPUT, reason: "other", note: "  " });

    expect(html).not.toContain("The note below says why");
    expect(html).not.toContain("Note from the review:");
  });

  it.each(["duplicate", "already_correct", "not_a_card"] as const)(
    "links the submissions page instead of a resubmit for %s",
    (reason) => {
      const { html } = buildSubmissionRejectedEmail({ ...INPUT, reason, note: null });

      expect(html).not.toContain("Send it again");
      expect(html).not.toContain('href="https://openrift.app/contribute/image"');
      expect(html).toContain("View your submissions");
      expect(html).toContain('href="https://openrift.app/contribute/submissions"');
    },
  );

  it("invites no resubmit when nothing explains what to fix", () => {
    const { html } = buildSubmissionRejectedEmail({ ...INPUT, reason: "other", note: null });

    expect(html).not.toContain("send it again");
    expect(html).toContain("View your submissions");
  });

  it("sends the note alone when no reason was picked", () => {
    const { html } = buildSubmissionRejectedEmail({ ...INPUT, reason: null });

    expect(html).not.toContain("The image was not usable");
    expect(html).toContain("This photo shows Ekko, Ingenious.");
  });

  it("speaks the recipient's language", () => {
    const { subject, html } = buildSubmissionRejectedEmail({ ...INPUT, locale: "fr" });

    expect(subject).toBe("Votre contribution pour Ekko, Revolutionary n’a pas pu être utilisée");
    expect(html).toContain("Envoyer de nouveau");
  });
});
