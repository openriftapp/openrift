import { legendDisplayName } from "@openrift/shared/card-name";
import type { StoreCurrency } from "@openrift/shared/types/api/store-cards";
import type { Printing } from "@openrift/shared/types/catalog";
import { useState } from "react";

import { SaveError } from "@/components/save-error";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogForm } from "@/components/ui/dialog-form";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { QuantityStepperField } from "@/components/ui/quantity-stepper";
import { SimpleSelect } from "@/components/ui/simple-select";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import { PrintingThumbnail } from "@/features/cards/components/printing-option-content";
import { StoreConditionField } from "@/features/stores/components/store-condition-field";
import { useBuyCard, useSellCard } from "@/features/stores/hooks/use-store-cards";
import { parsePriceInput } from "@/features/stores/lib/price-input";
import { useEnumOrders } from "@/hooks/use-enums";
import { formatImportPrintingLabel } from "@/lib/format";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

interface AddDialogProps {
  slug: string;
  printing: Printing;
  currency: StoreCurrency;
  maxQuantity: number;
  /** Versions to pick from; `printing` is the one picked first. */
  choices?: readonly Printing[];
  onAdded?: () => void;
  onClose: () => void;
}

export function SellCardDialog({
  slug,
  printing: firstPrinting,
  currency,
  maxQuantity,
  choices,
  onAdded,
  onClose,
}: AddDialogProps) {
  const [printing, setPrinting] = useState(firstPrinting);
  const sell = useSellCard({ inlineError: true });
  const [condition, setCondition] = useState<string | null>(null);
  return (
    <CardDialog
      title={m.stores_cards_sell_title()}
      printing={printing}
      currency={currency}
      maxQuantity={maxQuantity}
      isPending={sell.isPending}
      error={sell.error}
      onAdded={onAdded}
      onClose={onClose}
      onSubmit={(quantity, priceCents) =>
        sell.mutateAsync({
          slug,
          printingId: printing.printingId,
          quantity,
          condition,
          priceCents,
        })
      }
    >
      <PrintingField printing={printing} choices={choices} onChange={setPrinting} />
      <StoreConditionField value={condition} onChange={setCondition} />
    </CardDialog>
  );
}

type Version = "any" | "this";

export function BuyCardDialog({
  slug,
  printing: firstPrinting,
  currency,
  maxQuantity,
  choices,
  onAdded,
  onClose,
}: AddDialogProps) {
  const [printing, setPrinting] = useState(firstPrinting);
  const buy = useBuyCard({ inlineError: true });
  const [version, setVersion] = useState<Version>("any");
  return (
    <CardDialog
      title={m.stores_cards_buy_title()}
      printing={printing}
      currency={currency}
      maxQuantity={maxQuantity}
      isPending={buy.isPending}
      error={buy.error}
      onAdded={onAdded}
      onClose={onClose}
      onSubmit={(quantity, priceCents) =>
        buy.mutateAsync({
          slug,
          target:
            version === "any"
              ? { kind: "card", cardId: printing.cardId }
              : { kind: "printing", printingId: printing.printingId },
          quantity,
          priceCents,
        })
      }
    >
      <Field>
        <FieldLabel htmlFor="store-card-version">{m.stores_cards_version()}</FieldLabel>
        <SimpleSelect<Version>
          id="store-card-version"
          items={[
            { value: "any", label: m.stores_cards_version_any() },
            { value: "this", label: m.stores_cards_version_this() },
          ]}
          value={version}
          onChange={setVersion}
          className="w-full"
        />
      </Field>
      {version === "this" && (
        <PrintingField printing={printing} choices={choices} onChange={setPrinting} />
      )}
    </CardDialog>
  );
}

function PrintingField({
  printing,
  choices = [],
  onChange,
}: {
  printing: Printing;
  choices?: readonly Printing[];
  onChange: (printing: Printing) => void;
}) {
  const { labels } = useEnumOrders();
  if (choices.length < 2) {
    return null;
  }
  return (
    <Field>
      <FieldLabel htmlFor="store-card-printing">{m.store_demand_printing()}</FieldLabel>
      <SimpleSelect
        id="store-card-printing"
        items={choices.map((choice) => ({
          value: choice.printingId,
          label: formatImportPrintingLabel(choice, labels),
        }))}
        value={printing.printingId}
        onChange={(printingId) =>
          onChange(choices.find((choice) => choice.printingId === printingId) ?? printing)
        }
        className="w-full"
      />
    </Field>
  );
}

function CardDialog({
  title,
  printing,
  currency,
  maxQuantity,
  isPending,
  error,
  onAdded,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  printing: Printing;
  currency: StoreCurrency;
  maxQuantity: number;
  isPending: boolean;
  error: unknown;
  onAdded?: () => void;
  onClose: () => void;
  onSubmit: (quantity: number, priceCents: number | null) => Promise<unknown>;
  children: React.ReactNode;
}) {
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState("");
  const priceCents = parsePriceInput(price);

  async function submit() {
    if (priceCents === undefined) {
      return;
    }
    if (await runReportedMutation(() => onSubmit(quantity, priceCents))) {
      onAdded?.();
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogForm onSubmit={() => void submit()}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <PrintingThumbnail printing={printing} className="h-12" />
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">{legendDisplayName(printing.card)}</span>
                <span className="text-muted-foreground text-sm">
                  <ImportPrintingLabel printing={printing} />
                </span>
              </span>
            </div>
            {children}
            <QuantityStepperField
              label={m.stores_cards_quantity()}
              value={quantity}
              max={maxQuantity}
              editable
              onValueChange={setQuantity}
            />
            <Field>
              <FieldLabel htmlFor="store-card-price">
                {m.stores_cards_price({ currency })}
              </FieldLabel>
              <Input
                id="store-card-price"
                inputMode="decimal"
                value={price}
                aria-invalid={priceCents === undefined}
                onChange={(event) => setPrice(event.target.value)}
              />
              {priceCents === undefined && (
                <FieldError>{m.stores_cards_price_invalid()}</FieldError>
              )}
            </Field>
            <SaveError error={error} />
          </div>
          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={priceCents === undefined} pending={isPending}>
              {m.stores_cards_add()}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
