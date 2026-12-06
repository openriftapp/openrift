import type { ReactNode } from "react";

import { UnsavedChangesGuard } from "@/components/unsaved-changes-guard";
import type { PlaceholderField } from "@/features/cards/lib/card-placeholder-regions";
import { LivePreview } from "@/features/contribute/components/contribute-card-preview";
import { ContributeCardSection } from "@/features/contribute/components/contribute-card-section";
import { ContributeCardSummary } from "@/features/contribute/components/contribute-card-summary";
import {
  FieldFocusProvider,
  useFieldFocusState,
} from "@/features/contribute/components/contribute-field-focus";
import { ContributePrintingsSection } from "@/features/contribute/components/contribute-printings-section";
import { ContributeSubmitBar } from "@/features/contribute/components/contribute-submit-bar";
import type { ContributeFormApi } from "@/features/contribute/hooks/use-contribute-form";
import { useContributeForm } from "@/features/contribute/hooks/use-contribute-form";
import type { ContributeFormState } from "@/features/contribute/lib/contribute-json";
import { SOCIAL_LINKS } from "@/lib/social-links";
import { m } from "@/paraglide/messages.js";

export type ContributeFormScope = "card" | "printing" | "new-card" | "paired-side";

interface ContributeFormProps {
  initial: ContributeFormState;
  /** Locks the slug input: it must round-trip to `contributions/<slug>.json`. */
  lockedSlug?: string;
  scope?: ContributeFormScope;
  submitLabel?: string;
}

export function ContributeForm({
  initial,
  lockedSlug,
  scope = "card",
  submitLabel,
}: ContributeFormProps) {
  const contribute = useContributeForm({ initial, lockedSlug });
  const reveal = useFieldReveal(contribute);

  return (
    <FieldFocusProvider value={reveal.focus}>
      <UnsavedChangesGuard dirty={contribute.isDirty} />
      <form onSubmit={contribute.handleSubmit} className="flex flex-col gap-8">
        <ContributeFormFields
          contribute={contribute}
          reveal={reveal}
          lockedSlug={lockedSlug}
          scope={scope}
          intro={<IntroBlock lockedSlug={lockedSlug} scope={scope} />}
        />
        <ContributeSubmitBar
          errors={contribute.errors}
          submitted={contribute.submitted}
          note={contribute.note}
          setNote={contribute.setNote}
          startAnother={contribute.startAnother}
          submit={contribute.submit}
          lockedSlug={lockedSlug}
          submitLabel={submitLabel}
          onJumpToError={(field, index) => reveal.revealField(field, index)}
        />
      </form>
    </FieldFocusProvider>
  );
}

type FieldReveal = ReturnType<typeof useFieldReveal>;

/** Opens the section a field lives in and moves focus to it, from the preview or an error. */
export function useFieldReveal(contribute: ContributeFormApi) {
  const focus = useFieldFocusState();
  const revealField = (field: PlaceholderField, printingIndex?: number) => {
    if (printingIndex !== undefined) {
      contribute.setActivePrinting(printingIndex);
    } else if (field.startsWith("printing.") && contribute.activePrinting === null) {
      contribute.setActivePrinting(0);
    }
    focus.requestFocus(field);
  };
  return { focus, revealField };
}

export function ContributeFormFields({
  contribute,
  reveal,
  lockedSlug,
  scope,
  intro,
}: {
  contribute: ContributeFormApi;
  reveal: FieldReveal;
  lockedSlug?: string;
  scope: ContributeFormScope;
  intro?: ReactNode;
}) {
  const { form, activePrinting } = contribute;
  const { focus, revealField } = reveal;

  return (
    <div className="flex flex-col gap-8 xl:flex-row xl:items-start xl:gap-8">
      <div className="flex min-w-0 flex-1 flex-col gap-8">
        {scope === "printing" ? (
          <ContributeCardSummary card={form.card} cardSlug={lockedSlug} />
        ) : (
          <ContributeCardSection
            form={form}
            errorAt={contribute.errorAt}
            setCardField={contribute.setCardField}
            prefillFromExisting={contribute.prefillFromExisting}
            lockedSlug={lockedSlug}
            reveal={focus.request}
          />
        )}

        <ContributePrintingsSection
          form={form}
          activePrinting={activePrinting}
          printingsWithErrors={contribute.printingsWithErrors}
          errorAt={contribute.errorAt}
          setActivePrinting={contribute.setActivePrinting}
          setPrintingField={contribute.setPrintingField}
          addPrinting={contribute.addPrinting}
          duplicatePrinting={contribute.duplicatePrinting}
          removePrinting={contribute.removePrinting}
          scope={scope}
          reveal={focus.request}
        />
      </div>
      <div className="flex flex-col gap-8 xl:sticky xl:top-20 xl:w-80 xl:shrink-0">
        {intro}
        <LivePreview
          form={form}
          activePrinting={activePrinting}
          activeField={focus.active}
          onFieldHover={(field) => focus.setActive(field)}
          onFieldSelect={revealField}
        />
      </div>
    </div>
  );
}

function IntroBlock({ lockedSlug, scope }: { lockedSlug?: string; scope: ContributeFormScope }) {
  if (scope === "printing") {
    return <p className="text-muted-foreground text-sm">{m.contribute_intro_printing()}</p>;
  }
  if (lockedSlug) {
    return <p className="text-muted-foreground text-sm">{m.contribute_intro_locked()}</p>;
  }
  return (
    <p className="text-muted-foreground text-sm">
      {m.contribute_intro_new()}{" "}
      <a href={SOCIAL_LINKS.discordInvite} target="_blank" rel="noreferrer">
        {m.contribute_intro_new_discord()}
      </a>
      .
    </p>
  );
}
