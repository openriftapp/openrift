import { centsToDollars } from "@openrift/shared/money";
import type { DeckListItemResponse } from "@openrift/shared/types/api/deck";
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, ChevronDownIcon, PinIcon, StarIcon } from "lucide-react";
import { Fragment } from "react";

import { Badge } from "@/components/ui/badge";
import { cardLinkVariants } from "@/components/ui/card-link";
import { Pressable } from "@/components/ui/pressable";
import { CardArtPair } from "@/features/cards/components/card-art-pair";
import { usePreferredPrinting } from "@/features/cards/hooks/use-preferred-printing";
import { useBoxedDecks } from "@/features/decks/hooks/use-boxed-decks";
import { useDeckSelectState } from "@/features/decks/hooks/use-deck-select-state";
import { useIsLocalDeck } from "@/features/decks/hooks/use-local-decks";
import type { DeckFamilyEntry, FamilyValueRange } from "@/features/decks/lib/deck-family";
import { familyFrontView, variantChipLabels } from "@/features/decks/lib/deck-family";
import { deckMetaParts } from "@/features/decks/lib/deck-meta";
import { resolveFormatTagSummary } from "@/features/decks/lib/format-tag-config";
import { useDomainColors } from "@/hooks/use-domain-colors";
import { useCustomTagList } from "@/hooks/use-enums";
import { getDomainGradientStyle } from "@/lib/domain";
import { formatterForMarketplace } from "@/lib/format";
import { cn } from "@/lib/utils";
import { m } from "@/paraglide/messages.js";
import { useDisplayStore } from "@/stores/display-store";

import { DeckActionsMenu } from "./deck-actions-menu";
import { DeckFolderChips } from "./deck-folder-chips";
import { DeckFormatText } from "./deck-format-badge";
import { DeckIdentityLine } from "./deck-identity-line";
import { DeckSelectMark } from "./deck-select-mark";
import { DraftBadge } from "./deck-variant-controls";
import { LocalDeckBadge } from "./local-save-hint";

function rangeText(range: FamilyValueRange, format: (cents: number) => string): string {
  const span =
    range.minCents === range.maxCents
      ? format(range.minCents)
      : `${format(range.minCents)}–${format(range.maxCents)}`;
  return range.someUnpriced ? `${span} ${m.decks_meta_some_unpriced()}` : span;
}

function GroupBackCards() {
  return (
    <>
      <span className="bg-muted ring-border absolute top-1 left-7 h-14 w-10 translate-x-1.5 rotate-[14deg] rounded-sm opacity-60 ring-1" />
      <span className="bg-muted ring-border absolute top-0.5 left-6.5 h-14 w-10 translate-x-0.5 rotate-[10deg] rounded-sm ring-1" />
    </>
  );
}

export function DeckListRow({
  item,
  folderLabels = {},
  family,
  onToggleFamily,
  showPrimary = false,
}: {
  item: DeckListItemResponse;
  folderLabels?: Record<string, string>;
  /** Absent for a standalone deck. */
  family?: DeckFamilyEntry;
  onToggleFamily?: (familyId: string) => void;
  showPrimary?: boolean;
}) {
  const {
    deck,
    legendCardId,
    championCardId,
    isValid,
    totalCards,
    requiredProgress,
    requiredTotal,
  } = item;
  const isLocal = useIsLocalDeck(deck.id);
  const { selectMode, selected } = useDeckSelectState(deck.id, isLocal);
  const { getPreferredPrinting, getPreferredFrontImage } = usePreferredPrinting();
  const { all: customTags } = useCustomTagList();
  const marketplaceOrder = useDisplayStore((state) => state.marketplaceOrder);
  const priceFormatter = formatterForMarketplace(marketplaceOrder[0]);
  const formatPrice = (cents: number) => priceFormatter(centsToDollars(cents));

  const legendCard = legendCardId ? getPreferredPrinting(legendCardId)?.card : undefined;
  const championCard = championCardId ? getPreferredPrinting(championCardId)?.card : undefined;
  const legendImageId = legendCardId
    ? (getPreferredFrontImage(legendCardId)?.imageId ?? null)
    : null;
  const championImageId = championCardId
    ? (getPreferredFrontImage(championCardId)?.imageId ?? null)
    : null;

  const domainColors = useDomainColors();
  const legendDomains = legendCard?.domains;
  const gradientStyle =
    legendDomains && legendDomains.length > 0
      ? getDomainGradientStyle(legendDomains, "10", domainColors)
      : undefined;

  const tagSummary = resolveFormatTagSummary(deck.format, deck.formatConfig, customTags);
  const boxed = useBoxedDecks(deck, family);
  const { title, metaItem } = familyFrontView(item, family);
  const parts = new Map(
    deckMetaParts(metaItem, formatPrice, boxed).map((part) => [part.key, part]),
  );

  const group =
    family && onToggleFamily && family.role === "front" && family.memberCount > 1 ? family : null;
  const chipLabels =
    group && !group.expanded && !selectMode ? variantChipLabels(group.members) : null;
  const valueText = group?.valueRange
    ? rangeText(group.valueRange, formatPrice)
    : (parts.get("value")?.text ?? null);
  const updated = parts.get("updated");

  const statusParts: { key: string; node: React.ReactNode }[] = [
    {
      key: "format",
      node: (
        <DeckFormatText
          format={deck.format}
          totalCards={totalCards}
          requiredProgress={requiredProgress}
          requiredTotal={requiredTotal}
          isValid={isValid}
        />
      ),
    },
  ];
  if (group) {
    statusParts.push({
      key: "variants",
      node: m.decks_dialog_variant_count({ count: group.memberCount }),
    });
  }
  for (const key of group ? (["box"] as const) : (["box", "missing", "locked"] as const)) {
    const part = parts.get(key);
    if (part?.text) {
      statusParts.push({
        key,
        node: (
          <span title={part.title} className={cn(part.warn && "text-warning")}>
            {part.text}
          </span>
        ),
      });
    }
  }

  return (
    <div
      className={cn(
        cardLinkVariants(),
        // Domain gradient is an inline style that overrides the hover wash on
        // legend decks, so drop the wash everywhere to keep rows consistent.
        "ring-border group relative flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl py-2 pr-2 pl-3 ring-1 hover:bg-transparent data-[archived=true]:opacity-60",
        "has-[a:focus-visible]:ring-ring/50 has-[[data-row-target]:focus-visible]:ring-ring/50 has-[[data-row-target]:focus-visible]:ring-2 has-[a:focus-visible]:ring-2",
        // Anything reacting to hover must sit above the stretched overlay
        // (tooltip triggers, native titles) or it never sees the hover.
        "**:data-[slot=tooltip-trigger]:relative **:data-[slot=tooltip-trigger]:z-10",
        "[&_[title]]:relative [&_[title]]:z-10",
        family?.role === "member" && "ml-4 sm:ml-8",
        "data-[selected=true]:ring-border-accent data-[selected=true]:ring-2",
      )}
      data-archived={deck.archivedAt !== null}
      data-selected={selected}
      style={gradientStyle}
    >
      {selectMode && <DeckSelectMark deckId={deck.id} deckName={deck.name} />}
      <CardArtPair
        size="md"
        first={legendImageId}
        second={championImageId}
        domains={legendDomains}
        behind={group ? <GroupBackCards /> : undefined}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {deck.isPinned && (
            <PinIcon
              className="text-muted-foreground size-3.5 shrink-0"
              aria-label={m.decks_list_pinned()}
            />
          )}
          {deck.archivedAt !== null && (
            <ArchiveIcon
              className="text-muted-foreground size-3.5 shrink-0"
              aria-label={m.decks_list_archived()}
            />
          )}
          {/* The ::after is what makes the whole row clickable. It resolves
              against the row root, the only positioned ancestor. */}
          {selectMode ? (
            <span className="truncate font-medium">{title}</span>
          ) : group ? (
            <Pressable
              data-row-target=""
              aria-expanded={group.expanded}
              onClick={() => onToggleFamily?.(group.id)}
              className="truncate rounded-lg font-medium after:absolute after:inset-0 focus-visible:ring-0"
            >
              {title}
            </Pressable>
          ) : (
            <Link
              to="/decks/$deckId"
              params={{ deckId: deck.id }}
              className="truncate rounded-lg font-medium outline-none after:absolute after:inset-0"
            >
              {title}
            </Link>
          )}
          {group && !selectMode && (
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "text-muted-foreground size-4 shrink-0 transition-transform",
                group.expanded && "rotate-180",
              )}
            />
          )}
          {showPrimary && deck.isPrimary && (
            <Badge variant="secondary" className="shrink-0">
              {m.decks_dialog_variants_badge_primary()}
            </Badge>
          )}
          {deck.isDraft && <DraftBadge />}
        </div>
        <DeckIdentityLine
          legendCard={legendCard}
          championCard={championCard}
          tagSummary={tagSummary}
          className="max-sm:whitespace-normal"
        />
        <div className="text-muted-foreground flex min-w-0 items-center text-xs">
          <span className="truncate max-sm:whitespace-normal">
            {statusParts.map((part, index) => (
              <Fragment key={part.key}>
                {index > 0 && (
                  <>
                    <span className="px-1" aria-hidden="true">
                      ·
                    </span>
                    <wbr />
                  </>
                )}
                <span className="whitespace-nowrap">{part.node}</span>
              </Fragment>
            ))}
          </span>
          <DeckFolderChips
            folderIds={item.folderIds}
            folderLabels={folderLabels}
            className="ml-2 hidden shrink-0 flex-nowrap md:flex"
          />
        </div>
        {(valueText || updated?.text) && (
          <p className="text-muted-foreground text-xs sm:hidden">
            {valueText && (
              <span className="text-foreground font-medium tabular-nums">{valueText}</span>
            )}
            {valueText && updated?.text && (
              <span className="px-1" aria-hidden="true">
                ·
              </span>
            )}
            {updated?.text && <span title={updated.title}>{updated.text}</span>}
          </p>
        )}
      </div>

      <div className="hidden shrink-0 text-right sm:block">
        {valueText && <p className="font-medium tabular-nums">{valueText}</p>}
        {updated?.text && (
          <p title={updated.title} className="text-muted-foreground text-xs">
            {updated.text}
          </p>
        )}
      </div>

      {/* Above the stretched target, so the menu takes its own clicks. */}
      <div className="relative z-10 flex shrink-0 items-center gap-1">
        {isLocal && <LocalDeckBadge className="hidden md:inline-flex" />}
        <DeckActionsMenu item={item} family={family} source={isLocal ? "local" : "server"} />
      </div>
      {chipLabels && group && (
        <div className="pointer-events-none relative z-10 order-last flex basis-full flex-wrap gap-1 pb-0.5 pl-19">
          {group.members.map((member) => (
            <Link
              key={member.id}
              to="/decks/$deckId"
              params={{ deckId: member.id }}
              title={member.name}
              className={cn(
                "bg-foreground/6 hover:bg-foreground/10 pointer-events-auto inline-flex max-w-48 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs",
                member.isPrimary && "bg-primary/15 text-primary hover:bg-primary/20",
              )}
            >
              {member.isPrimary && (
                <StarIcon
                  className="size-3 shrink-0"
                  aria-label={m.decks_dialog_variants_badge_primary()}
                />
              )}
              <span className="truncate">{chipLabels.get(member.id) ?? member.name}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
