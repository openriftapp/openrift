import type { PendingSubmissionUpdate } from "@openrift/shared/contracts/card-submissions";
import {
  cardSubmissionsContract,
  pendingSubmissionPhotoUrl,
} from "@openrift/shared/contracts/card-submissions";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { EditPendingSubmission } from "@/features/contribute/components/edit-pending-submission";
import { pendingSubmissionQueryOptions } from "@/features/contribute/lib/card-submissions-queries";
import { cardSubmissionsKeys } from "@/features/contribute/lib/contribute-query-keys";
import type {
  SubmissionField,
  SubmittedSide,
} from "@/features/contribute/lib/pending-submission-fields";
import {
  submittedCardFields,
  submittedPrintingFields,
} from "@/features/contribute/lib/pending-submission-fields";
import { useRequiredUserId } from "@/hooks/use-session";
import { errorText } from "@/lib/error-text";
import { browserApiOrpcClient } from "@/lib/server-fns/orpc-client";
import { m } from "@/paraglide/messages.js";

function FieldList({ fields }: { fields: SubmissionField[] }) {
  const filled = fields.filter((field) => {
    const value = field[2];
    return value !== null && value !== "" && (!Array.isArray(value) || value.length > 0);
  });
  if (filled.length === 0) {
    return null;
  }

  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {filled.map(([key, label, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="text-sm break-words whitespace-pre-wrap">
            {Array.isArray(value) ? value.join(", ") : formatValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function formatValue(value: Exclude<SubmissionField[2], string[]>) {
  if (typeof value === "boolean") {
    return value ? m.contribute_submissions_yes() : m.contribute_submissions_no();
  }
  return value;
}

function PrintingFields({ side, submissionId }: { side: SubmittedSide; submissionId: string }) {
  const photoUrl = pendingSubmissionPhotoUrl(submissionId, side.id);

  return (
    <div className="flex flex-col gap-3">
      <FieldList fields={submittedPrintingFields(side)} />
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

function SubmissionContent({ id, note }: { id: string; note: string | null }) {
  const userId = useRequiredUserId();
  const { data, isPending, isError, refetch } = useQuery(pendingSubmissionQueryOptions(userId, id));
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState<string>();
  const mutation = useMutation({
    mutationFn: (change: { update: PendingSubmissionUpdate } | { revision: number }) => {
      const client = browserApiOrpcClient(cardSubmissionsContract);
      return "update" in change
        ? client.updatePending(change.update)
        : client.withdrawPending({ id, revision: change.revision });
    },
    meta: { inlineError: true },
    onSuccess: async (_result, change) => {
      setEditing(false);
      setConfirming(false);
      if ("update" in change) {
        setStatus(m.contribute_submissions_saved());
      }
      await queryClient.invalidateQueries({ queryKey: cardSubmissionsKeys.all(userId) });
    },
  });
  const failure = mutation.isError ? (
    <FieldError>{errorText(mutation.error, m.contribute_submissions_edit_failed())}</FieldError>
  ) : null;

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

  if (editing && data.editable) {
    return (
      <div className="flex flex-col gap-3">
        <EditPendingSubmission
          id={id}
          note={note}
          data={data}
          busy={mutation.isPending}
          onCancel={() => {
            mutation.reset();
            setEditing(false);
          }}
          onSave={(update) => mutation.mutate({ update })}
        />
        {failure}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {status ? (
        <p role="status" className="text-sm">
          {status}
        </p>
      ) : null}
      <FieldList fields={submittedCardFields(data.card)} />
      {data.printings.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{m.contribute_printings_title()}</h3>
          {data.printings.map((printing) => (
            <div key={printing.id} className="flex flex-col gap-3 rounded-md border p-3">
              <PrintingFields side={printing} submissionId={id} />
              {printing.otherSide ? (
                <div className="flex flex-col gap-3 border-t pt-3">
                  <h4 className="text-sm font-medium">{m.contribute_wizard_step_other_side()}</h4>
                  <FieldList fields={submittedCardFields(printing.otherSide.card)} />
                  <PrintingFields side={printing.otherSide} submissionId={id} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      {data.editable ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => {
              mutation.reset();
              setStatus(undefined);
              setEditing(true);
            }}
          >
            {m.common_edit()}
          </Button>
          <AlertDialog open={confirming} onOpenChange={setConfirming}>
            <AlertDialogTrigger
              render={<Button size="sm" variant="outline" disabled={mutation.isPending} />}
            >
              {m.common_delete()}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{m.contribute_submissions_delete_title()}</AlertDialogTitle>
                <AlertDialogDescription>
                  {m.contribute_submissions_delete_body()}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {failure}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={mutation.isPending}>
                  {m.common_cancel()}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate({ revision: data.revision })}
                >
                  {m.common_delete()}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{m.contribute_submissions_review_started()}</p>
      )}
    </div>
  );
}

export function PendingSubmissionDetails({ id, note }: { id: string; note: string | null }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger render={<Button size="sm" variant="outline" className="group" />}>
        {m.contribute_submissions_view()}
        <ChevronDownIcon className="group-aria-expanded:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        {open ? <SubmissionContent id={id} note={note} /> : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
