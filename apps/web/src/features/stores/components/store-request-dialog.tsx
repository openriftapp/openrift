import type { Printing } from "@openrift/shared/types/catalog";
import { useId, useState } from "react";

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
import { QuantityStepperField } from "@/components/ui/quantity-stepper";
import { SimpleSelect } from "@/components/ui/simple-select";
import { useEnumOrders } from "@/hooks/use-enums";
import { formatImportPrintingLabel } from "@/lib/format";
import { m } from "@/paraglide/messages.js";

export interface StoreRequestChoice {
  printing: Printing;
  max: number;
}

export function StoreRequestDialog({
  mode,
  storeName,
  cardName,
  choices,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  mode: "request" | "offer";
  storeName: string;
  cardName: string;
  choices: readonly [StoreRequestChoice, ...StoreRequestChoice[]];
  pending: boolean;
  error: unknown;
  onConfirm: (printingId: string, quantity: number) => void;
  onClose: () => void;
}) {
  const { labels } = useEnumOrders();
  const versionLabelId = useId();
  const [printingId, setPrintingId] = useState(choices[0].printing.printingId);
  const [quantity, setQuantity] = useState(1);
  const choice = choices.find((option) => option.printing.printingId === printingId) ?? choices[0];
  const shown = Math.min(quantity, choice.max);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogForm onSubmit={() => onConfirm(choice.printing.printingId, shown)}>
          <DialogHeader>
            <DialogTitle>
              {mode === "request"
                ? m.stores_request_title({ card: cardName })
                : m.stores_offer_title({ card: cardName })}
            </DialogTitle>
            <DialogDescription>
              {mode === "request"
                ? m.stores_request_description({ store: storeName })
                : m.stores_offer_description({ store: storeName })}
            </DialogDescription>
          </DialogHeader>
          {choices.length > 1 && (
            <div className="flex items-center justify-between gap-4 py-2">
              <span id={versionLabelId}>{m.stores_cards_version()}</span>
              <SimpleSelect
                items={choices.map((option) => ({
                  value: option.printing.printingId,
                  label: formatImportPrintingLabel(option.printing, labels),
                }))}
                value={choice.printing.printingId}
                onChange={setPrintingId}
                aria-labelledby={versionLabelId}
                disabled={pending}
                className="min-w-0 sm:w-56"
              />
            </div>
          )}
          <QuantityStepperField
            variant="plain"
            label={m.stores_cards_quantity()}
            value={shown}
            onValueChange={setQuantity}
            max={choice.max}
            disabled={pending}
            editable
          />
          <SaveError error={error} />
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" pending={pending}>
              {mode === "request" ? m.trades_send_request() : m.trades_send_offer()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
