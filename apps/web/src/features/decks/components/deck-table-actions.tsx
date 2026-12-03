import type { Printing } from "@openrift/shared/types/catalog";
import { MinusIcon, PlusIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { InlineCountStepper } from "@/components/ui/inline-count-stepper";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { bulkShiftLabels } from "@/features/decks/lib/bulk-shift-labels";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

interface DeckTableActionsProps {
  printing: Printing;
  deckQuantity: number;
  maxReached: boolean;
  addLabel?: string;
  addAriaLabel?: string;
  addTooltip?: string;
  removeLabel?: string;
  shiftHeld: boolean;
  remainingCount?: number;
  onQuickAdd: (printing: Printing, event: { shiftKey?: boolean }) => void;
  onRemove: (printing: Printing, event: { shiftKey?: boolean }) => void;
}

export function DeckTableActions({
  printing,
  deckQuantity,
  maxReached,
  addLabel,
  addAriaLabel,
  addTooltip,
  removeLabel,
  shiftHeld,
  remainingCount,
  onQuickAdd,
  onRemove,
}: DeckTableActionsProps) {
  const bulk = bulkShiftLabels({ shiftHeld, deckQuantity, remainingCount, maxReached, addLabel });

  if (removeLabel && deckQuantity > 0) {
    return (
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={(event) => {
          event.stopPropagation();
          onRemove(printing, event);
        }}
        aria-label={removeLabel}
      >
        {removeLabel}
      </Button>
    );
  }

  if (deckQuantity > 0 && !addLabel) {
    return (
      <InlineCountStepper
        variant="outline"
        count={`×${deckQuantity}`}
        decrementLabel={m.decks_editor_remove_from_deck()}
        incrementLabel={addAriaLabel ?? m.decks_editor_add_to_deck()}
        onDecrement={(event) => onRemove(printing, event)}
        onIncrement={maxReached ? undefined : (event) => onQuickAdd(printing, event)}
        bulk={shiftHeld}
        bulkDecrementLabel={bulk.remove}
        bulkIncrementLabel={bulk.add}
        decrementTooltip={m.decks_editor_shift_remove_all()}
        incrementTooltip={maxReached ? undefined : (addTooltip ?? m.decks_editor_shift_add_max())}
      />
    );
  }

  const addButton = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="default"
            size={addLabel ? "sm" : bulk.add ? "xs" : "icon-sm"}
            disabled={maxReached}
            onClick={(event) => {
              event.stopPropagation();
              onQuickAdd(printing, event);
            }}
            aria-label={addAriaLabel ?? m.decks_editor_add_to_deck()}
            className={cn(bulk.add && "h-(--control-h-sm) min-w-9 px-1 font-semibold")}
          />
        }
      >
        {!maxReached && addLabel ? addLabel : (bulk.add ?? <PlusIcon className="size-3.5" />)}
      </TooltipTrigger>
      {!maxReached && (
        <TooltipContent>{addTooltip ?? m.decks_editor_shift_add_max()}</TooltipContent>
      )}
    </Tooltip>
  );

  if (deckQuantity === 0) {
    return addButton;
  }

  return (
    <>
      <span className="text-primary text-xs font-semibold tabular-nums">×{deckQuantity}</span>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant={bulk.remove ? "destructive" : "outline"}
              size={bulk.remove ? "xs" : "icon-sm"}
              onClick={(event) => {
                event.stopPropagation();
                onRemove(printing, event);
              }}
              aria-label={m.decks_editor_remove_from_deck()}
              className={cn(bulk.remove && "h-(--control-h-sm) min-w-9 px-1 font-semibold")}
            />
          }
        >
          {bulk.remove ?? <MinusIcon className="size-3.5" />}
        </TooltipTrigger>
        <TooltipContent>{m.decks_editor_shift_remove_all()}</TooltipContent>
      </Tooltip>
      {addButton}
    </>
  );
}
