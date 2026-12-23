import type { PendingCardSubmissionResponse } from "@openrift/shared/contracts/card-submissions";
import { pendingSubmissionPhotoUrl } from "@openrift/shared/contracts/card-submissions";
import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ExternalAnchor } from "@/components/ui/external-anchor";
import { FieldError } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { useWithdrawPendingSubmission } from "@/features/contribute/hooks/use-card-submission";
import { pendingSubmissionQueryOptions } from "@/features/contribute/lib/card-submissions-queries";
import { useRequiredUserId } from "@/hooks/use-session";
import { m } from "@/paraglide/messages.js";

type Card = PendingCardSubmissionResponse["card"];
type Printing = PendingCardSubmissionResponse["printings"][number];
type FieldValue = string | number | boolean | string[] | null;

function FieldList({ fields }: { fields: [string, FieldValue][] }) {
  const filled = fields.filter(
    ([, value]) => value !== null && value !== "" && (!Array.isArray(value) || value.length > 0),
  );
  if (filled.length === 0) {
    return null;
  }

  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {filled.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="text-sm break-words whitespace-pre-wrap">
            {Array.isArray(value) ? value.join(", ") : formatValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function formatValue(value: Exclude<FieldValue, string[]>) {
  if (typeof value === "boolean") {
    return value ? m.contribute_submissions_yes() : m.contribute_submissions_no();
  }
  return value;
}

function CardFields({ card }: { card: Card }) {
  return (
    <FieldList
      fields={[
        [m.contribute_field_card_name(), card.name],
        [m.contribute_field_types(), card.types],
        [m.contribute_field_supertypes(), card.superTypes],
        [m.contribute_field_domains(), card.domains],
        [m.contribute_field_energy(), card.energy],
        [m.contribute_field_power(), card.power],
        [m.contribute_field_might(), card.might],
        [m.contribute_field_might_bonus(), card.mightBonus],
        [m.contribute_field_tags(), card.tags],
      ]}
    />
  );
}

function PrintingFields({
  side,
  submissionId,
}: {
  side: Omit<Printing, "otherSide">;
  submissionId: string;
}) {
  const photoUrl = pendingSubmissionPhotoUrl(submissionId, side.id);

  return (
    <div className="flex flex-col gap-3">
      <FieldList
        fields={[
          [m.contribute_field_code(), side.publicCode ?? side.shortCode],
          [m.contribute_field_set(), side.setName ?? side.setId],
          [m.contribute_field_language(), side.language],
          [m.contribute_field_rarity(), side.rarity],
          [m.contribute_field_finish(), side.finish],
          [m.contribute_field_size(), side.size],
          [m.contribute_field_art_variant(), side.artVariant],
          [m.contribute_field_artist(), side.artist],
          [m.contribute_field_printed_name(), side.printedName],
          [m.contribute_field_year(), side.printedYear],
          [m.contribute_field_signed(), side.isSigned],
          [m.contribute_field_overnumbered(), side.isOvernumbered],
          [m.contribute_field_rules_text(), side.printedRulesText],
          [m.contribute_field_effect_text(), side.printedEffectText],
          [m.contribute_field_flavor_text(), side.flavorText],
          [m.contribute_field_markers(), side.markerSlugs],
          [m.contribute_field_channels(), side.distributionChannelSlugs],
        ]}
      />
      {side.photo === "upload" ? (
        <img
          src={photoUrl}
          alt={m.contribute_submissions_photo()}
          className="max-h-64 max-w-full self-start rounded-md object-contain"
          loading="lazy"
        />
      ) : null}
      {side.photo === "link" ? (
        <TextLink render={<ExternalAnchor href={photoUrl} />}>
          {m.contribute_field_image_url()}
        </TextLink>
      ) : null}
    </div>
  );
}

function SubmissionContent({ id }: { id: string }) {
  const userId = useRequiredUserId();
  const { data, isPending, isError, refetch } = useQuery(pendingSubmissionQueryOptions(userId, id));
  if (isPending) {
    return <p role="status">{m.common_loading()}</p>;
  }
  if (isError) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert">{m.contribute_submissions_details_error()}</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          {m.common_retry()}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <CardFields card={data.card} />
      {data.printings.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{m.contribute_printings_title()}</h3>
          {data.printings.map((printing) => (
            <div key={printing.id} className="flex flex-col gap-3 rounded-md border p-3">
              <PrintingFields side={printing} submissionId={id} />
              {printing.otherSide ? (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <h4 className="text-sm font-medium">{m.contribute_wizard_step_other_side()}</h4>
                  <CardFields card={printing.otherSide.card} />
                  <PrintingFields side={printing.otherSide} submissionId={id} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {data.withdrawable ? (
        <WithdrawSubmission id={id} />
      ) : (
        <p className="text-muted-foreground">{m.contribute_submissions_review_started()}</p>
      )}
    </div>
  );
}

function WithdrawSubmission({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const withdraw = useWithdrawPendingSubmission();

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        withdraw.reset();
        setOpen(next);
      }}
    >
      <AlertDialogTrigger render={<Button size="sm" variant="outline" className="self-start" />}>
        {m.common_delete()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.contribute_submissions_delete_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.contribute_submissions_delete_body()}</AlertDialogDescription>
        </AlertDialogHeader>
        {withdraw.isError ? (
          <FieldError>{m.contribute_submissions_delete_failed()}</FieldError>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={withdraw.isPending}>{m.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={withdraw.isPending}
            onClick={() => withdraw.mutate(id, { onSuccess: () => setOpen(false) })}
          >
            {m.common_delete()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PendingSubmissionDetails({ id }: { id: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger render={<Button size="sm" variant="outline" className="group" />}>
        {m.contribute_submissions_view()}
        <ChevronDownIcon className="group-aria-expanded:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        {open ? <SubmissionContent id={id} /> : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
