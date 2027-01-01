import { legendDisplayName } from "@openrift/shared/card-name";
import type { StoreRequestLine } from "@openrift/shared/contracts/store-requests";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { useFullCatalog } from "@/features/cards/hooks/use-cards";
import { tradePrinting } from "@/features/groups/lib/trade-printing";
import type { StoreRequestChoice } from "@/features/stores/components/store-request-dialog";
import { StoreRequestDialog } from "@/features/stores/components/store-request-dialog";
import { useSendStoreRequest } from "@/features/stores/hooks/use-store-requests";
import { runReportedMutation } from "@/lib/run-reported-mutation";
import { m } from "@/paraglide/messages.js";

export interface StoreContact {
  slug: string;
  storeName: string;
  groupName: string;
  accountUserId: string;
}

export function StoreRequestAction({
  contact,
  mode,
  live,
  cardId,
  choices,
  shareHint = false,
  line,
}: {
  contact: StoreContact;
  mode: "request" | "offer";
  live: { status: "pending" | "reserved" } | null;
  cardId?: string;
  choices: readonly { printingId: string; quantity: number }[];
  shareHint?: boolean;
  line: (printingId: string, quantity: number) => StoreRequestLine;
}) {
  const { printingsById, printingsByCardId } = useFullCatalog();
  const send = useSendStoreRequest(contact.slug);
  const [isOpen, setIsOpen] = useState(false);

  if (live !== null) {
    return (
      <Link
        to="/trades/$userId"
        params={{ userId: contact.accountUserId }}
        search={{ from: undefined }}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {live.status === "reserved"
          ? m.stores_request_agreed()
          : mode === "request"
            ? m.trades_status_requested()
            : m.trades_status_offered()}
      </Link>
    );
  }

  const options: StoreRequestChoice[] = choices.flatMap(({ printingId, quantity }) => {
    const printing =
      cardId === undefined
        ? printingsById[printingId]
        : tradePrinting({ cardId, printingId }, printingsByCardId, printingsById);
    return printing === undefined || quantity < 1 ? [] : [{ printing, max: quantity }];
  });
  const [first, ...rest] = options;
  if (first === undefined) {
    return shareHint ? (
      <span className="text-muted-foreground max-w-48 text-sm">
        {m.stores_offer_share_hint({ group: contact.groupName })}
      </span>
    ) : null;
  }
  async function confirm(printingId: string, quantity: number) {
    if (await runReportedMutation(() => send.mutateAsync(line(printingId, quantity)))) {
      setIsOpen(false);
    }
  }
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          send.reset();
          setIsOpen(true);
        }}
      >
        {mode === "request" ? m.stores_request_button() : m.stores_offer_button()}
      </Button>
      {isOpen && (
        <StoreRequestDialog
          mode={mode}
          storeName={contact.storeName}
          cardName={legendDisplayName(first.printing.card)}
          choices={[first, ...rest]}
          pending={send.isPending}
          error={send.error}
          onClose={() => setIsOpen(false)}
          onConfirm={(printingId, quantity) => void confirm(printingId, quantity)}
        />
      )}
    </>
  );
}
