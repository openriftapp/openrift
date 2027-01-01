import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { RowList, RowListItem } from "@/components/ui/row-list";
import { Skeleton } from "@/components/ui/skeleton";
import { useStoreOfferers } from "@/features/stores/hooks/use-store-demand";
import { memberName } from "@/lib/member-name";
import { m } from "@/paraglide/messages.js";

export function StoreOfferersDialog({
  slug,
  cardId,
  cardName,
  onClose,
}: {
  slug: string;
  cardId: string;
  cardName: string;
  onClose: () => void;
}) {
  const { data, isError } = useStoreOfferers(slug, cardId);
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
        <DialogHeader>
          <DialogTitle>{m.store_demand_offerers_title({ card: cardName })}</DialogTitle>
          <DialogDescription>{m.store_demand_offerers_hint()}</DialogDescription>
        </DialogHeader>
        {data === undefined ? (
          isError ? (
            <FieldError>{m.common_error_generic()}</FieldError>
          ) : (
            <Skeleton className="h-24 w-full" />
          )
        ) : data.items.length === 0 ? (
          <p className="text-muted-foreground">{m.store_demand_offerers_empty()}</p>
        ) : (
          <RowList variant="divided">
            {data.items.map((item) => (
              <RowListItem key={item.userId} className="items-start justify-between gap-4">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{memberName(item.name)}</span>
                  <span className="text-muted-foreground text-sm">{item.lists.join(" · ")}</span>
                </span>
                <span className="text-muted-foreground shrink-0 text-sm">
                  {m.store_demand_copies({ count: item.copies })}
                </span>
              </RowListItem>
            ))}
          </RowList>
        )}
      </DialogContent>
    </Dialog>
  );
}
