import { CheckIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Heading } from "@/components/heading";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { cn } from "@/lib/utils";

export function InlineListSection({
  title,
  isEmpty,
  emptyText,
  list,
  editor,
  addLabel,
  onAdd,
  removeDialog,
}: {
  title: string;
  isEmpty: boolean;
  emptyText: string;
  list: ReactNode;
  editor: ReactNode | null;
  addLabel: string;
  onAdd?: () => void;
  removeDialog: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <Heading level={2}>{title}</Heading>
      {isEmpty ? (
        <Empty>
          <EmptyDescription>{emptyText}</EmptyDescription>
        </Empty>
      ) : (
        list
      )}
      {editor ??
        (onAdd && (
          <Button variant="outline" onClick={onAdd}>
            <PlusIcon />
            {addLabel}
          </Button>
        ))}
      {removeDialog}
    </section>
  );
}

export function RowEditActions({
  subject,
  onEdit,
  onRemove,
  className,
}: {
  subject: string;
  onEdit: () => void;
  onRemove: () => void;
  className?: string;
}) {
  return (
    <span className={cn("flex shrink-0", className)}>
      <Button variant="ghost" size="icon-sm" aria-label={`Edit the ${subject}`} onClick={onEdit}>
        <PencilIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove the ${subject}`}
        onClick={onRemove}
      >
        <XIcon />
      </Button>
    </span>
  );
}

export function InlineEditorForm({
  submitLabel,
  canSubmit,
  isPending,
  onSubmit,
  onCancel,
  className,
  children,
}: {
  submitLabel: string;
  canSubmit: boolean;
  isPending: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <form
      className={cn("rounded-md border p-3", className)}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit && !isPending) {
          onSubmit();
        }
      }}
    >
      {children}
      <div className="flex gap-2">
        <Button type="submit" disabled={!canSubmit} pending={isPending}>
          <CheckIcon />
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
