import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PRINTING_FIELD_LABELS } from "@/features/admin/lib/catalog-field-labels";
import type {
  PrintingFieldOverrides,
  RequiredPrintingField,
} from "@/features/admin/lib/printing-fields";

export function MissingFieldsDialog({
  open,
  onOpenChange,
  sourceLabel,
  title,
  confirmLabel = "Add printing",
  missing,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceLabel: string;
  title?: string;
  confirmLabel?: string;
  missing: readonly RequiredPrintingField[];
  onConfirm: (overrides: PrintingFieldOverrides) => void;
}) {
  const fieldId = useId();
  const [values, setValues] = useState<PrintingFieldOverrides>({});

  const complete = missing.every((field) => (values[field] ?? "").trim() !== "");

  function submit() {
    onOpenChange(false);
    setValues({});
    onConfirm(
      Object.fromEntries(
        missing.map((field) => [field, (values[field] ?? "").trim()]),
      ) as PrintingFieldOverrides,
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setValues({});
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogForm onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{title ?? `Add the printing from ${sourceLabel}`}</DialogTitle>
            <DialogDescription>
              This row is missing values a printing cannot be created without. Fill them in and the
              rest comes from the row.
            </DialogDescription>
          </DialogHeader>

          <FieldGroup className="py-2">
            {missing.map((field) => (
              <Field key={field}>
                <FieldLabel htmlFor={`${fieldId}-${field}`}>
                  {PRINTING_FIELD_LABELS[field]}
                </FieldLabel>
                <Input
                  id={`${fieldId}-${field}`}
                  value={values[field] ?? ""}
                  onChange={(event) =>
                    setValues((prev) => ({ ...prev, [field]: event.target.value }))
                  }
                />
              </Field>
            ))}
          </FieldGroup>

          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={!complete}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
