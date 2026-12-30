import { useState } from "react";

import { SaveError } from "@/components/save-error";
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
import { StoreConditionField } from "@/features/stores/components/store-condition-field";
import { useImportSelling } from "@/features/stores/hooks/use-store-cards";
import type { StoreScanBatch } from "@/features/stores/lib/store-scan";
import { batchCards, batchLines } from "@/features/stores/lib/store-scan";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

/** Puts a scanned stack on the store's sell list. */
export function StoreScanDialog({
  slug,
  batch,
  onSend,
  onFail,
  onAdded,
  onClose,
}: {
  slug: string;
  batch: StoreScanBatch;
  onSend: () => void;
  onFail: (error: unknown) => void;
  onAdded: () => void;
  onClose: () => void;
}) {
  const importSelling = useImportSelling({ inlineError: true });
  const [condition, setCondition] = useState<string | null>(null);
  const { isPending, error } = importSelling;

  async function submit() {
    onSend();
    const isSaved = await runReportedMutation(() =>
      importSelling.mutateAsync(
        {
          slug,
          mode: "add",
          batchId: batch.id,
          lines: batchLines(batch, condition),
        },
        { onError: onFail },
      ),
    );
    if (isSaved) {
      onAdded();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogForm onSubmit={() => void submit()}>
          <DialogHeader>
            <DialogTitle>{m.stores_scan_title()}</DialogTitle>
            <DialogDescription>{m.stores_scan_description()}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <StoreConditionField value={condition} onChange={setCondition} />
            <SaveError error={error} />
          </div>
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" pending={isPending}>
              {m.stores_scan_submit({ count: batchCards(batch) })}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
