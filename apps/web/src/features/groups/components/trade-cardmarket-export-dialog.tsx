import { legendDisplayName } from "@openrift/shared/card-name";
import { clamp } from "@openrift/shared/math";
import type { CardTradeResponse } from "@openrift/shared/types/api/card-trade";

import { CopyTextButton } from "@/components/copy-text-button";
import { Heading } from "@/components/heading";
import { MarketplacePasteLink } from "@/components/marketplace-paste-link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useCards } from "@/features/cards/hooks/use-cards";
import { formatCardmarketWants } from "@/lib/export-text";
import { memberName } from "@/lib/member-name";
import { m } from "@/paraglide/messages.js";

interface TradeCardmarketExportDialogProps {
  counterpartyName: string | null;
  trades: readonly CardTradeResponse[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function DirectionBlock({ heading, text }: { heading: string; text: string }) {
  if (text.length === 0) {
    return null;
  }

  const lineCount = text.split("\n").length;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Heading level={3}>{heading}</Heading>
        <CopyTextButton label={m.common_copy()} getText={() => text} size="sm" />
      </div>
      <Textarea
        readOnly
        value={text}
        className="field-sizing-fixed font-mono text-xs"
        rows={clamp(lineCount, 2, 8)}
        onClick={(event) => (event.target as HTMLTextAreaElement).select()}
      />
    </div>
  );
}

/**
 * Blocks are pure `Nx Card Name` lines with no prices or printing markers,
 * pastable directly into Cardmarket's shopping wizard.
 */
export function TradeCardmarketExportDialog({
  counterpartyName,
  trades,
  open,
  onOpenChange,
}: TradeCardmarketExportDialogProps) {
  const { printingsById } = useCards();

  const wantsFor = (role: CardTradeResponse["role"]): string =>
    formatCardmarketWants(
      trades
        .filter((trade) => trade.role === role)
        .map((trade) => {
          const printing = printingsById[trade.printingId];
          return {
            name: printing ? legendDisplayName(printing.card) : "",
            quantity: trade.quantity,
          };
        })
        // A trade for a card missing from the catalog (shouldn't happen) would
        // otherwise emit an empty line that breaks the Cardmarket import.
        .filter((want) => want.name.length > 0),
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.trades_export_cardmarket()}</DialogTitle>
          <DialogDescription>
            {m.trades_export_description({ name: memberName(counterpartyName) })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <DirectionBlock heading={m.trades_you_give()} text={wantsFor("giver")} />
          <DirectionBlock heading={m.trades_you_get()} text={wantsFor("receiver")} />
        </div>

        <DialogFooter>
          <MarketplacePasteLink marketplace="cardmarket" />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
