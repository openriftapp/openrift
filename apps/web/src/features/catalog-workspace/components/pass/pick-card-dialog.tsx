import { useState } from "react";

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
import { FieldError } from "@/components/ui/field";
import { CardSearchDropdown } from "@/features/cards/components/card-search-dropdown";
import type { AdminSearchableCard } from "@/features/cards/hooks/use-card-search";
import { useAdminCardSearch } from "@/features/cards/hooks/use-card-search";
import { errorText } from "@/lib/error-text";

function PickCardBody({
  cards,
  pending,
  error,
  onPick,
}: {
  cards: readonly AdminSearchableCard[];
  pending: boolean;
  error: Error | null;
  onPick: (cardId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState("");
  const results = useAdminCardSearch(cards, search);
  return (
    <DialogForm
      onSubmit={() => {
        if (target.length > 0) {
          onPick(target);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Pick the card</DialogTitle>
      </DialogHeader>
      <CardSearchDropdown
        results={results}
        onSearch={(query) => {
          setSearch(query);
          setTarget("");
        }}
        onSelect={setTarget}
        placeholder="Search by name…"
      />
      {error !== null && <FieldError>{errorText(error, "Could not link the card.")}</FieldError>}
      <DialogFooter>
        <DialogCancel />
        <Button type="submit" disabled={target.length === 0} pending={pending}>
          It is this card
        </Button>
      </DialogFooter>
    </DialogForm>
  );
}

export function PickCardDialog({
  open,
  cards,
  pending,
  error,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  cards: readonly AdminSearchableCard[];
  pending: boolean;
  error: Error | null;
  onOpenChange: (open: boolean) => void;
  onPick: (cardId: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && <PickCardBody cards={cards} pending={pending} error={error} onPick={onPick} />}
      </DialogContent>
    </Dialog>
  );
}
