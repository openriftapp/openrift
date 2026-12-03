import { useId, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { QuantityStepperField } from "@/components/ui/quantity-stepper";
import type { SimpleSelectItem } from "@/components/ui/simple-select";
import { SimpleSelect } from "@/components/ui/simple-select";
import type { MatchCopyDetail } from "@/features/groups/lib/trade-derivation";
import { matchCopyConditionLabel, maxTradeQuantity } from "@/features/groups/lib/trade-derivation";
import { useEnumOrders } from "@/hooks/use-enums";
import { m } from "@/paraglide/messages.js";

export type RequestableCopy = MatchCopyDetail & { copyId: string };

interface RequestTradeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "request" | "offer";
  cardName: string;
  availableCount: number;
  demandQuantity: number;
  pending: boolean;
  copies?: readonly RequestableCopy[];
  canExceedWish?: boolean;
  autoAccept?: boolean;
  groupPicker?: {
    items: readonly SimpleSelectItem[];
    value: string;
    onChange: (groupSlug: string) => void;
  };
  onConfirm: (quantity: number, copyIds?: string[]) => void;
}

function initialCopySelection(
  copies: readonly RequestableCopy[] | undefined,
  quantity: number,
): Set<string> {
  return new Set(copies?.slice(0, Math.max(1, quantity)).map((copy) => copy.copyId));
}

function CopyChoices({
  copies,
  selectedIds,
  max,
  disabled,
  onChange,
}: {
  copies: readonly RequestableCopy[];
  selectedIds: ReadonlySet<string>;
  max: number;
  disabled: boolean;
  onChange: (next: Set<string>) => void;
}) {
  const { labels } = useEnumOrders();
  return (
    <ul className="flex flex-col gap-1">
      {copies.map((copy) => {
        const checkboxId = `request-copy-${copy.copyId}`;
        const checked = selectedIds.has(copy.copyId);
        const label = matchCopyConditionLabel(copy, labels);
        return (
          <li key={copy.copyId} className="px-1 py-1">
            <Field orientation="horizontal">
              <Checkbox
                id={checkboxId}
                checked={checked}
                disabled={disabled || (!checked && max > 1 && selectedIds.size >= max)}
                onCheckedChange={(next) => {
                  if (next === false) {
                    const rest = new Set(selectedIds);
                    rest.delete(copy.copyId);
                    onChange(rest);
                  } else {
                    onChange(new Set(max === 1 ? [copy.copyId] : [...selectedIds, copy.copyId]));
                  }
                }}
              />
              <FieldLabel htmlFor={checkboxId} className="min-w-0 flex-wrap gap-1.5">
                {label === null ? (
                  <span className="text-muted-foreground text-sm">{m.trades_no_details()}</span>
                ) : (
                  <Badge variant="secondary">{label}</Badge>
                )}
                {copy.notesPublic === null ? null : (
                  <span className="text-muted-foreground min-w-0 truncate text-sm">
                    “{copy.notesPublic}”
                  </span>
                )}
              </FieldLabel>
            </Field>
          </li>
        );
      })}
    </ul>
  );
}

export function RequestTradeDialog({
  open,
  onOpenChange,
  mode,
  cardName,
  availableCount,
  demandQuantity,
  pending,
  copies,
  canExceedWish = false,
  autoAccept = false,
  groupPicker,
  onConfirm,
}: RequestTradeDialogProps) {
  const { labels } = useEnumOrders();
  const defaultQuantity = maxTradeQuantity(demandQuantity, availableCount);
  const maxQuantity = mode === "request" && canExceedWish ? availableCount : defaultQuantity;
  const [quantity, setQuantity] = useState(() => Math.max(1, defaultQuantity));
  const pickable =
    mode === "request" && copies !== undefined
      ? new Set(copies.map((copy) => matchCopyConditionLabel(copy, labels) ?? "")).size > 1 ||
        copies.some((copy) => copy.notesPublic !== null)
      : false;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() =>
    initialCopySelection(copies, defaultQuantity),
  );
  const groupLabelId = useId();
  const [selectionGroup, setSelectionGroup] = useState(groupPicker?.value);
  if (selectionGroup !== groupPicker?.value) {
    setSelectionGroup(groupPicker?.value);
    setQuantity(Math.max(1, defaultQuantity));
    setSelectedIds(initialCopySelection(copies, defaultQuantity));
  }
  const liveSelectedIds = new Set(
    (copies ?? []).filter((copy) => selectedIds.has(copy.copyId)).map((copy) => copy.copyId),
  );
  const liveQuantity = Math.min(quantity, Math.max(1, maxQuantity));
  const requested = pickable ? liveSelectedIds.size : liveQuantity;

  const title = mode === "request" ? m.trades_request_card_title() : m.trades_offer_card_title();
  const verb = mode === "request" ? m.trades_send_request() : m.trades_send_offer();
  const ready = pickable ? liveSelectedIds.size > 0 : maxQuantity > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogForm
          onSubmit={() => {
            if (!ready) {
              return;
            }
            if (pickable) {
              const copyIds = [...liveSelectedIds];
              onConfirm(copyIds.length, copyIds);
            } else {
              onConfirm(liveQuantity);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {mode === "request"
                ? autoAccept
                  ? m.trades_request_auto_description({ card: cardName })
                  : m.trades_request_description({ card: cardName })
                : autoAccept
                  ? m.trades_offer_auto_description({ card: cardName })
                  : m.trades_offer_description({ card: cardName })}
            </DialogDescription>
          </DialogHeader>

          {groupPicker === undefined ? null : (
            <div className="flex items-center justify-between gap-4 py-2">
              <span id={groupLabelId}>{m.trades_request_group()}</span>
              <SimpleSelect
                items={groupPicker.items}
                value={groupPicker.value}
                onChange={(groupSlug) => groupPicker.onChange(groupSlug)}
                aria-labelledby={groupLabelId}
                disabled={pending}
                className="min-w-0 sm:w-56"
              />
            </div>
          )}

          {pickable && copies !== undefined ? (
            <div className="flex flex-col gap-2 py-2">
              <span>
                {maxQuantity <= 1
                  ? m.trades_which_copy()
                  : m.trades_request_pick_up_to({ count: maxQuantity })}
              </span>
              <CopyChoices
                copies={copies}
                selectedIds={liveSelectedIds}
                max={Math.max(1, maxQuantity)}
                disabled={pending}
                onChange={setSelectedIds}
              />
              <p className="text-muted-foreground text-sm">{m.trades_request_giver_decides()}</p>
              {requested > demandQuantity ? (
                <p className="text-muted-foreground text-sm">
                  {m.trades_request_raises_wish({ count: requested })}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <QuantityStepperField
                variant="plain"
                label={m.trades_how_many()}
                value={liveQuantity}
                onValueChange={setQuantity}
                max={Math.max(1, maxQuantity)}
                editable
              />
              <p className="text-muted-foreground text-sm">
                {mode === "offer"
                  ? m.trades_offer_counts({ want: demandQuantity, have: availableCount })
                  : m.trades_request_counts({ want: demandQuantity, available: availableCount })}
              </p>
              {mode === "request" && requested > demandQuantity ? (
                <p className="text-muted-foreground text-sm">
                  {m.trades_request_raises_wish({ count: requested })}
                </p>
              ) : null}
            </>
          )}

          <DialogFooter>
            <DialogCancel />
            <Button type="submit" disabled={!ready} pending={pending}>
              {verb}
            </Button>
          </DialogFooter>
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}
