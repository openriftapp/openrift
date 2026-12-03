import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";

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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type TextFieldInputProps = Pick<
  ComponentProps<"input">,
  "type" | "min" | "max" | "maxLength" | "inputMode" | "placeholder"
>;

interface TextFieldDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  inputProps?: TextFieldInputProps;
  leading?: ReactNode;
  children?: ReactNode;
  error?: ReactNode;
  submitLabel: ReactNode;
  canSubmit?: boolean;
  pending: boolean;
  onSubmit: () => void;
}

export function TextFieldDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  value,
  onValueChange,
  inputProps,
  leading,
  children,
  error,
  submitLabel,
  canSubmit,
  pending,
  onSubmit,
}: TextFieldDialogProps) {
  const inputId = useId();
  const submittable = canSubmit ?? value.trim() !== "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogForm onSubmit={() => onSubmit()}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          {leading}
          <Field>
            <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
            <Input
              id={inputId}
              {...inputProps}
              value={value}
              onChange={(event) => onValueChange(event.target.value)}
            />
          </Field>
          {children}
          {error}
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={!submittable} pending={pending}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
