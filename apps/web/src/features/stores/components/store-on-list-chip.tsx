import type { StoreOnLists } from "@openrift/shared/types/api/store-cards";
import { Link } from "@tanstack/react-router";
import { StoreIcon } from "lucide-react";
import type { ReactNode, SyntheticEvent } from "react";

import { COUNT_PILL_INTERACTIVE, countPillVariants } from "@/components/ui/count-pill";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ImportPrintingLabel } from "@/features/cards/components/printing-label";
import { useFullCatalog } from "@/features/cards/hooks/use-cards";
import { StoreRequestAction } from "@/features/stores/components/store-request-action";
import type { EntryStoreHits } from "@/features/stores/lib/stores-on-lists";
import { storesOfHits } from "@/features/stores/lib/stores-on-lists";
import { useConditionList } from "@/hooks/use-enums";
import { formatCentsInLocale } from "@/lib/format";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

/** The popover and the request dialog sit inside a card or a table row in the React tree. */
function stop(event: SyntheticEvent) {
  event.stopPropagation();
}

function chipTitle(found: EntryStoreHits, stores: readonly StoreOnLists[]): string {
  const [only] = stores;
  if (stores.length === 1 && only) {
    return found.mode === "request"
      ? m.lists_store_in_stock_at({ store: only.name })
      : m.lists_store_buys({ store: only.name });
  }
  return found.mode === "request"
    ? m.lists_store_in_stock_count({ count: stores.length })
    : m.lists_store_buys_count({ count: stores.length });
}

function Line({
  label,
  details,
  action,
}: {
  label?: ReactNode;
  details: readonly (string | undefined)[];
  action: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-3 py-1.5">
      <span className="text-muted-foreground mr-auto flex min-w-40 flex-1 flex-col text-sm">
        {label}
        <span>{details.filter(Boolean).join(" · ")}</span>
      </span>
      <span className="shrink-0">{action}</span>
    </li>
  );
}

function StoreLines({ found, store }: { found: EntryStoreHits; store: StoreOnLists }) {
  const { printingsById } = useFullCatalog();
  const conditions = useConditionList();
  const contact = {
    slug: store.slug,
    storeName: store.name,
    groupName: store.groupName,
    accountUserId: store.accountUserId,
  };
  const price = (cents: number | null) =>
    cents === null ? m.stores_cards_price_ask() : formatCentsInLocale(cents, store.currency);

  if (found.mode === "request") {
    return found.hits
      .filter((hit) => hit.store === store)
      .map(({ line }) => {
        const printing = printingsById[line.printingId];
        return (
          <Line
            key={`${line.printingId}-${line.condition}-${line.priceCents}`}
            label={printing && <ImportPrintingLabel printing={printing} />}
            details={[
              conditions.find((option) => option.slug === line.condition)?.label,
              price(line.priceCents),
              line.quantity === 0 ? undefined : m.stores_cards_available({ count: line.quantity }),
            ]}
            action={
              <StoreRequestAction
                contact={contact}
                mode="request"
                live={line.request}
                choices={[{ printingId: line.printingId, quantity: line.quantity }]}
                line={(printingId, quantity) => ({
                  list: "selling",
                  printingId,
                  condition: line.condition,
                  priceCents: line.priceCents,
                  quantity,
                })}
              />
            }
          />
        );
      });
  }
  return found.hits
    .filter((hit) => hit.store === store)
    .map(({ line }) => (
      <Line
        key={line.printingId ?? line.cardId}
        details={[
          line.printingId === null ? m.stores_cards_version_any() : undefined,
          price(line.priceCents),
          m.stores_cards_wanted({ count: line.quantity }),
        ]}
        action={
          <StoreRequestAction
            contact={contact}
            mode="offer"
            live={line.request}
            cardId={line.cardId}
            choices={line.offerable
              .filter((copies) => copies.printingId === found.printingId)
              .map((copies) => ({
                printingId: copies.printingId,
                quantity: Math.min(copies.quantity, line.quantity),
              }))}
            shareHint
            line={(printingId, quantity) => ({
              list: "buying",
              wantedPrintingId: line.printingId,
              cardId: line.cardId,
              printingId,
              quantity,
            })}
          />
        }
      />
    ));
}

export function StoreOnListChip({
  found,
  detail,
}: {
  found: EntryStoreHits;
  detail: "icon" | "short" | "full";
}) {
  const stores = storesOfHits(found.hits);
  const title = chipTitle(found, stores);
  const short = found.mode === "request" ? m.lists_store_in_stock() : m.lists_store_buys_short();
  return (
    <Popover>
      <PopoverTrigger
        onClick={stop}
        className={cn(
          countPillVariants({ variant: "ghost" }),
          COUNT_PILL_INTERACTIVE,
          "shrink-0 whitespace-nowrap",
        )}
        title={title}
        aria-label={title}
      >
        <StoreIcon className="size-3 shrink-0" aria-hidden />
        {detail !== "icon" && <span>{detail === "full" ? title : short}</span>}
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        className="w-96 max-w-[calc(100vw-2rem)] p-0"
        onClick={stop}
        onPointerDown={stop}
        onTouchStart={stop}
        onContextMenu={stop}
        onKeyDown={stop}
      >
        {stores.map((store) => (
          <section key={store.slug} className="py-1">
            <Link
              to="/stores/$slug/cards"
              params={{ slug: store.slug }}
              className="hover:text-primary block px-3 py-1.5 font-medium"
            >
              {found.mode === "request"
                ? m.lists_store_in_stock_at({ store: store.name })
                : m.lists_store_buys({ store: store.name })}
            </Link>
            <ul>
              <StoreLines found={found} store={store} />
            </ul>
          </section>
        ))}
      </PopoverContent>
    </Popover>
  );
}
