import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import { useUpdateCopies } from "@/features/collections/hooks/use-copies";
import { useCopiesCollection } from "@/features/collections/hooks/use-copies-collection";
import {
  BULK_ALTERED,
  BULK_KEEP,
  BULK_NOT_PROXY,
  BULK_PROXY,
  BULK_UNALTERED,
  BULK_UNRECORDED,
  bulkCopyDetailsPatch,
} from "@/features/collections/lib/bulk-copy-details";
import { useConditionList } from "@/hooks/use-enums";
import { errorText } from "@/lib/error-text";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export function BulkCopyDetailsDialog({
  open,
  copyIds,
  onOpenChange,
}: {
  open: boolean;
  copyIds: string[];
  onOpenChange: (open: boolean) => void;
}) {
  const updateCopies = useUpdateCopies({ inlineError: true });
  const handleOpenChange = (next: boolean) => {
    if (next || !updateCopies.isPending) {
      updateCopies.reset();
      onOpenChange(next);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" closeDisabled={updateCopies.isPending}>
        {open && (
          <BulkCopyDetailsForm
            copyIds={copyIds}
            updateCopies={updateCopies}
            onClose={() => handleOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BulkCopyDetailsForm({
  copyIds,
  updateCopies,
  onClose,
}: {
  copyIds: string[];
  updateCopies: ReturnType<typeof useUpdateCopies>;
  onClose: () => void;
}) {
  const copiesCollection = useCopiesCollection();
  const conditions = useConditionList();
  const [condition, setCondition] = useState(BULK_KEEP);
  const [proxy, setProxy] = useState(BULK_KEEP);
  const [altered, setAltered] = useState(BULK_KEEP);

  const gradedCount = copyIds.filter((id) => copiesCollection?.get(id)?.grader).length;
  const patch = bulkCopyDetailsPatch({ condition, altered, proxy });
  const changed = Object.keys(patch).length > 0;

  const handleSave = async () => {
    const saved = await runReportedMutation(() => updateCopies.mutateAsync({ copyIds, patch }));
    if (saved) {
      onClose();
    }
  };

  return (
    <DialogForm onSubmit={() => void handleSave()}>
      <DialogHeader>
        <DialogTitle>{m.collections_bulk_details_title({ count: copyIds.length })}</DialogTitle>
      </DialogHeader>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="bulk-copy-condition">
            {m.collections_copies_condition_label()}
          </FieldLabel>
          <SimpleSelect
            id="bulk-copy-condition"
            items={[
              { value: BULK_KEEP, label: m.collections_bulk_details_keep() },
              { value: BULK_UNRECORDED, label: m.collections_copies_condition_unrecorded() },
              ...conditions.map((row) => ({ value: row.slug, label: row.label })),
            ]}
            value={condition}
            onChange={setCondition}
            className="w-full"
          />
          {condition !== BULK_KEEP && gradedCount > 0 && (
            <FieldDescription>
              {m.collections_bulk_details_graded_hint({ count: gradedCount })}
            </FieldDescription>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="bulk-copy-altered">
            {m.collections_copies_altered_label()}
          </FieldLabel>
          <SimpleSelect
            id="bulk-copy-altered"
            items={[
              { value: BULK_KEEP, label: m.collections_bulk_details_keep() },
              { value: BULK_ALTERED, label: m.collections_bulk_details_altered_yes() },
              { value: BULK_UNALTERED, label: m.collections_bulk_details_altered_no() },
            ]}
            value={altered}
            onChange={setAltered}
            className="w-full"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="bulk-copy-proxy">{m.collections_copies_proxy_label()}</FieldLabel>
          <SimpleSelect
            id="bulk-copy-proxy"
            items={[
              { value: BULK_KEEP, label: m.collections_bulk_details_keep() },
              { value: BULK_PROXY, label: m.collections_copies_marker_proxy() },
              { value: BULK_NOT_PROXY, label: m.collections_bulk_details_proxy_no() },
            ]}
            value={proxy}
            onChange={setProxy}
            className="w-full"
          />
        </Field>
      </FieldGroup>

      {updateCopies.isError && (
        <FieldError>
          {errorText(updateCopies.error, m.collections_bulk_details_save_failed())}
        </FieldError>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={updateCopies.isPending}>
          {m.common_cancel()}
        </Button>
        <Button type="submit" disabled={!changed} pending={updateCopies.isPending}>
          {m.common_save()}
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}
