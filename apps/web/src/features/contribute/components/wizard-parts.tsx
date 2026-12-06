import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Heading } from "@/components/heading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages.js";

export function WizardQuestion({ title, lead }: { title: string; lead?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Heading level={1} as="h2">
        {title}
      </Heading>
      {lead && <p className="text-muted-foreground">{lead}</p>}
    </div>
  );
}

export function WizardInvalidNotice({ show }: { show: boolean }) {
  if (!show) {
    return null;
  }
  return (
    <Alert variant="destructive">
      <AlertDescription>{m.contribute_wizard_fix_marked()}</AlertDescription>
    </Alert>
  );
}

export function WizardNav({
  onBack,
  onNext,
  nextLabel,
  nextDisabled,
  pending,
}: {
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  pending?: boolean;
}) {
  return (
    <div className="flex flex-wrap justify-between gap-3">
      {onBack ? (
        <Button type="button" variant="outline" onClick={onBack}>
          <ArrowLeftIcon className="size-4" />
          {m.contribute_wizard_back()}
        </Button>
      ) : (
        <span />
      )}
      <Button type="button" onClick={onNext} disabled={nextDisabled} pending={pending}>
        {nextLabel ?? m.contribute_wizard_continue()}
        {nextLabel === undefined && <ArrowRightIcon className="size-4" />}
      </Button>
    </div>
  );
}
