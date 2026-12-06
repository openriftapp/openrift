import { useNavigate } from "@tanstack/react-router";

import { Badge } from "@/components/ui/badge";
import { UnsavedChangesGuard } from "@/components/unsaved-changes-guard";
import type { EnrichedCardDetail } from "@/features/cards/lib/card-detail-queries";
import { FieldFocusProvider } from "@/features/contribute/components/contribute-field-focus";
import {
  ContributeFormFields,
  useFieldReveal,
} from "@/features/contribute/components/contribute-form";
import { WizardCompareStep } from "@/features/contribute/components/wizard-compare-step";
import { WizardDifferentStep } from "@/features/contribute/components/wizard-different-step";
import { WizardPairedSideStep } from "@/features/contribute/components/wizard-paired-side-step";
import {
  WizardInvalidNotice,
  WizardNav,
  WizardQuestion,
} from "@/features/contribute/components/wizard-parts";
import { WizardPhotosStep } from "@/features/contribute/components/wizard-photos-step";
import { WizardSendStep } from "@/features/contribute/components/wizard-send-step";
import type { ContributeWizardApi } from "@/features/contribute/hooks/use-contribute-wizard";
import type { WizardStep } from "@/features/contribute/lib/contribute-wizard-steps";
import { m } from "@/paraglide/messages.js";

function stepLabel(step: WizardStep): string {
  switch (step) {
    case "compare": {
      return m.contribute_wizard_step_compare();
    }
    case "different": {
      return m.contribute_wizard_step_different();
    }
    case "describe": {
      return m.contribute_wizard_step_describe();
    }
    case "other-side": {
      return m.contribute_wizard_step_other_side();
    }
    case "photos": {
      return m.contribute_wizard_step_photos();
    }
    case "send": {
      return m.contribute_wizard_step_send();
    }
  }
}

export function ContributeWizard({
  wizard,
  detail,
}: {
  wizard: ContributeWizardApi;
  detail?: EnrichedCardDetail;
}) {
  const { steps, step } = wizard;
  const index = steps.indexOf(step);

  return (
    <div className="flex flex-col gap-6">
      <UnsavedChangesGuard
        dirty={wizard.isDirty}
        allowNavigation={(current, next) => current.pathname === next.pathname}
      />
      {!wizard.submit.isSuccess && (
        <ol
          aria-label={m.contribute_wizard_steps_label()}
          className="flex flex-wrap gap-1.5 text-sm"
        >
          {steps.map((entry, entryIndex) => (
            <li key={entry} aria-current={entry === step ? "step" : undefined}>
              <Badge
                variant={entry === step ? "default" : entryIndex < index ? "outline" : "neutral"}
              >
                {stepLabel(entry)}
              </Badge>
            </li>
          ))}
        </ol>
      )}
      <WizardStepBody wizard={wizard} detail={detail} />
    </div>
  );
}

function WizardStepBody({
  wizard,
  detail,
}: {
  wizard: ContributeWizardApi;
  detail?: EnrichedCardDetail;
}) {
  switch (wizard.step) {
    case "compare": {
      return detail ? <WizardCompareStep wizard={wizard} detail={detail} /> : null;
    }
    case "different": {
      return <WizardDifferentStep wizard={wizard} />;
    }
    case "describe": {
      return <WizardDescribeStep wizard={wizard} />;
    }
    case "other-side": {
      return <WizardPairedSideStep wizard={wizard} detail={detail} />;
    }
    case "photos": {
      return <WizardPhotosStep wizard={wizard} detail={detail} />;
    }
    case "send": {
      return <WizardSendStep wizard={wizard} />;
    }
  }
}

function WizardDescribeStep({ wizard }: { wizard: ContributeWizardApi }) {
  const navigate = useNavigate();
  const { own } = wizard;
  const reveal = useFieldReveal(own);
  const contribute = {
    ...own,
    prefillFromExisting: (state: { slug: string }) =>
      void navigate({ to: "/contribute/card/$cardSlug", params: { cardSlug: state.slug } }),
  };

  return (
    <FieldFocusProvider value={reveal.focus}>
      <div className="flex flex-col gap-6">
        <WizardQuestion
          title={m.contribute_wizard_describe_title()}
          lead={m.contribute_wizard_describe_lead()}
        />
        <ContributeFormFields contribute={contribute} reveal={reveal} scope="new-card" />
        <WizardInvalidNotice show={own.submitted && own.errors.length > 0} />
        <WizardNav
          onNext={() => {
            if (own.validate()) {
              wizard.goNext();
            }
          }}
        />
      </div>
    </FieldFocusProvider>
  );
}
