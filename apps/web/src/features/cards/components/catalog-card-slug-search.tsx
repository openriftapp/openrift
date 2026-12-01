import { legendDisplayName } from "@openrift/shared/card-name";
import { useState } from "react";

import { CardSearchDropdown } from "@/features/cards/components/card-search-dropdown";
import { useCards } from "@/features/cards/hooks/use-cards";
import { useCatalogCardSearch } from "@/features/cards/hooks/use-catalog-card-search";

interface PickedCatalogCard {
  id: string;
  slug: string;
  name: string;
}

export function CatalogCardSearch({
  onPick,
  autoFocus,
}: {
  onPick: (card: PickedCatalogCard) => void;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState("");
  const results = useCatalogCardSearch(query);
  const { cardsById } = useCards();

  return (
    <CardSearchDropdown
      results={results}
      onSearch={setQuery}
      onSelect={(cardId) => {
        const card = cardsById[cardId];
        if (card) {
          onPick({ id: cardId, slug: card.slug, name: legendDisplayName(card) });
        }
      }}
      placeholder="Search the catalog…"
      className="w-full"
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- forwarded; each caller states why
      autoFocus={autoFocus}
    />
  );
}

export function CatalogCardSlugSearch({
  onPick,
  autoFocus,
}: {
  onPick: (cardSlug: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <CatalogCardSearch
      onPick={(card) => onPick(card.slug)}
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- forwarded; each caller states why
      autoFocus={autoFocus}
    />
  );
}
