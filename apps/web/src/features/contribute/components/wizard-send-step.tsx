import { legendDisplayName } from "@openrift/shared/card-name";
import { enumLabel } from "@openrift/shared/enum-label";
import { Link } from "@tanstack/react-router";
import { CheckCircle2Icon, SendIcon } from "lucide-react";
import { useId } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WizardNav, WizardQuestion } from "@/features/contribute/components/wizard-parts";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import { compareSideCodes } from "@/features/contribute/lib/contribute-paired-side";
import type { WizardStep } from "@/features/contribute/lib/contribute-wizard-steps";
import { photoFromDraft } from "@/features/contribute/lib/submission-image-edit";
import { useEnumOrders, useLanguageLabels } from "@/hooks/use-enums";
import { errorText } from "@/lib/error-text";
import { m } from "@/paraglide/messages.js";

export function WizardSendStep({ wizard }: { wizard: ContributeWizardApi }) {
  const noteId = useId();
  const { labels } = useEnumOrders();
  const languageLabels = useLanguageLabels();
  const { own, paired, pairedSide, submit } = wizard;

  if (submit.isSuccess) {
    return (
      <div className="flex flex-col gap-6">
        <Alert>
          <CheckCircle2Icon className="size-4" />
          <AlertTitle>{m.contribute_wizard_sent_title()}</AlertTitle>
          <AlertDescription>{m.contribute_submit_success_body()}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-3">
          <Link to="/contribute" className={buttonVariants()}>
            {m.contribute_wizard_sent_again()}
          </Link>
          <Link to="/contribute/submissions" className={buttonVariants({ variant: "outline" })}>
            {m.contribute_wizard_sent_submissions()}
          </Link>
        </div>
      </div>
    );
  }

  const name = legendDisplayName(own.form.card);
  const side = own.form.printings[0];
  const pairedName =
    pairedSide?.kind === "existing"
      ? pairedSide.cardName
      : pairedSide?.kind === "new"
        ? legendDisplayName(paired.form.card)
        : null;
  const pairedCode =
    pairedSide?.kind === "existing"
      ? pairedSide.publicCode
      : (paired.form.printings[0]?.publicCode ?? null);
  const pairedFirst =
    pairedName !== null && compareSideCodes(pairedCode, side?.publicCode ?? null) < 0;
  const photoCount = [
    photoFromDraft(wizard.photos.own),
    pairedName === null ? null : photoFromDraft(wizard.photos.paired),
  ].filter((photo) => photo !== null).length;
  const sideStep: WizardStep = wizard.steps.includes("describe")
    ? "describe"
    : wizard.steps.includes("different")
      ? "different"
      : "compare";
  const sideFacts = side
    ? [
        side.publicCode,
        side.finish ? enumLabel(labels.finishes, side.finish) : null,
        side.language ? enumLabel(languageLabels, side.language) : null,
      ]
        .filter((fact) => fact !== null && fact !== "")
        .join(" · ")
    : "";

  return (
    <div className="flex flex-col gap-6">
      <WizardQuestion title={m.contribute_wizard_send_title()} />
      <Card className="gap-3 px-4">
        <p className="text-lg font-semibold">
          {pairedName === null
            ? m.contribute_wizard_summary_single({ name })
            : pairedFirst
              ? m.contribute_wizard_summary_pair({ name: pairedName, other: name })
              : m.contribute_wizard_summary_pair({ name, other: pairedName })}
        </p>
        <ul className="flex flex-col gap-1.5 text-sm">
          <SummaryRow
            label={m.contribute_wizard_side_title({ name })}
            value={sideFacts}
            onChange={() => wizard.goTo(sideStep)}
          />
          <SummaryRow
            label={m.contribute_wizard_step_other_side()}
            value={pairedName ?? m.contribute_wizard_other_side_none()}
            onChange={() => wizard.goTo("other-side")}
          />
          <SummaryRow
            label={m.contribute_wizard_step_photos()}
            value={String(photoCount)}
            onChange={() => wizard.goTo("photos")}
          />
        </ul>
      </Card>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={noteId}>{m.contribute_wizard_note_label()}</Label>
        <Textarea
          id={noteId}
          rows={3}
          value={wizard.note}
          onChange={(e) => wizard.setNote(e.target.value)}
        />
      </div>
      {submit.isError && (
        <Alert variant="destructive">
          <AlertTitle>{m.contribute_submit_error_title()}</AlertTitle>
          <AlertDescription>
            {errorText(submit.error, m.contribute_error_generic())}
          </AlertDescription>
        </Alert>
      )}
      <WizardNav
        onBack={() => wizard.goBack()}
        onNext={() => wizard.send()}
        nextLabel={m.contribute_wizard_send()}
        pending={submit.isPending}
      />
      <p className="text-muted-foreground text-sm">
        <SendIcon className="mr-1.5 inline size-3.5" />
        {m.contribute_submit_success_body()}
      </p>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-2">
      <span className="text-muted-foreground">{label}:</span>
      <span>{value}</span>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0"
        aria-label={m.contribute_wizard_change_label({ label })}
        onClick={onChange}
      >
        {m.contribute_wizard_change()}
      </Button>
    </li>
  );
}
