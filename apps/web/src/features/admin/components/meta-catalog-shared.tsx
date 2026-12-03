import { useState } from "react";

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
import { Field, FieldLabel } from "@/components/ui/field";
import { SimpleSelect } from "@/components/ui/simple-select";
import type { MetaMirrorRow } from "@/features/admin/lib/meta-mirror-rows";
import { useDeckFormatList } from "@/hooks/use-enums";

export function MetaMirrorFormatDialog({
  row,
  pending,
  onCancel,
  onConfirm,
}: {
  row: MetaMirrorRow | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (format: string) => void;
}) {
  const { formats } = useDeckFormatList();
  const [format, setFormat] = useState("");

  if (row === null) {
    return null;
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Which format is &ldquo;{row.name}&rdquo;?</DialogTitle>
          <DialogDescription>
            {row.unmappedFormat === ""
              ? "The source gives no format for this event."
              : `The source calls it "${row.unmappedFormat}", which maps to none of our formats.`}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="meta-mirror-publish-format">Format</FieldLabel>
          <SimpleSelect
            id="meta-mirror-publish-format"
            items={formats.map((entry) => ({ value: entry.slug, label: entry.label }))}
            value={format === "" ? null : format}
            onChange={setFormat}
            label="Format"
            placeholder="Pick a format"
            className="w-full"
          />
        </Field>
        <DialogFooter>
          <DialogCancel />
          <Button disabled={format === ""} pending={pending} onClick={() => onConfirm(format)}>
            Publish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
