import type { StoreCardListsResponse } from "@openrift/shared/types/api/store-cards";
import { Link } from "@tanstack/react-router";
import { ShoppingBasketIcon, TagIcon } from "lucide-react";

import { StatTile } from "@/components/ui/stat-tile";
import { useStoreCardLists } from "@/features/stores/hooks/use-store-card-lists";
import { countCards, countMatches } from "@/features/stores/lib/store-card-lists";
import { useUserId } from "@/hooks/use-session";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";

type Rows = StoreCardListsResponse["selling"] | StoreCardListsResponse["buying"];

/** The store's lists that the viewer may see; nothing while there are none. */
export function StoreCardTiles({ slug }: { slug: string }) {
  const { data } = useStoreCardLists(slug);
  const isSignedIn = useUserId() !== null;
  const hasSelling = Boolean(data?.selling?.length);
  const hasBuying = Boolean(data?.buying?.length);
  if (!hasSelling && !hasBuying) {
    return null;
  }
  const link = (hash: string) => <Link to="/stores/$slug/cards" params={{ slug }} hash={hash} />;
  const hint = (rows: Rows | undefined, text: (inputs: { count: number }) => string) =>
    isSignedIn && rows ? text({ count: countMatches(rows) }) : undefined;

  return (
    <div className={cn("grid gap-4", hasSelling && hasBuying && "sm:grid-cols-2")}>
      {hasSelling && (
        <StatTile
          render={link("selling")}
          icon={TagIcon}
          tone="gold"
          label={m.stores_cards_selling()}
          value={countCards(data?.selling ?? [])}
          hint={hint(data?.selling, m.stores_cards_on_wishlist)}
        />
      )}
      {hasBuying && (
        <StatTile
          render={link("buying")}
          icon={ShoppingBasketIcon}
          tone="info"
          label={m.stores_cards_buying()}
          value={countCards(data?.buying ?? [])}
          hint={hint(data?.buying, m.stores_cards_on_tradelist)}
        />
      )}
    </div>
  );
}
