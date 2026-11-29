import { legendDisplayName } from "@openrift/shared/card-name";
import { getOrientation } from "@openrift/shared/card-orientation";
import type { LabelMap } from "@openrift/shared/enum-label";
import { imageUrl } from "@openrift/shared/image-url";
import { sideKey } from "@openrift/shared/printing-side";
import { WellKnown } from "@openrift/shared/well-known";
import { ImageOffIcon } from "lucide-react";
import { useState } from "react";

import { ExpandToggle } from "@/components/ui/expand-toggle";
import { InfoHint } from "@/components/ui/info-hint";
import { CardMiniRow } from "@/features/cards/components/card-mini-row";
import { AFTER_BORDER } from "@/features/cards/components/card-thumbnail";
import { CARD_BORDER_RADIUS } from "@/features/cards/lib/card-grid-constants";
import type { HoverHandler } from "@/features/cards/lib/card-row-interactions";
import { rowActivateProps } from "@/features/cards/lib/card-row-interactions";
import { distinctPrintingCode } from "@/features/cards/lib/printing-search-link";
import { DECK_LIST_SECTION_CLASS } from "@/features/decks/components/deck-overview-list";
import { DeckZoneHeader } from "@/features/decks/components/deck-zone-header";
import { useDeckItems } from "@/features/decks/hooks/use-deck-items";
import type { DeckTokenEntry } from "@/features/decks/hooks/use-deck-tokens";
import { useDeckTokens } from "@/features/decks/hooks/use-deck-tokens";
import type { DeckBuilderCard } from "@/features/decks/lib/deck-builder-card";
import {
  LANDSCAPE_THUMB_CLASS,
  LANDSCAPE_THUMB_STYLE,
  PORTRAIT_THUMB_CLASS,
  PORTRAIT_THUMB_STYLE,
} from "@/features/decks/lib/deck-thumb-metrics";
import { useDeckBuilderUiStore } from "@/features/decks/stores/deck-builder-ui-store";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useEnumOrders } from "@/hooks/use-enums";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { useSelectionStore } from "@/stores/selection-store";

function tokenImageUrl(entry: DeckTokenEntry, size: "120w" | "400w"): string | undefined {
  const front = entry.printing.images[0];
  return front ? imageUrl(front.imageId, size) : undefined;
}

function tokenTitle(entry: DeckTokenEntry): string {
  return m.decks_editor_token_title({
    card: legendDisplayName(entry.card),
    sources: entry.sourceNames.join(", "),
  });
}

function TokensHint() {
  return <InfoHint label={m.decks_editor_tokens()}>{m.decks_editor_tokens_hint()}</InfoHint>;
}

function TokenThumb({
  entry,
  onSelect,
  onHoverCard,
}: {
  entry: DeckTokenEntry;
  onSelect: () => void;
  onHoverCard?: HoverHandler;
}) {
  const thumbnail = tokenImageUrl(entry, "400w");
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showFallback = !thumbnail || thumbnail === failedUrl;
  const isLandscape = entry.card.types.includes(WellKnown.cardType.BATTLEFIELD);
  // Tokens have no zone, so a null selected zone with a matching printing means this thumb.
  const isSelected = useSelectionStore(
    (state) =>
      state.selectedZone === null &&
      state.selectedCard !== null &&
      sideKey(state.selectedCard) === sideKey(entry.printing),
  );

  return (
    <div
      {...rowActivateProps(onSelect)}
      onMouseEnter={() => onHoverCard?.(entry.printing.cardId, entry.printing.printingId)}
      onMouseLeave={() => onHoverCard?.(null)}
      title={tokenTitle(entry)}
      style={{
        ...(isLandscape ? LANDSCAPE_THUMB_STYLE : PORTRAIT_THUMB_STYLE),
        borderRadius: CARD_BORDER_RADIUS,
      }}
      className={cn(
        "relative shrink-0 cursor-pointer",
        !showFallback && AFTER_BORDER,
        isLandscape ? LANDSCAPE_THUMB_CLASS : PORTRAIT_THUMB_CLASS,
        isSelected && "ring-primary ring-offset-background ring-2 ring-offset-2",
      )}
    >
      {showFallback ? (
        <div className="border-muted-foreground/25 bg-muted/30 flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-[inherit] border border-dashed p-2 text-center">
          <ImageOffIcon aria-hidden="true" className="text-muted-foreground/70 size-5 shrink-0" />
          <span className="text-muted-foreground line-clamp-3 text-xs">
            {legendDisplayName(entry.card)}
          </span>
        </div>
      ) : (
        <img
          src={thumbnail}
          alt={legendDisplayName(entry.card)}
          className="h-full w-full rounded-[inherit] object-cover shadow-sm"
          draggable={false}
          onError={() => setFailedUrl(thumbnail)}
        />
      )}
    </div>
  );
}

function TokenRow({
  entry,
  domainColors,
  rarityLabels,
  onSelect,
  onHoverCard,
}: {
  entry: DeckTokenEntry;
  domainColors: Record<string, string>;
  rarityLabels: LabelMap;
  onSelect: () => void;
  onHoverCard?: HoverHandler;
}) {
  return (
    <div
      {...rowActivateProps(onSelect)}
      onMouseEnter={() => onHoverCard?.(entry.printing.cardId, entry.printing.printingId)}
      onMouseLeave={() => onHoverCard?.(null)}
      title={tokenTitle(entry)}
      className="hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm"
    >
      <CardMiniRow
        className="self-stretch"
        src={tokenImageUrl(entry, "120w")}
        landscape={getOrientation(entry.card.types) === "landscape"}
        domains={entry.card.domains}
        domainColors={domainColors}
        rarity={entry.printing.rarity}
        rarityLabels={rarityLabels}
        shortCode={distinctPrintingCode(entry.printing)}
        loading="lazy"
        hideMetaOnMobile
      />

      {/* Aligns names with the zones' rows, which use this slot for the copy count. */}
      <span aria-hidden className="w-6 shrink-0" />

      <span className="min-w-0 truncate">{legendDisplayName(entry.card)}</span>

      <span className="text-muted-foreground min-w-0 flex-1 truncate text-right text-xs">
        {m.decks_editor_token_from({ sources: entry.sourceNames.join(", ") })}
      </span>
    </div>
  );
}

/**
 * Not a zone: `DeckZone` is a closed union keyed as `Record<DeckZone, …>` in the
 * validation, drag and codec paths.
 */
export function DeckTokensSection({
  cards,
  variant,
  onHoverCard,
}: {
  cards: DeckBuilderCard[];
  variant: "grid" | "list";
  onHoverCard?: HoverHandler;
}) {
  const tokens = useDeckTokens(cards);
  // Same list the host hands its detail pane, so a click's index lines up with prev/next.
  const { items } = useDeckItems(cards);
  const collapsed = useDeckBuilderUiStore((state) => state.collapsedZones.has("tokens"));
  const toggleCollapsed = useDeckBuilderUiStore((state) => state.toggleZoneCollapsed);
  const { labels } = useEnumOrders();
  const domainColors = useDomainColors();

  if (tokens.length === 0) {
    return null;
  }

  const selectToken = (entry: DeckTokenEntry) => {
    useSelectionStore.getState().selectCard(entry.printing, items, "printing");
  };

  const count = (
    <span className="text-muted-foreground ml-auto text-xs tabular-nums">{tokens.length}</span>
  );

  if (variant === "list") {
    return (
      <section className={DECK_LIST_SECTION_CLASS}>
        <DeckZoneHeader label={m.decks_editor_tokens()} labelAs="h3">
          <TokensHint />
          {count}
        </DeckZoneHeader>
        <div className="flex flex-col gap-0.5">
          {tokens.map((entry) => (
            <TokenRow
              key={entry.card.slug}
              entry={entry}
              domainColors={domainColors}
              rarityLabels={labels.rarities}
              onSelect={() => selectToken(entry)}
              onHoverCard={onHoverCard}
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-2">
      <DeckZoneHeader
        label={m.decks_editor_tokens()}
        labelAs="h3"
        leading={
          <ExpandToggle
            expanded={!collapsed}
            onClick={() => toggleCollapsed("tokens")}
            aria-label={
              collapsed
                ? m.decks_editor_expand_zone({ zone: m.decks_editor_tokens() })
                : m.decks_editor_collapse_zone({ zone: m.decks_editor_tokens() })
            }
            chevronClassName="size-3.5"
            className="shrink-0 rounded-md"
          />
        }
      >
        <TokensHint />
        {count}
      </DeckZoneHeader>
      {!collapsed && (
        <div className="flex flex-wrap items-center gap-1.5">
          {tokens.map((entry) => (
            <TokenThumb
              key={entry.card.slug}
              entry={entry}
              onSelect={() => selectToken(entry)}
              onHoverCard={onHoverCard}
            />
          ))}
        </div>
      )}
    </section>
  );
}
